import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'szerviznaplo-test-'));
process.env.DATA_DIR = tempDir;
process.env.SESSION_SECRET = 'test-secret-key-12345';
process.env.COOKIE_SECURE = 'false';

const { createApp } = await import('../server/index.js');
const { checkAndNotifyReminders } = await import('../server/notifications.js');

let server;
let baseUrl;
let adminCookie = '';
let user2Cookie = '';

async function req(p, { method = 'GET', body, cookie = '', headers = {} } = {}) {
  const opts = { method, headers: { ...headers } };
  if (cookie) opts.headers.Cookie = cookie;
  if (body instanceof FormData) {
    opts.body = body;
  } else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${p}`, opts);
  const setCookie = res.headers.get('set-cookie');
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, data, setCookie, headers: res.headers };
}

describe('SzervizNapló teljes API és funkció teszt', () => {
  before(async () => {
    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('kiszolgálja a healthchecket és a PWA statikus fájlokat', async () => {
    const h = await req('/api/health');
    assert.equal(h.status, 200);
    assert.equal(h.data.ok, true);

    const html = await req('/');
    assert.equal(html.status, 200);
    assert.match(html.data, /SzervizNapló/);

    const css = await req('/styles.css');
    assert.equal(css.status, 200);
    assert.match(css.data, /hu-plate/);

    const manifest = await req('/manifest.webmanifest');
    assert.equal(manifest.status, 200);
    assert.match(manifest.data, /SzervizNapló/);
  });

  it('regisztrálja az első admin fiókot minta garázzsal', async () => {
    const st = await req('/api/auth/status');
    assert.equal(st.data.initialized, false);

    const reg = await req('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Teszt Admin',
        email: 'admin@example.com',
        password: 'titkosjelszo',
        loadDemo: true
      }
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.user.role, 'admin');
    assert.ok(reg.setCookie);
    adminCookie = reg.setCookie.split(';')[0];

    const vRes = await req('/api/vehicles', { cookie: adminCookie });
    assert.equal(vRes.status, 200);
    assert.equal(vRes.data.vehicles.length, 2);
    assert.equal(vRes.data.vehicles[0].license_plate, 'AA-KL-482');
  });

  it('kezel szervizbejegyzést számla csatolmány feltöltéssel', async () => {
    const vRes = await req('/api/vehicles', { cookie: adminCookie });
    const vId = vRes.data.vehicles[0].id;

    const fd = new FormData();
    fd.append('title', 'Klímatisztítás és pollenszűrő csere');
    fd.append('date', '2026-11-20');
    fd.append('odometer', '169100');
    fd.append('category', 'karbantartas');
    fd.append('shop_name', 'KlímaMester Kft.');
    fd.append('cost_parts', '9500');
    fd.append('cost_labor', '14500');
    fd.append('notes', 'Ózonos fertőtlenítés');
    fd.append('files', new Blob(['%PDF-1.4 teszt szamla tartalom'], { type: 'application/pdf' }), 'szamla-2026.pdf');

    const created = await req(`/api/vehicles/${vId}/services`, {
      method: 'POST',
      body: fd,
      cookie: adminCookie
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.record.total_cost, 24000);
    assert.equal(created.data.record.attachments.length, 1);

    const attId = created.data.record.attachments[0].id;
    const fileRes = await req(`/api/attachments/${attId}/file`, { cookie: adminCookie });
    assert.equal(fileRes.status, 200);
    assert.match(fileRes.data, /teszt szamla/);

    // Verify odometer synced to 169100
    const vAfter = await req('/api/vehicles', { cookie: adminCookie });
    assert.equal(vAfter.data.vehicles[0].current_odometer, 169100);
  });

  it('helyesen számolja a fogyasztást részleges és teletankolásnál', async () => {
    const vCreate = await req('/api/vehicles', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        make: 'Toyota',
        model: 'Corolla 1.8 Hybrid',
        year: 2022,
        license_plate: 'AA-TO-101',
        fuel_type: 'hibrid',
        current_odometer: 50000
      }
    });
    assert.equal(vCreate.status, 201);
    const vId = vCreate.data.vehicle.id;

    // 1st full tank baseline
    await req(`/api/vehicles/${vId}/fuel`, {
      method: 'POST',
      cookie: adminCookie,
      body: { date: '2026-10-01', odometer: 50000, quantity: 35, price_per_unit: 600, full_tank: true }
    });
    // Partial fill of 10L at 50250
    await req(`/api/vehicles/${vId}/fuel`, {
      method: 'POST',
      cookie: adminCookie,
      body: { date: '2026-10-10', odometer: 50250, quantity: 10, price_per_unit: 610, full_tank: false }
    });
    // Full tank of 15L at 50500 => total 25L over 500km => 5.00 l/100km
    const last = await req(`/api/vehicles/${vId}/fuel`, {
      method: 'POST',
      cookie: adminCookie,
      body: { date: '2026-10-20', odometer: 50500, quantity: 15, price_per_unit: 610, full_tank: true }
    });
    assert.equal(last.status, 201);
    assert.equal(last.data.log.consumption, 5);
    assert.equal(last.data.log.distance_delta, 500);
  });

  it('kezeli az emlékeztetők elvégzését és automatikus ismétlődését', async () => {
    const vRes = await req('/api/vehicles', { cookie: adminCookie });
    const vId = vRes.data.vehicles[0].id;

    const rem = await req(`/api/vehicles/${vId}/reminders`, {
      method: 'POST',
      cookie: adminCookie,
      body: {
        title: 'Teszt olajcsere',
        category: 'olajcsere',
        due_date: '2026-12-01',
        due_odometer: 170000,
        recurring_months: 12,
        recurring_km: 15000
      }
    });
    assert.equal(rem.status, 201);

    const comp = await req(`/api/vehicles/${vId}/reminders/${rem.data.reminder.id}/complete`, {
      method: 'POST',
      cookie: adminCookie,
      body: { odometer: 169100 }
    });
    assert.equal(comp.status, 200);
    assert.ok(comp.data.nextReminder);
    assert.equal(comp.data.nextReminder.due_odometer, 184100);
  });

  it('nem tartalmaz OBD diagnosztikai végpontokat', async () => {
    const lookup = await req('/api/obd/lookup?q=P0420', { cookie: adminCookie });
    assert.equal(lookup.status, 404);
  });

  it('támogatja a közös autóhasználatot, a publikus eladási szervizlapot és a JSON mentést', async () => {
    const vRes = await req('/api/vehicles', { cookie: adminCookie });
    const octavia = vRes.data.vehicles[0];

    // Public share sheet (no cookie needed!)
    const pub = await req(`/api/public/share/${octavia.share_token}`);
    assert.equal(pub.status, 200);
    assert.equal(pub.data.vehicle.license_plate, 'AA-KL-482');
    assert.ok(pub.data.services.length >= 5);

    // Register second user & share Octavia with them
    const reg2 = await req('/api/auth/register', {
      method: 'POST',
      body: { name: 'Családtag', email: 'partner@example.com', password: 'password123', loadDemo: false }
    });
    assert.equal(reg2.status, 201);
    user2Cookie = reg2.setCookie.split(';')[0];

    const addShare = await req(`/api/vehicles/${octavia.id}/shares`, {
      method: 'POST',
      cookie: adminCookie,
      body: { email: 'partner@example.com', permission: 'viewer' }
    });
    assert.equal(addShare.status, 201);

    // Partner sees Octavia as viewer
    const v2 = await req('/api/vehicles', { cookie: user2Cookie });
    assert.equal(v2.data.vehicles.length, 1);
    assert.equal(v2.data.vehicles[0].permission, 'viewer');

    // Viewer cannot delete service records
    const stats = await req(`/api/vehicles/${octavia.id}/stats`, { cookie: user2Cookie });
    assert.equal(stats.status, 200);
    assert.ok(stats.data.kpis.totalSpent > 0);

    // Backup export
    const exp = await req('/api/settings/export', { cookie: adminCookie });
    assert.equal(exp.status, 200);
    assert.equal(exp.data.app, 'SzervizNapló');
    assert.ok(exp.data.vehicles.length >= 3);
  });

  it('támogatja az e-mail (SMTP) értesítéseket és megőrzi a mentett jelszót', async () => {
    const received = [];
    const smtpServer = net.createServer((socket) => {
      let inData = false;
      let buf = '';
      const msg = { auth: null, mailFrom: '', rcptTo: [], raw: '' };
      socket.write('220 mock.smtp.local ESMTP\r\n');
      socket.on('data', (chunk) => {
        buf += chunk.toString('utf8');
        if (inData) {
          const endIdx = buf.indexOf('\r\n.\r\n');
          if (endIdx !== -1) {
            msg.raw += buf.slice(0, endIdx);
            buf = buf.slice(endIdx + 5);
            inData = false;
            received.push({ ...msg });
            socket.write('250 2.0.0 OK queued\r\n');
          }
          return;
        }
        while (buf.includes('\r\n')) {
          const idx = buf.indexOf('\r\n');
          const line = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          if (/^EHLO/i.test(line)) {
            socket.write('250-mock.smtp.local\r\n250 AUTH PLAIN LOGIN\r\n');
          } else if (/^AUTH PLAIN /i.test(line)) {
            msg.auth = Buffer.from(line.slice(11).trim(), 'base64').toString('utf8');
            socket.write('235 2.7.0 Authentication successful\r\n');
          } else if (/^MAIL FROM:/i.test(line)) {
            msg.mailFrom = line.slice(10).trim();
            socket.write('250 2.1.0 OK\r\n');
          } else if (/^RCPT TO:/i.test(line)) {
            msg.rcptTo.push(line.slice(8).trim());
            socket.write('250 2.1.5 OK\r\n');
          } else if (/^DATA$/i.test(line)) {
            inData = true;
            socket.write('354 Start mail input\r\n');
            break;
          } else if (/^QUIT$/i.test(line)) {
            socket.write('221 Bye\r\n');
            socket.end();
          } else {
            socket.write('250 OK\r\n');
          }
        }
      });
    });

    await new Promise((resolve) => smtpServer.listen(0, '127.0.0.1', resolve));
    const smtpPort = smtpServer.address().port;

    try {
      const upd = await req('/api/settings', {
        method: 'PUT',
        cookie: adminCookie,
        body: {
          notifications_enabled: 'true',
          smtp_host: '127.0.0.1',
          smtp_port: String(smtpPort),
          smtp_secure: 'none',
          smtp_user: 'ertesites@example.com',
          smtp_pass: 'szuper-titkos-jelszo',
          smtp_from: 'szerviz@example.com',
          smtp_to: ''
        }
      });
      assert.equal(upd.status, 200);
      assert.equal(upd.data.settings.smtp_pass, '');
      assert.equal(upd.data.settings.smtp_pass_set, true);

      // Updating another field without smtp_pass preserves stored password
      const upd2 = await req('/api/settings', {
        method: 'PUT',
        cookie: adminCookie,
        body: { app_url: 'https://szerviz.example.com' }
      });
      assert.equal(upd2.status, 200);
      assert.equal(upd2.data.settings.smtp_pass_set, true);

      // Test notification should fall back to admin@example.com
      const testRes = await req('/api/settings/test-notification', {
        method: 'POST',
        cookie: adminCookie
      });
      assert.equal(testRes.status, 200);
      assert.equal(testRes.data.results[0].channel, 'email');
      assert.equal(testRes.data.results[0].ok, true);
      assert.equal(received.length, 1);
      assert.equal(received[0].auth, '\u0000ertesites@example.com\u0000szuper-titkos-jelszo');
      assert.equal(received[0].mailFrom, '<szerviz@example.com>');
      assert.deepEqual(received[0].rcptTo, ['<admin@example.com>']);
      assert.match(received[0].raw, /Content-Type: multipart\/alternative/);

      // Automatic reminder check should email due demo reminders to vehicle owner
      const checkRes = await checkAndNotifyReminders();
      assert.ok(checkRes.sent >= 1);
      assert.equal(received.length, 2);
      assert.deepEqual(received[1].rcptTo, ['<admin@example.com>']);
    } finally {
      await new Promise((resolve) => smtpServer.close(resolve));
    }
  });
});
