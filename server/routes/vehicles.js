import { db, generateShareToken, userCanAccessVehicle } from '../db.js';
import { requireAuth } from '../auth.js';
import { evaluateReminder } from '../notifications.js';

export function registerVehicleRoutes(app) {
  app.get('/api/vehicles', requireAuth, (req, res) => {
    const owned = db
      .prepare(
        `SELECT v.*, 'owner' AS permission, u.name AS owner_name
         FROM vehicles v
         JOIN users u ON u.id = v.owner_id
         WHERE v.owner_id = ?
         ORDER BY v.created_at ASC`
      )
      .all(req.user.id);

    const shared = db
      .prepare(
        `SELECT v.*, vs.permission, u.name AS owner_name
         FROM vehicle_shares vs
         JOIN vehicles v ON v.id = vs.vehicle_id
         JOIN users u ON u.id = v.owner_id
         WHERE vs.user_id = ?
         ORDER BY v.created_at ASC`
      )
      .all(req.user.id);

    const all = [...owned, ...shared].map((v) => {
      const remRows = db
        .prepare("SELECT * FROM reminders WHERE vehicle_id = ? AND status = 'active'")
        .all(v.id);
      let urgentCount = 0;
      for (const r of remRows) {
        const ev = evaluateReminder(r, v.current_odometer);
        if (ev.urgency !== 'ok') urgentCount++;
      }
      const svcCount = db
        .prepare('SELECT COUNT(*) AS cnt FROM service_records WHERE vehicle_id = ?')
        .get(v.id).cnt;

      return {
        ...v,
        share_enabled: Boolean(v.share_enabled),
        urgent_reminders: urgentCount,
        service_count: Number(svcCount)
      };
    });

    res.json({ vehicles: all });
  });

  app.post('/api/vehicles', requireAuth, (req, res) => {
    const b = req.body || {};
    const make = String(b.make || '').trim();
    const model = String(b.model || '').trim();
    const name = String(b.name || `${make} ${model}`).trim();

    if (!make || !model) {
      return res.status(400).json({ error: 'A márka és a típus megadása kötelező.' });
    }

    const token = generateShareToken();
    const info = db
      .prepare(
        `INSERT INTO vehicles (
          owner_id, name, make, model, year, license_plate, vin, engine_code,
          fuel_type, vehicle_type, current_odometer, color, purchase_date, purchase_price,
          notes, share_token, share_enabled
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.user.id,
        name,
        make,
        model,
        b.year ? Number(b.year) : null,
        String(b.license_plate || '').trim().toUpperCase(),
        String(b.vin || '').trim().toUpperCase(),
        String(b.engine_code || '').trim(),
        String(b.fuel_type || 'benzin'),
        String(b.vehicle_type || 'auto'),
        Math.max(0, Math.round(Number(b.current_odometer || 0))),
        String(b.color || '').trim(),
        String(b.purchase_date || '').trim(),
        Math.max(0, Math.round(Number(b.purchase_price || 0))),
        String(b.notes || '').trim(),
        token,
        0
      );

    const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(Number(info.lastInsertRowid));
    res.status(201).json({
      vehicle: { ...vehicle, permission: 'owner', share_enabled: Boolean(vehicle.share_enabled) }
    });
  });

  app.put('/api/vehicles/:id', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    const access = userCanAccessVehicle(req.user.id, vehicleId, true);
    if (!access) {
      return res.status(404).json({ error: 'A jármű nem található vagy nincs szerkesztési jogosultságod.' });
    }

    const b = req.body || {};
    const v = access.vehicle;
    const make = String(b.make ?? v.make).trim();
    const model = String(b.model ?? v.model).trim();
    const name = String(b.name ?? v.name).trim() || `${make} ${model}`;

    db.prepare(
      `UPDATE vehicles SET
        name = ?, make = ?, model = ?, year = ?, license_plate = ?, vin = ?,
        engine_code = ?, fuel_type = ?, vehicle_type = ?, current_odometer = ?,
        color = ?, purchase_date = ?, purchase_price = ?, notes = ?,
        updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      name,
      make,
      model,
      b.year !== undefined ? (b.year ? Number(b.year) : null) : v.year,
      String(b.license_plate ?? v.license_plate).trim().toUpperCase(),
      String(b.vin ?? v.vin).trim().toUpperCase(),
      String(b.engine_code ?? v.engine_code).trim(),
      String(b.fuel_type ?? v.fuel_type),
      String(b.vehicle_type ?? v.vehicle_type),
      Math.max(0, Math.round(Number(b.current_odometer ?? v.current_odometer))),
      String(b.color ?? v.color).trim(),
      String(b.purchase_date ?? v.purchase_date).trim(),
      Math.max(0, Math.round(Number(b.purchase_price ?? v.purchase_price))),
      String(b.notes ?? v.notes).trim(),
      vehicleId
    );

    const updated = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId);
    res.json({
      vehicle: { ...updated, permission: access.permission, share_enabled: Boolean(updated.share_enabled) }
    });
  });

  app.patch('/api/vehicles/:id/odometer', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    const access = userCanAccessVehicle(req.user.id, vehicleId, true);
    if (!access) {
      return res.status(404).json({ error: 'A jármű nem található vagy nincs jogosultságod.' });
    }
    const odo = Math.round(Number(req.body?.current_odometer));
    if (!Number.isFinite(odo) || odo < 0) {
      return res.status(400).json({ error: 'Érvénytelen km-óra állás.' });
    }
    db.prepare("UPDATE vehicles SET current_odometer = ?, updated_at = datetime('now') WHERE id = ?").run(odo, vehicleId);
    res.json({ ok: true, current_odometer: odo });
  });

  app.delete('/api/vehicles/:id', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId);
    if (!vehicle || vehicle.owner_id !== req.user.id) {
      return res.status(403).json({ error: 'Csak a jármű tulajdonosa törölheti a járművet.' });
    }
    db.prepare('DELETE FROM vehicles WHERE id = ?').run(vehicleId);
    res.json({ ok: true });
  });

  // Public sales sheet share link management
  app.post('/api/vehicles/:id/share-token', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    const access = userCanAccessVehicle(req.user.id, vehicleId, true);
    if (!access) {
      return res.status(404).json({ error: 'A jármű nem található.' });
    }

    let token = access.vehicle.share_token;
    let enabled = access.vehicle.share_enabled;

    if (req.body?.regenerate) {
      token = generateShareToken();
    }
    if (typeof req.body?.enabled === 'boolean') {
      enabled = req.body.enabled ? 1 : 0;
    }

    db.prepare("UPDATE vehicles SET share_token = ?, share_enabled = ?, updated_at = datetime('now') WHERE id = ?").run(
      token,
      enabled,
      vehicleId
    );

    res.json({ share_token: token, share_enabled: Boolean(enabled) });
  });

  // Shared vehicle access (közös autóhasználat)
  app.get('/api/vehicles/:id/shares', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId);
    if (!vehicle || vehicle.owner_id !== req.user.id) {
      return res.status(403).json({ error: 'Csak a tulajdonos kezelheti a megosztásokat.' });
    }

    const shares = db
      .prepare(
        `SELECT vs.id, vs.permission, vs.created_at, u.id AS user_id, u.name, u.email
         FROM vehicle_shares vs
         JOIN users u ON u.id = vs.user_id
         WHERE vs.vehicle_id = ?
         ORDER BY vs.created_at DESC`
      )
      .all(vehicleId);

    res.json({ shares });
  });

  app.post('/api/vehicles/:id/shares', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId);
    if (!vehicle || vehicle.owner_id !== req.user.id) {
      return res.status(403).json({ error: 'Csak a tulajdonos oszthatja meg a járművet.' });
    }

    const email = String(req.body?.email || '').trim().toLowerCase();
    const permission = req.body?.permission === 'viewer' ? 'viewer' : 'editor';

    const target = db.prepare('SELECT id, name, email FROM users WHERE email = ?').get(email);
    if (!target) {
      return res.status(404).json({ error: 'Nem található regisztrált felhasználó ezzel az e-mail címmel.' });
    }
    if (target.id === req.user.id) {
      return res.status(400).json({ error: 'Saját magaddal nem szükséges megosztani.' });
    }

    db.prepare(
      `INSERT INTO vehicle_shares (vehicle_id, user_id, permission)
       VALUES (?, ?, ?)
       ON CONFLICT(vehicle_id, user_id) DO UPDATE SET permission = excluded.permission`
    ).run(vehicleId, target.id, permission);

    res.status(201).json({ ok: true, user: target, permission });
  });

  app.delete('/api/vehicles/:id/shares/:shareId', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    const shareId = Number(req.params.shareId);
    const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId);
    if (!vehicle || vehicle.owner_id !== req.user.id) {
      return res.status(403).json({ error: 'Csak a tulajdonos vonhatja vissza a megosztást.' });
    }
    db.prepare('DELETE FROM vehicle_shares WHERE id = ? AND vehicle_id = ?').run(shareId, vehicleId);
    res.json({ ok: true });
  });
}
