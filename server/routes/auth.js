import { db, getSetting, seedDemoGarage } from '../db.js';
import {
  hashPassword,
  verifyPassword,
  setSessionCookie,
  clearSessionCookie,
  verifySessionToken,
  requireAuth
} from '../auth.js';

export function registerAuthRoutes(app) {
  app.get('/api/auth/status', (req, res) => {
    const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM users').get();
    const initialized = Number(countRow.cnt) > 0;
    const allowRegistration = !initialized || getSetting('allow_registration', 'true') === 'true';

    let user = null;
    const token = req.cookies?.szerviz_session;
    const payload = verifySessionToken(token);
    if (payload) {
      user = db
        .prepare('SELECT id, email, name, role, created_at FROM users WHERE id = ?')
        .get(payload.uid) || null;
    }

    res.json({
      initialized,
      allowRegistration,
      appUrl: getSetting('app_url', process.env.APP_URL || 'https://szerviz.example.com'),
      user
    });
  });

  app.post('/api/auth/register', (req, res) => {
    const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM users').get();
    const isFirstUser = Number(countRow.cnt) === 0;
    const allowReg = isFirstUser || getSetting('allow_registration', 'true') === 'true';

    if (!allowReg) {
      return res.status(403).json({ error: 'Az új regisztráció jelenleg le van tiltva.' });
    }

    const email = String(req.body?.email || '').trim().toLowerCase();
    const name = String(req.body?.name || '').trim();
    const password = String(req.body?.password || '');
    const loadDemo = Boolean(req.body?.loadDemo);

    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Adj meg egy érvényes e-mail címet.' });
    }
    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Add meg a neved (legalább 2 karakter).' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'A jelszó legyen legalább 6 karakter hosszú.' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      return res.status(409).json({ error: 'Ezzel az e-mail címmel már létezik fiók.' });
    }

    const role = isFirstUser ? 'admin' : 'user';
    const passwordHash = hashPassword(password);
    const info = db
      .prepare('INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, ?)')
      .run(email, name, passwordHash, role);

    const userId = Number(info.lastInsertRowid);
    if (loadDemo) {
      seedDemoGarage(userId);
    }

    const user = db
      .prepare('SELECT id, email, name, role, created_at FROM users WHERE id = ?')
      .get(userId);

    setSessionCookie(res, user);
    res.status(201).json({ user });
  });

  app.post('/api/auth/login', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(400).json({ error: 'Add meg az e-mail címed és a jelszavad.' });
    }

    const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      return res.status(401).json({ error: 'Hibás e-mail cím vagy jelszó.' });
    }

    const user = {
      id: userRow.id,
      email: userRow.email,
      name: userRow.name,
      role: userRow.role,
      created_at: userRow.created_at
    };

    setSessionCookie(res, user);
    res.json({ user });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  app.post('/api/auth/demo-seed', requireAuth, (req, res) => {
    const ids = seedDemoGarage(req.user.id);
    res.status(201).json({ ok: true, vehicleIds: ids });
  });
}
