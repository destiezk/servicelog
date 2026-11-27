import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8'
};

export function parseCookies(cookieHeader = '') {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function serializeCookie(name, value, options = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  if (options.maxAge !== undefined) parts.push(`Max-Age=${Math.floor(options.maxAge / 1000)}`);
  if (options.path) parts.push(`Path=${options.path}`);
  if (options.httpOnly) parts.push('HttpOnly');
  if (options.sameSite) parts.push(`SameSite=${options.sameSite}`);
  if (options.secure) parts.push('Secure');
  return parts.join('; ');
}

export function readRawBody(req, maxBytes = 16 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Object.assign(new Error('A feltöltött adat meghaladja a megengedett méretet.'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/**
 * Parses multipart/form-data binary payloads into { fields, files }.
 */
export function parseMultipart(buffer, contentType) {
  const match = String(contentType || '').match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!match) {
    throw Object.assign(new Error('Érvénytelen multipart/form-data kérés.'), { statusCode: 400 });
  }
  const boundary = `--${match[1] || match[2]}`;
  const boundaryBuf = Buffer.from(boundary);
  const headerSep = Buffer.from('\r\n\r\n');

  const fields = {};
  const files = [];

  let pos = buffer.indexOf(boundaryBuf);
  while (pos !== -1) {
    pos += boundaryBuf.length;
    // Closing boundary "--"
    if (buffer[pos] === 45 && buffer[pos + 1] === 45) break;
    // Skip leading CRLF
    if (buffer[pos] === 13 && buffer[pos + 1] === 10) pos += 2;

    const nextBoundary = buffer.indexOf(boundaryBuf, pos);
    if (nextBoundary === -1) break;

    const headerEnd = buffer.indexOf(headerSep, pos);
    if (headerEnd === -1 || headerEnd > nextBoundary) {
      pos = nextBoundary;
      continue;
    }

    const headerStr = buffer.subarray(pos, headerEnd).toString('utf8');
    // Trim trailing CRLF before next boundary
    let bodyEnd = nextBoundary;
    if (buffer[bodyEnd - 2] === 13 && buffer[bodyEnd - 1] === 10) bodyEnd -= 2;
    const content = buffer.subarray(headerEnd + 4, bodyEnd);

    const dispMatch = headerStr.match(/Content-Disposition:\s*form-data;([^\r\n]+)/i);
    if (dispMatch) {
      const nameMatch = dispMatch[1].match(/name="([^"]+)"/i);
      const fileMatch = dispMatch[1].match(/filename="([^"]*)"/i);
      const typeMatch = headerStr.match(/Content-Type:\s*([^\r\n]+)/i);
      const fieldName = nameMatch ? nameMatch[1] : '';

      if (fileMatch && fileMatch[1]) {
        files.push({
          fieldName,
          originalName: path.basename(fileMatch[1]),
          mimeType: (typeMatch ? typeMatch[1].trim() : 'application/octet-stream'),
          buffer: content,
          size: content.length
        });
      } else if (fieldName) {
        fields[fieldName] = content.toString('utf8');
      }
    }

    pos = nextBoundary;
  }

  return { fields, files };
}

function compilePattern(pattern) {
  const keys = [];
  const regexStr = pattern
    .replace(/\/+$/, '')
    .replace(/:([A-Za-z0-9_]+)/g, (_, key) => {
      keys.push(key);
      return '([^/]+)';
    });
  return {
    keys,
    regex: new RegExp(`^${regexStr || ''}/?$`)
  };
}

export class MiniApp {
  constructor() {
    this.routes = [];
    this.staticDir = null;
  }

  addRoute(method, pattern, ...handlers) {
    const { keys, regex } = compilePattern(pattern);
    this.routes.push({ method: method.toUpperCase(), pattern, keys, regex, handlers });
  }

  get(pattern, ...handlers) { this.addRoute('GET', pattern, ...handlers); }
  post(pattern, ...handlers) { this.addRoute('POST', pattern, ...handlers); }
  put(pattern, ...handlers) { this.addRoute('PUT', pattern, ...handlers); }
  patch(pattern, ...handlers) { this.addRoute('PATCH', pattern, ...handlers); }
  delete(pattern, ...handlers) { this.addRoute('DELETE', pattern, ...handlers); }

  setStaticDir(dir) {
    this.staticDir = path.resolve(dir);
  }

  enhanceRes(req, res) {
    const cookiesToSet = [];
    res.statusCode = 200;

    res.status = (code) => {
      res.statusCode = code;
      return res;
    };

    res.cookie = (name, value, options = {}) => {
      cookiesToSet.push(serializeCookie(name, value, options));
      res.setHeader('Set-Cookie', cookiesToSet);
      return res;
    };

    res.clearCookie = (name, options = {}) => {
      cookiesToSet.push(serializeCookie(name, '', { ...options, maxAge: 0 }));
      res.setHeader('Set-Cookie', cookiesToSet);
      return res;
    };

    res.json = (data) => {
      if (res.writableEnded) return;
      const body = Buffer.from(JSON.stringify(data));
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      this.sendBuffered(req, res, body);
    };

    res.sendFile = (filePath, options = {}) => {
      if (res.writableEnded) return;
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        res.status(404).json({ error: 'A fájl nem található.' });
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      const mime = options.mimeType || MIME_TYPES[ext] || 'application/octet-stream';
      res.setHeader('Content-Type', mime);
      if (options.cacheControl) {
        res.setHeader('Cache-Control', options.cacheControl);
      }
      if (options.downloadName) {
        const safe = options.downloadName.replace(/["\r\n]/g, '');
        res.setHeader('Content-Disposition', `inline; filename="${safe}"`);
      }
      const data = fs.readFileSync(filePath);
      this.sendBuffered(req, res, data, mime.startsWith('text/') || mime.includes('json') || mime.includes('javascript') || mime.includes('svg'));
    };
  }

  sendBuffered(req, res, buffer, compressible = true) {
    const acceptEnc = String(req.headers['accept-encoding'] || '');
    if (compressible && buffer.length > 1024 && acceptEnc.includes('gzip')) {
      const gz = zlib.gzipSync(buffer);
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', gz.length);
      res.end(gz);
    } else {
      res.setHeader('Content-Length', buffer.length);
      res.end(buffer);
    }
  }

  async handleRequest(req, res) {
    this.enhanceRes(req, res);

    // Basic security headers
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    req.pathname = decodeURIComponent(urlObj.pathname);
    req.query = Object.fromEntries(urlObj.searchParams.entries());
    req.cookies = parseCookies(req.headers.cookie);
    req.params = {};
    req.body = {};
    req.files = [];

    const method = (req.method || 'GET').toUpperCase();

    try {
      // Match API / dynamic routes
      for (const route of this.routes) {
        if (route.method !== method) continue;
        const m = req.pathname.match(route.regex);
        if (!m) continue;

        route.keys.forEach((key, idx) => {
          req.params[key] = decodeURIComponent(m[idx + 1]);
        });

        // Parse request body if applicable
        if (['POST', 'PUT', 'PATCH'].includes(method)) {
          const ct = String(req.headers['content-type'] || '');
          if (ct.includes('application/json')) {
            const raw = await readRawBody(req, 5 * 1024 * 1024);
            if (raw.length > 0) {
              try {
                req.body = JSON.parse(raw.toString('utf8'));
              } catch {
                return res.status(400).json({ error: 'Érvénytelen JSON kérés.' });
              }
            }
          } else if (ct.includes('multipart/form-data')) {
            const raw = await readRawBody(req, 20 * 1024 * 1024);
            const parsed = parseMultipart(raw, ct);
            req.body = parsed.fields;
            req.files = parsed.files;
          }
        }

        let idx = 0;
        const next = async (err) => {
          if (err) throw err;
          if (res.writableEnded) return;
          const fn = route.handlers[idx++];
          if (!fn) return;
          await fn(req, res, next);
        };
        await next();
        return;
      }

      // Serve static files from public/
      if (this.staticDir && (method === 'GET' || method === 'HEAD')) {
        const rel = req.pathname === '/' ? 'index.html' : req.pathname.replace(/^\/+/, '');
        const candidate = path.resolve(this.staticDir, rel);
        if (candidate.startsWith(this.staticDir) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          const isImmutable = /\.(svg|png|jpg|jpeg|webp|ico)$/.test(candidate);
          return res.sendFile(candidate, {
            cacheControl: isImmutable ? 'public, max-age=86400' : 'no-cache'
          });
        }
        // SPA fallback for frontend routes (e.g. /megosztas/:token)
        if (!req.pathname.startsWith('/api/')) {
          const indexFile = path.join(this.staticDir, 'index.html');
          if (fs.existsSync(indexFile)) {
            return res.sendFile(indexFile, { cacheControl: 'no-cache' });
          }
        }
      }

      res.status(404).json({ error: 'A kért végpont nem található.' });
    } catch (err) {
      const code = err?.statusCode || 500;
      if (code >= 500) {
        console.error('[SzervizNapló hiba]', err);
      }
      if (!res.writableEnded) {
        res.status(code).json({
          error: code >= 500 ? 'Belső szerverhiba történt.' : (err.message || 'Hibás kérés.')
        });
      }
    }
  }

  listen(port, host, callback) {
    const server = http.createServer((req, res) => this.handleRequest(req, res));
    server.listen(port, host, callback);
    return server;
  }
}
