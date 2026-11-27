import { db, userCanAccessVehicle } from '../db.js';
import { requireAuth } from '../auth.js';
import { evaluateReminder } from '../notifications.js';

function addMonths(dateStr, months) {
  const base = dateStr ? new Date(`${dateStr}T00:00:00Z`) : new Date();
  base.setUTCMonth(base.getUTCMonth() + Number(months));
  return base.toISOString().slice(0, 10);
}

export function registerReminderRoutes(app) {
  app.get('/api/vehicles/:id/reminders', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    const access = userCanAccessVehicle(req.user.id, vehicleId);
    if (!access) return res.status(404).json({ error: 'A jármű nem található.' });

    const rows = db
      .prepare('SELECT * FROM reminders WHERE vehicle_id = ? ORDER BY status ASC, due_date ASC, due_odometer ASC')
      .all(vehicleId);

    const enriched = rows.map((r) => ({
      ...r,
      ...(r.status === 'active'
        ? evaluateReminder(r, access.vehicle.current_odometer)
        : { days_left: null, km_left: null, urgency: 'done' })
    }));

    const order = { overdue: 0, upcoming: 1, ok: 2, done: 3 };
    enriched.sort((a, b) => (order[a.urgency] ?? 9) - (order[b.urgency] ?? 9));

    res.json({ reminders: enriched, current_odometer: access.vehicle.current_odometer });
  });

  app.post('/api/vehicles/:id/reminders', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    if (!userCanAccessVehicle(req.user.id, vehicleId, true)) {
      return res.status(403).json({ error: 'Nincs jogosultságod emlékeztetőt létrehozni.' });
    }

    const b = req.body || {};
    const title = String(b.title || '').trim();
    if (!title) return res.status(400).json({ error: 'Az emlékeztető neve kötelező.' });

    const dueDate = b.due_date ? String(b.due_date).trim() : null;
    const dueOdometer = b.due_odometer ? Math.round(Number(b.due_odometer)) : null;
    if (!dueDate && !dueOdometer) {
      return res.status(400).json({ error: 'Adj meg legalább egy határidő dátumot vagy km-óra állást.' });
    }

    const type = dueDate && dueOdometer ? 'both' : dueDate ? 'date' : 'odometer';
    const info = db
      .prepare(
        `INSERT INTO reminders (
          vehicle_id, title, category, reminder_type, due_date, due_odometer,
          recurring_months, recurring_km, notify_days_before, notify_km_before, status, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
      )
      .run(
        vehicleId,
        title,
        String(b.category || 'olajcsere'),
        type,
        dueDate,
        dueOdometer,
        b.recurring_months ? Math.round(Number(b.recurring_months)) : null,
        b.recurring_km ? Math.round(Number(b.recurring_km)) : null,
        b.notify_days_before !== undefined ? Math.max(0, Math.round(Number(b.notify_days_before))) : 14,
        b.notify_km_before !== undefined ? Math.max(0, Math.round(Number(b.notify_km_before))) : 1000,
        String(b.notes || '').trim()
      );

    const reminder = db.prepare('SELECT * FROM reminders WHERE id = ?').get(Number(info.lastInsertRowid));
    res.status(201).json({ reminder });
  });

  app.put('/api/vehicles/:id/reminders/:remId', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    const remId = Number(req.params.remId);
    if (!userCanAccessVehicle(req.user.id, vehicleId, true)) {
      return res.status(403).json({ error: 'Nincs jogosultságod.' });
    }

    const existing = db.prepare('SELECT * FROM reminders WHERE id = ? AND vehicle_id = ?').get(remId, vehicleId);
    if (!existing) return res.status(404).json({ error: 'Az emlékeztető nem található.' });

    const b = req.body || {};
    const dueDate = b.due_date !== undefined ? (b.due_date ? String(b.due_date).trim() : null) : existing.due_date;
    const dueOdo = b.due_odometer !== undefined
      ? (b.due_odometer ? Math.round(Number(b.due_odometer)) : null)
      : existing.due_odometer;
    const type = dueDate && dueOdo ? 'both' : dueDate ? 'date' : 'odometer';

    db.prepare(
      `UPDATE reminders SET
        title = ?, category = ?, reminder_type = ?, due_date = ?, due_odometer = ?,
        recurring_months = ?, recurring_km = ?, notify_days_before = ?, notify_km_before = ?,
        status = ?, notes = ?
       WHERE id = ? AND vehicle_id = ?`
    ).run(
      String(b.title ?? existing.title).trim(),
      String(b.category ?? existing.category),
      type,
      dueDate,
      dueOdo,
      b.recurring_months !== undefined ? (b.recurring_months ? Math.round(Number(b.recurring_months)) : null) : existing.recurring_months,
      b.recurring_km !== undefined ? (b.recurring_km ? Math.round(Number(b.recurring_km)) : null) : existing.recurring_km,
      b.notify_days_before !== undefined ? Math.max(0, Math.round(Number(b.notify_days_before))) : existing.notify_days_before,
      b.notify_km_before !== undefined ? Math.max(0, Math.round(Number(b.notify_km_before))) : existing.notify_km_before,
      String(b.status ?? existing.status),
      String(b.notes ?? existing.notes).trim(),
      remId,
      vehicleId
    );

    const reminder = db.prepare('SELECT * FROM reminders WHERE id = ?').get(remId);
    res.json({ reminder });
  });

  app.post('/api/vehicles/:id/reminders/:remId/complete', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    const remId = Number(req.params.remId);
    const access = userCanAccessVehicle(req.user.id, vehicleId, true);
    if (!access) return res.status(403).json({ error: 'Nincs jogosultságod.' });

    const existing = db.prepare('SELECT * FROM reminders WHERE id = ? AND vehicle_id = ?').get(remId, vehicleId);
    if (!existing) return res.status(404).json({ error: 'Az emlékeztető nem található.' });

    db.prepare("UPDATE reminders SET status = 'completed', completed_at = datetime('now') WHERE id = ?").run(remId);

    let nextReminder = null;
    if (existing.recurring_months || existing.recurring_km) {
      const todayStr = new Date().toISOString().slice(0, 10);
      const nextDate = existing.recurring_months ? addMonths(todayStr, existing.recurring_months) : null;
      const baseOdo = Number(req.body?.odometer || access.vehicle.current_odometer || existing.due_odometer || 0);
      const nextOdo = existing.recurring_km ? Math.round(baseOdo + Number(existing.recurring_km)) : null;
      const nextType = nextDate && nextOdo ? 'both' : nextDate ? 'date' : 'odometer';

      const info = db
        .prepare(
          `INSERT INTO reminders (
            vehicle_id, title, category, reminder_type, due_date, due_odometer,
            recurring_months, recurring_km, notify_days_before, notify_km_before, status, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
        )
        .run(
          vehicleId,
          existing.title,
          existing.category,
          nextType,
          nextDate,
          nextOdo,
          existing.recurring_months,
          existing.recurring_km,
          existing.notify_days_before,
          existing.notify_km_before,
          existing.notes
        );
      nextReminder = db.prepare('SELECT * FROM reminders WHERE id = ?').get(Number(info.lastInsertRowid));
    }

    res.json({ ok: true, nextReminder });
  });

  app.delete('/api/vehicles/:id/reminders/:remId', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    const remId = Number(req.params.remId);
    if (!userCanAccessVehicle(req.user.id, vehicleId, true)) {
      return res.status(403).json({ error: 'Nincs jogosultságod.' });
    }
    db.prepare('DELETE FROM reminders WHERE id = ? AND vehicle_id = ?').run(remId, vehicleId);
    res.json({ ok: true });
  });
}
