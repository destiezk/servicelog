import net from 'node:net';
import tls from 'node:tls';
import crypto from 'node:crypto';

const DEFAULT_TIMEOUT_MS = 15000;

function encodeMimeWord(str) {
  const s = String(str || '');
  if (/^[\x20-\x7E]*$/.test(s)) return s;
  return `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`;
}

function wrapBase64(str) {
  const b64 = Buffer.from(String(str || ''), 'utf8').toString('base64');
  return b64.replace(/.{1,76}/g, '$&\r\n').trimEnd();
}

function extractAddress(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/<([^>]+)>/);
  return (m ? m[1] : s).trim();
}

export function parseRecipients(raw) {
  return String(raw || '')
    .split(/[,;\s]+/)
    .map((s) => extractAddress(s))
    .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));
}

function formatFromHeader(fromAddress, displayName = 'SzervizNapló') {
  const raw = String(fromAddress || '').trim();
  if (raw.includes('<') && raw.includes('>')) return raw;
  return `${encodeMimeWord(displayName)} <${raw}>`;
}

function buildMimeMessage({ from, to, subject, text, html }) {
  const boundary = `----=_SzervizNaplo_${crypto.randomBytes(12).toString('hex')}`;
  const fromAddr = extractAddress(from);
  const domain = fromAddr.includes('@') ? fromAddr.split('@')[1] : 'szerviz.example.com';
  const msgId = `<${Date.now()}.${crypto.randomBytes(8).toString('hex')}@${domain}>`;
  const dateHeader = new Date().toUTCString();

  const headers = [
    `From: ${formatFromHeader(from)}`,
    `To: ${to.join(', ')}`,
    `Subject: ${encodeMimeWord(subject)}`,
    `Date: ${dateHeader}`,
    `Message-ID: ${msgId}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`
  ];

  const parts = [
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(text || ''),
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(html || text || ''),
    `--${boundary}--`,
    ''
  ];

  return `${headers.join('\r\n')}\r\n\r\n${parts.join('\r\n')}`;
}

function dotStuff(data) {
  return data.replace(/\r?\n/g, '\r\n').replace(/(^|\r\n)\./g, '$1..');
}

class SmtpSession {
  constructor(socket, timeoutMs = DEFAULT_TIMEOUT_MS) {
    this.socket = socket;
    this.buffer = '';
    this.pending = null;
    this.closed = false;
    this.attachSocket(socket, timeoutMs);
  }

  attachSocket(socket, timeoutMs = DEFAULT_TIMEOUT_MS) {
    this.socket = socket;
    this.buffer = '';
    socket.setTimeout(timeoutMs);

    this.onData = (chunk) => {
      this.buffer += chunk.toString('utf8');
      this.tryResolve();
    };
    this.onError = (err) => {
      this.rejectPending(err);
    };
    this.onClose = () => {
      this.closed = true;
      this.rejectPending(new Error('Az SMTP szerver váratlanul bontotta a kapcsolatot.'));
    };
    this.onTimeout = () => {
      const err = new Error('SMTP kapcsolati időtúllépés (ellenőrizd a szerver címet, portot és a titkosítás típusát).');
      socket.destroy(err);
      this.rejectPending(err);
    };

    socket.on('data', this.onData);
    socket.on('error', this.onError);
    socket.on('close', this.onClose);
    socket.on('timeout', this.onTimeout);
  }

  detachSocket() {
    const s = this.socket;
    if (!s) return;
    s.off('data', this.onData);
    s.off('error', this.onError);
    s.off('close', this.onClose);
    s.off('timeout', this.onTimeout);
  }

  rejectPending(err) {
    if (this.pending) {
      const { reject } = this.pending;
      this.pending = null;
      reject(err);
    }
  }

  tryResolve() {
    if (!this.pending) return;
    const lines = this.buffer.split(/\r?\n/);
    if (lines.length < 2) return;

    // Look for final SMTP reply line: 3 digits followed by space
    let collected = [];
    let consumedIdx = -1;
    for (let i = 0; i < lines.length - 1; i++) {
      const line = lines[i];
      if (!line) continue;
      collected.push(line);
      if (/^\d{3} /.test(line)) {
        consumedIdx = i;
        break;
      }
    }

    if (consumedIdx !== -1) {
      this.buffer = lines.slice(consumedIdx + 1).join('\n');
      const code = Number(collected[collected.length - 1].slice(0, 3));
      const text = collected.join('\n');
      const { resolve } = this.pending;
      this.pending = null;
      resolve({ code, text, lines: collected });
    }
  }

  readResponse() {
    return new Promise((resolve, reject) => {
      if (this.closed) {
        return reject(new Error('Az SMTP kapcsolat lezárult.'));
      }
      this.pending = { resolve, reject };
      this.tryResolve();
    });
  }

  async command(cmd, expectedCodes) {
    if (cmd !== null) {
      this.socket.write(`${cmd}\r\n`);
    }
    const res = await this.readResponse();
    if (expectedCodes && !expectedCodes.includes(res.code)) {
      const firstLine = res.lines[res.lines.length - 1] || res.text;
      throw new Error(`SMTP hiba (${res.code}): ${firstLine}`);
    }
    return res;
  }

  upgradeTls(host, rejectUnauthorized = true) {
    return new Promise((resolve, reject) => {
      const rawSocket = this.socket;
      this.detachSocket();
      const tlsSocket = tls.connect(
        {
          socket: rawSocket,
          servername: host,
          rejectUnauthorized
        },
        () => {
          this.attachSocket(tlsSocket);
          resolve();
        }
      );
      tlsSocket.once('error', (err) => reject(new Error(`STARTTLS hiba: ${err.message}`)));
    });
  }

  close() {
    try {
      this.socket?.end();
    } catch {
      // ignore
    }
  }
}

function connectSocket({ host, port, implicitTls, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const onError = (err) => reject(new Error(`SMTP kapcsolódási hiba (${host}:${port}): ${err.message}`));
    const onTimeout = () => {
      socket.destroy();
      reject(new Error(`SMTP kapcsolati időtúllépés (${host}:${port}).`));
    };

    const socket = implicitTls
      ? tls.connect({ host, port, servername: host }, () => {
          socket.off('error', onError);
          socket.off('timeout', onTimeout);
          resolve(socket);
        })
      : net.connect({ host, port }, () => {
          socket.off('error', onError);
          socket.off('timeout', onTimeout);
          resolve(socket);
        });

    socket.setTimeout(timeoutMs);
    socket.once('error', onError);
    socket.once('timeout', onTimeout);
  });
}

export async function sendSmtpMail({
  host,
  port = 587,
  secure = 'starttls', // 'starttls' | 'ssl' | 'none'
  user = '',
  pass = '',
  from,
  to,
  subject,
  text,
  html,
  timeoutMs = DEFAULT_TIMEOUT_MS
}) {
  const cleanHost = String(host || '').trim();
  const cleanPort = Number(port) || 587;
  const recipients = Array.isArray(to) ? parseRecipients(to.join(',')) : parseRecipients(to);
  const fromAddr = extractAddress(from || user);

  if (!cleanHost) throw new Error('Az SMTP szerver címe nincs megadva.');
  if (!fromAddr || !fromAddr.includes('@')) throw new Error('A feladó e-mail cím érvénytelen vagy hiányzik.');
  if (recipients.length === 0) throw new Error('Nincs érvényes címzett e-mail cím megadva.');

  const mode = String(secure || 'starttls').toLowerCase();
  const implicitTls = mode === 'ssl' || mode === 'tls' || mode === 'true';

  const socket = await connectSocket({ host: cleanHost, port: cleanPort, implicitTls, timeoutMs });
  const session = new SmtpSession(socket, timeoutMs);

  try {
    // 1. Server greeting
    await session.command(null, [220]);

    // 2. EHLO
    const ehloHost = 'szerviznaplo.local';
    let ehlo = await session.command(`EHLO ${ehloHost}`, [250]);

    // 3. Optional STARTTLS
    if (mode === 'starttls') {
      const supportsStartTls = ehlo.lines.some((l) => /STARTTLS/i.test(l));
      if (!supportsStartTls) {
        throw new Error('Az SMTP szerver nem támogatja a STARTTLS titkosítást ezen a porton.');
      }
      await session.command('STARTTLS', [220]);
      await session.upgradeTls(cleanHost, true);
      ehlo = await session.command(`EHLO ${ehloHost}`, [250]);
    }

    // 4. Authentication (if username is configured)
    const cleanUser = String(user || '').trim();
    if (cleanUser) {
      const authLine = ehlo.lines.find((l) => /AUTH[\s=]/i.test(l)) || '';
      const usePlain = /\bPLAIN\b/i.test(authLine) || !/\bLOGIN\b/i.test(authLine);

      if (usePlain) {
        const token = Buffer.from(`\u0000${cleanUser}\u0000${String(pass || '')}`, 'utf8').toString('base64');
        await session.command(`AUTH PLAIN ${token}`, [235]);
      } else {
        await session.command('AUTH LOGIN', [334]);
        await session.command(Buffer.from(cleanUser, 'utf8').toString('base64'), [334]);
        await session.command(Buffer.from(String(pass || ''), 'utf8').toString('base64'), [235]);
      }
    }

    // 5. Envelope & Message body
    await session.command(`MAIL FROM:<${fromAddr}>`, [250]);
    for (const rcpt of recipients) {
      await session.command(`RCPT TO:<${rcpt}>`, [250, 251]);
    }
    await session.command('DATA', [354]);

    const mime = buildMimeMessage({
      from: from || fromAddr,
      to: recipients,
      subject,
      text,
      html
    });
    const payload = `${dotStuff(mime)}\r\n.`;
    await session.command(payload, [250]);

    try {
      await session.command('QUIT', [221]);
    } catch {
      // Some servers close immediately after QUIT
    }

    return { ok: true, recipients };
  } finally {
    session.close();
  }
}
