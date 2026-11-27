import {
  db,
  userCanAccessVehicle,
  syncVehicleOdometer,
  recalculateFuelConsumption
} from '../db.js';
import { requireAuth } from '../auth.js';

export function registerFuelRoutes(app) {
  app.get('/api/vehicles/:id/fuel', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    const access = userCanAccessVehicle(req.user.id, vehicleId);
    if (!access) {
      return res.status(404).json({ error: 'A jármű nem található.' });
    }

    const logs = db
      .prepare(
        `SELECT f.*, u.name AS created_by_name
         FROM fuel_logs f
         LEFT JOIN users u ON u.id = f.user_id
         WHERE f.vehicle_id = ?
         ORDER BY f.date DESC, f.odometer DESC, f.id DESC`
      )
      .all(vehicleId)
      .map((l) => ({ ...l, full_tank: Boolean(l.full_tank) }));

    const validCons = logs.filter((l) => l.consumption !== null && Number(l.consumption) > 0);
    const avgConsumption = validCons.length > 0
      ? Math.round((validCons.reduce((acc, l) => acc + Number(l.consumption), 0) / validCons.length) * 100) / 100
      : null;

    const totalCost = logs.reduce((acc, l) => acc + Number(l.total_cost || 0), 0);
    const totalQuantity = Math.round(logs.reduce((acc, l) => acc + Number(l.quantity || 0), 0) * 100) / 100;
    const totalTrackedKm = logs.reduce((acc, l) => acc + Number(l.distance_delta || 0), 0);
    const avgCostPerKm = totalTrackedKm > 0 ? Math.round((totalCost / totalTrackedKm) * 10) / 10 : null;
    const avgPricePerUnit = totalQuantity > 0 ? Math.round(totalCost / totalQuantity) : null;

    res.json({
      logs,
      summary: {
        count: logs.length,
        avgConsumption,
        lastConsumption: validCons[0]?.consumption ?? null,
        totalCost,
        totalQuantity,
        totalTrackedKm,
        avgCostPerKm,
        avgPricePerUnit,
        defaultUnit: access.vehicle.fuel_type === 'elektromos' ? 'kWh' : 'L'
      }
    });
  });

  app.post('/api/vehicles/:id/fuel', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    const access = userCanAccessVehicle(req.user.id, vehicleId, true);
    if (!access) {
      return res.status(403).json({ error: 'Nincs jogosultságod tankolást rögzíteni.' });
    }

    const b = req.body || {};
    const odometer = Math.round(Number(b.odometer || 0));
    const quantity = Number(b.quantity || 0);
    if (!odometer || odometer <= 0) {
      return res.status(400).json({ error: 'Érvényes km-óra állás megadása kötelező.' });
    }
    if (!quantity || quantity <= 0) {
      return res.status(400).json({ error: 'Érvényes mennyiség megadása kötelező.' });
    }

    const unit = b.unit || (access.vehicle.fuel_type === 'elektromos' ? 'kWh' : 'L');
    let pricePerUnit = Number(b.price_per_unit || 0);
    let totalCost = Math.round(Number(b.total_cost || 0));

    if (totalCost > 0 && !pricePerUnit) {
      pricePerUnit = Math.round((totalCost / quantity) * 10) / 10;
    } else if (pricePerUnit > 0 && !totalCost) {
      totalCost = Math.round(pricePerUnit * quantity);
    }

    const info = db
      .prepare(
        `INSERT INTO fuel_logs (
          vehicle_id, user_id, date, odometer, quantity, unit, price_per_unit,
          total_cost, full_tank, fuel_grade, station, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        vehicleId,
        req.user.id,
        String(b.date || new Date().toISOString().slice(0, 10)).trim(),
        odometer,
        quantity,
        unit,
        pricePerUnit,
        totalCost,
        b.full_tank === false || b.full_tank === 0 ? 0 : 1,
        String(b.fuel_grade || '').trim(),
        String(b.station || '').trim(),
        String(b.notes || '').trim()
      );

    syncVehicleOdometer(vehicleId, odometer);
    recalculateFuelConsumption(vehicleId);

    const log = db.prepare('SELECT * FROM fuel_logs WHERE id = ?').get(Number(info.lastInsertRowid));
    res.status(201).json({ log: { ...log, full_tank: Boolean(log.full_tank) } });
  });

  app.put('/api/vehicles/:id/fuel/:logId', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    const logId = Number(req.params.logId);
    if (!userCanAccessVehicle(req.user.id, vehicleId, true)) {
      return res.status(403).json({ error: 'Nincs jogosultságod.' });
    }

    const existing = db.prepare('SELECT * FROM fuel_logs WHERE id = ? AND vehicle_id = ?').get(logId, vehicleId);
    if (!existing) return res.status(404).json({ error: 'A bejegyzés nem található.' });

    const b = req.body || {};
    const odometer = Math.round(Number(b.odometer ?? existing.odometer));
    const quantity = Number(b.quantity ?? existing.quantity);
    let pricePerUnit = Number(b.price_per_unit ?? existing.price_per_unit);
    let totalCost = Math.round(Number(b.total_cost ?? existing.total_cost));

    if (b.total_cost !== undefined && b.price_per_unit === undefined && quantity > 0) {
      pricePerUnit = Math.round((totalCost / quantity) * 10) / 10;
    } else if (b.price_per_unit !== undefined && b.total_cost === undefined) {
      totalCost = Math.round(pricePerUnit * quantity);
    }

    db.prepare(
      `UPDATE fuel_logs SET
        date = ?, odometer = ?, quantity = ?, unit = ?, price_per_unit = ?,
        total_cost = ?, full_tank = ?, fuel_grade = ?, station = ?, notes = ?
       WHERE id = ? AND vehicle_id = ?`
    ).run(
      String(b.date ?? existing.date).trim(),
      odometer,
      quantity,
      String(b.unit ?? existing.unit),
      pricePerUnit,
      totalCost,
      b.full_tank !== undefined ? (b.full_tank ? 1 : 0) : existing.full_tank,
      String(b.fuel_grade ?? existing.fuel_grade).trim(),
      String(b.station ?? existing.station).trim(),
      String(b.notes ?? existing.notes).trim(),
      logId,
      vehicleId
    );

    syncVehicleOdometer(vehicleId, odometer);
    recalculateFuelConsumption(vehicleId);

    const log = db.prepare('SELECT * FROM fuel_logs WHERE id = ?').get(logId);
    res.json({ log: { ...log, full_tank: Boolean(log.full_tank) } });
  });

  app.delete('/api/vehicles/:id/fuel/:logId', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    const logId = Number(req.params.logId);
    if (!userCanAccessVehicle(req.user.id, vehicleId, true)) {
      return res.status(403).json({ error: 'Nincs jogosultságod.' });
    }
    db.prepare('DELETE FROM fuel_logs WHERE id = ? AND vehicle_id = ?').run(logId, vehicleId);
    recalculateFuelConsumption(vehicleId);
    res.json({ ok: true });
  });
}
