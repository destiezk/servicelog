import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db, getDataPaths, userCanAccessVehicle, syncVehicleOdometer } from '../db.js';
import { requireAuth, verifySessionToken } from '../auth.js';

const ALLOWED_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.pdf']);

function saveUploadedFiles(recordType, recordId, files) {
  if (!files || files.length === 0) return [];
  const { UPLOADS_DIR } = getDataPaths();
  const saved = [];
  const insert = db.prepare(
    `INSERT INTO attachments (record_type, record_id, filename, original_name, mime_type, size)
     VALUES (?, ?, ?, ?, ?, ?)`
  );

  for (const file of files) {
    const ext = path.extname(file.originalName || '').toLowerCase();
    if (!ALLOWED_EXTS.has(ext)) continue;
    const filename = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
    fs.writeFileSync(path.join(UPLOADS_DIR, filename), file.buffer);
    const info = insert.run(
      recordType,
      recordId,
      filename,
      file.originalName,
      file.mimeType || 'application/octet-stream',
      file.size || file.buffer.length
    );
    saved.push({
      id: Number(info.lastInsertRowid),
      filename,
      original_name: file.originalName,
      mime_type: file.mimeType,
      size: file.size
    });
  }
  return saved;
}

export function registerServiceRoutes(app) {
  app.get('/api/vehicles/:id/services', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    if (!userCanAccessVehicle(req.user.id, vehicleId)) {
      return res.status(404).json({ error: 'A jármű nem található.' });
    }

    const records = db
      .prepare(
        `SELECT s.*, u.name AS created_by_name
         FROM service_records s
         LEFT JOIN users u ON u.id = s.user_id
         WHERE s.vehicle_id = ?
         ORDER BY s.date DESC, s.odometer DESC, s.id DESC`
      )
      .all(vehicleId);

    const attRows = db
      .prepare(
        `SELECT a.* FROM attachments a
         JOIN service_records s ON s.id = a.record_id
         WHERE a.record_type = 'service' AND s.vehicle_id = ?`
      )
      .all(vehicleId);

    const attMap = new Map();
    for (const a of attRows) {
      if (!attMap.has(a.record_id)) attMap.set(a.record_id, []);
      attMap.get(a.record_id).push(a);
    }

    res.json({
      records: records.map((r) => ({ ...r, attachments: attMap.get(r.id) || [] }))
    });
  });

  app.post('/api/vehicles/:id/services', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    if (!userCanAccessVehicle(req.user.id, vehicleId, true)) {
      return res.status(403).json({ error: 'Nincs jogosultságod bejegyzést rögzíteni ehhez a járműhöz.' });
    }

    const b = req.body || {};
    const title = String(b.title || '').trim();
    const date = String(b.date || new Date().toISOString().slice(0, 10)).trim();
    if (!title) {
      return res.status(400).json({ error: 'A szerviz megnevezése kötelező.' });
    }

    const odometer = Math.max(0, Math.round(Number(b.odometer || 0)));
    const costParts = Math.max(0, Math.round(Number(b.cost_parts || 0)));
    const costLabor = Math.max(0, Math.round(Number(b.cost_labor || 0)));
    const totalCost = b.total_cost !== undefined && b.total_cost !== ''
      ? Math.max(0, Math.round(Number(b.total_cost)))
      : costParts + costLabor;

    const info = db
      .prepare(
        `INSERT INTO service_records (
          vehicle_id, user_id, date, odometer, category, title, shop_name,
          cost_parts, cost_labor, total_cost, notes, next_service_km, next_service_date
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        vehicleId,
        req.user.id,
        date,
        odometer,
        String(b.category || 'karbantartas'),
        title,
        String(b.shop_name || '').trim(),
        costParts,
        costLabor,
        totalCost,
        String(b.notes || '').trim(),
        b.next_service_km ? Math.round(Number(b.next_service_km)) : null,
        b.next_service_date ? String(b.next_service_date).trim() : null
      );

    const recordId = Number(info.lastInsertRowid);
    syncVehicleOdometer(vehicleId, odometer);

    const attachments = saveUploadedFiles('service', recordId, req.files);
    const record = db.prepare('SELECT * FROM service_records WHERE id = ?').get(recordId);
    res.status(201).json({ record: { ...record, attachments } });
  });

  app.put('/api/vehicles/:id/services/:recordId', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    const recordId = Number(req.params.recordId);
    if (!userCanAccessVehicle(req.user.id, vehicleId, true)) {
      return res.status(403).json({ error: 'Nincs szerkesztési jogosultságod.' });
    }

    const existing = db
      .prepare('SELECT * FROM service_records WHERE id = ? AND vehicle_id = ?')
      .get(recordId, vehicleId);
    if (!existing) {
      return res.status(404).json({ error: 'A szervizbejegyzés nem található.' });
    }

    const b = req.body || {};
    const odometer = Math.max(0, Math.round(Number(b.odometer ?? existing.odometer)));
    const costParts = Math.max(0, Math.round(Number(b.cost_parts ?? existing.cost_parts)));
    const costLabor = Math.max(0, Math.round(Number(b.cost_labor ?? existing.cost_labor)));
    const totalCost = b.total_cost !== undefined && b.total_cost !== ''
      ? Math.max(0, Math.round(Number(b.total_cost)))
      : costParts + costLabor;

    db.prepare(
      `UPDATE service_records SET
        date = ?, odometer = ?, category = ?, title = ?, shop_name = ?,
        cost_parts = ?, cost_labor = ?, total_cost = ?, notes = ?,
        next_service_km = ?, next_service_date = ?
       WHERE id = ? AND vehicle_id = ?`
    ).run(
      String(b.date ?? existing.date).trim(),
      odometer,
      String(b.category ?? existing.category),
      String(b.title ?? existing.title).trim(),
      String(b.shop_name ?? existing.shop_name).trim(),
      costParts,
      costLabor,
      totalCost,
      String(b.notes ?? existing.notes).trim(),
      b.next_service_km !== undefined ? (b.next_service_km ? Math.round(Number(b.next_service_km)) : null) : existing.next_service_km,
      b.next_service_date !== undefined ? (b.next_service_date ? String(b.next_service_date).trim() : null) : existing.next_service_date,
      recordId,
      vehicleId
    );

    syncVehicleOdometer(vehicleId, odometer);
    saveUploadedFiles('service', recordId, req.files);

    const record = db.prepare('SELECT * FROM service_records WHERE id = ?').get(recordId);
    const attachments = db
      .prepare("SELECT * FROM attachments WHERE record_type = 'service' AND record_id = ?")
      .all(recordId);
    res.json({ record: { ...record, attachments } });
  });

  app.delete('/api/vehicles/:id/services/:recordId', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    const recordId = Number(req.params.recordId);
    if (!userCanAccessVehicle(req.user.id, vehicleId, true)) {
      return res.status(403).json({ error: 'Nincs törlési jogosultságod.' });
    }

    const { UPLOADS_DIR } = getDataPaths();
    const atts = db
      .prepare("SELECT * FROM attachments WHERE record_type = 'service' AND record_id = ?")
      .all(recordId);
    for (const a of atts) {
      const fp = path.join(UPLOADS_DIR, a.filename);
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    }
    db.prepare("DELETE FROM attachments WHERE record_type = 'service' AND record_id = ?").run(recordId);
    db.prepare('DELETE FROM service_records WHERE id = ? AND vehicle_id = ?').run(recordId, vehicleId);
    res.json({ ok: true });
  });

  app.post('/api/vehicles/:id/services/:recordId/attachments', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    const recordId = Number(req.params.recordId);
    if (!userCanAccessVehicle(req.user.id, vehicleId, true)) {
      return res.status(403).json({ error: 'Nincs jogosultságod.' });
    }
    const saved = saveUploadedFiles('service', recordId, req.files);
    res.status(201).json({ attachments: saved });
  });

  app.delete('/api/attachments/:attachmentId', requireAuth, (req, res) => {
    const attId = Number(req.params.attachmentId);
    const att = db.prepare('SELECT * FROM attachments WHERE id = ?').get(attId);
    if (!att) return res.status(404).json({ error: 'A csatolmány nem található.' });

    if (att.record_type === 'service') {
      const rec = db.prepare('SELECT vehicle_id FROM service_records WHERE id = ?').get(att.record_id);
      if (!rec || !userCanAccessVehicle(req.user.id, rec.vehicle_id, true)) {
        return res.status(403).json({ error: 'Nincs jogosultságod a törléshez.' });
      }
    }

    const { UPLOADS_DIR } = getDataPaths();
    const fp = path.join(UPLOADS_DIR, att.filename);
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
    db.prepare('DELETE FROM attachments WHERE id = ?').run(attId);
    res.json({ ok: true });
  });

  app.get('/api/attachments/:attachmentId/file', (req, res) => {
    const attId = Number(req.params.attachmentId);
    const att = db.prepare('SELECT * FROM attachments WHERE id = ?').get(attId);
    if (!att) return res.status(404).json({ error: 'A csatolmány nem található.' });

    const payload = verifySessionToken(req.cookies?.szerviz_session);
    const shareToken = req.query.token;
    let allowed = false;

    if (att.record_type === 'service') {
      const rec = db.prepare('SELECT vehicle_id FROM service_records WHERE id = ?').get(att.record_id);
      if (rec) {
        if (payload && userCanAccessVehicle(payload.uid, rec.vehicle_id)) {
          allowed = true;
        } else if (shareToken) {
          const v = db
            .prepare('SELECT id FROM vehicles WHERE id = ? AND share_token = ? AND share_enabled = 1')
            .get(rec.vehicle_id, shareToken);
          if (v) allowed = true;
        }
      }
    }

    if (!allowed) {
      return res.status(403).json({ error: 'Nincs jogosultságod a fájl megtekintéséhez.' });
    }

    const { UPLOADS_DIR } = getDataPaths();
    const fp = path.join(UPLOADS_DIR, att.filename);
    res.sendFile(fp, {
      mimeType: att.mime_type,
      downloadName: att.original_name,
      cacheControl: 'private, max-age=3600'
    });
  });
}
