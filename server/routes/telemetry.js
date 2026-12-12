import crypto from 'node:crypto';
import {
  db,
  userCanAccessVehicle,
  syncVehicleOdometer,
  recalculateFuelConsumption,
  getOrCreateTelemetryToken
} from '../db.js';
import { requireAuth } from '../auth.js';
import { getCurrentFuelPrices, pickDefaultPrice } from '../fuel_prices.js';
import { evaluateReminder } from '../notifications.js';

function numOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'string' && ['unknown', 'unavailable', 'none', 'null'].includes(v.trim().toLowerCase())) {
    return null;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function strOrNull(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (!s || ['unknown', 'unavailable', 'none', 'null'].includes(s.toLowerCase())) return null;
  return s;
}

function boolOrNull(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'boolean') return v;
  const s = String(v).trim().toLowerCase();
  if (['on', 'true', '1', 'yes', 'open', 'locked'].includes(s)) return true;
  if (['off', 'false', '0', 'no', 'closed', 'unlocked'].includes(s)) return false;
  return null;
}

function timingSafeMatch(a, b) {
  if (!a || !b) return false;
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function extractBearerToken(req) {
  const auth = String(req.headers['authorization'] || '').trim();
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return String(req.headers['x-api-key'] || '').trim();
}

function buildTempBuckets(rows) {
  const defs = [
    { key: 'freezing', label: '< 0 °C', min: -999, max: 0 },
    { key: 'cold', label: '0 – 10 °C', min: 0, max: 10 },
    { key: 'mild', label: '10 – 20 °C', min: 10, max: 20 },
    { key: 'warm', label: '20 °C+', min: 20, max: 999 }
  ];
  return defs.map((d) => {
    const items = rows.filter(
      (r) =>
        r.outside_temp !== null &&
        r.electric_range !== null &&
        r.electric_range > 0 &&
        r.outside_temp >= d.min &&
        r.outside_temp < d.max
    );
    const fullItems = items.filter((r) => r.est_full_range !== null && r.est_full_range > 0);
    return {
      key: d.key,
      label: d.label,
      count: items.length,
      avgRange:
        items.length > 0
          ? Math.round((items.reduce((s, r) => s + Number(r.electric_range), 0) / items.length) * 10) / 10
          : null,
      avgEstFullRange:
        fullItems.length > 0
          ? Math.round((fullItems.reduce((s, r) => s + Number(r.est_full_range), 0) / fullItems.length) * 10) / 10
          : null,
      avgTemp:
        items.length > 0
          ? Math.round((items.reduce((s, r) => s + Number(r.outside_temp), 0) / items.length) * 10) / 10
          : null
    };
  });
}

function buildDailyMileage(rows) {
  // Collapse telemetry logs to max odometer per calendar day (ascending)
  const byDay = new Map();
  for (const r of [...rows].reverse()) {
    if (!r.odometer || r.odometer <= 0) continue;
    const day = String(r.recorded_at || '').slice(0, 10);
    if (!day) continue;
    const cur = byDay.get(day);
    if (!cur || r.odometer > cur.odometer) {
      byDay.set(day, { date: day, odometer: Number(r.odometer) });
    }
  }
  const pts = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
  return pts.map((p, idx) => ({
    ...p,
    daily_km: idx > 0 ? Math.max(0, p.odometer - pts[idx - 1].odometer) : 0
  })).slice(-60);
}

function upsertSyncedReminder(vehicleId, tag, { title, category, dueDate, dueOdometer, notes }) {
  if (!dueDate && !dueOdometer) return null;
  const marker = `[HA-SYNC:${tag}]`;
  const existing = db
    .prepare("SELECT * FROM reminders WHERE vehicle_id = ? AND status = 'active' AND notes LIKE ? ORDER BY id DESC LIMIT 1")
    .get(vehicleId, `%${marker}%`);

  const remType = dueDate && dueOdometer ? 'both' : dueDate ? 'date' : 'odometer';
  const fullNotes = `${notes} ${marker}`.trim();

  if (existing) {
    db.prepare(
      `UPDATE reminders
       SET due_date = ?, due_odometer = ?, reminder_type = ?, notes = ?
       WHERE id = ?`
    ).run(dueDate || null, dueOdometer || null, remType, fullNotes, existing.id);
    return existing.id;
  }

  const info = db
    .prepare(
      `INSERT INTO reminders (
        vehicle_id, title, category, reminder_type, due_date, due_odometer,
        notify_days_before, notify_km_before, status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, 30, 1500, 'active', ?)`
    )
    .run(vehicleId, title, category, remType, dueDate || null, dueOdometer || null, fullNotes);
  return Number(info.lastInsertRowid);
}

export function registerTelemetryRoutes(app) {
  // Current Hungarian fuel prices from holtankoljak.hu (6h cache)
  app.get('/api/fuel-prices', requireAuth, async (req, res) => {
    const forceRefresh = req.query?.refresh === '1' || req.query?.refresh === 'true';
    const data = await getCurrentFuelPrices({ forceRefresh });
    res.json(data);
  });

  // Telemetry history, live car state, & EV analytics for a vehicle
  app.get('/api/vehicles/:id/telemetry', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    const access = userCanAccessVehicle(req.user.id, vehicleId);
    if (!access) {
      return res.status(404).json({ error: 'A jármű nem található.' });
    }

    const logs = db
      .prepare(
        `SELECT id, recorded_at, odometer, monthly_mileage, outside_temp, battery_level,
                electric_range, est_full_range, fuel_level, source
         FROM telemetry_logs
         WHERE vehicle_id = ?
         ORDER BY recorded_at DESC, id DESC
         LIMIT 500`
      )
      .all(vehicleId);

    const liveRow = db
      .prepare('SELECT updated_at, recorded_at, state_json FROM vehicle_live_state WHERE vehicle_id = ?')
      .get(vehicleId);

    let liveState = null;
    if (liveRow) {
      try {
        liveState = {
          updated_at: liveRow.updated_at,
          recorded_at: liveRow.recorded_at,
          ...JSON.parse(liveRow.state_json || '{}')
        };
      } catch {
        liveState = null;
      }
    }

    const scatterPoints = [...logs]
      .reverse()
      .filter((r) => r.outside_temp !== null && r.electric_range !== null && r.electric_range > 0)
      .slice(-120);

    const fuelBatterySeries = [...logs]
      .reverse()
      .filter((r) => r.battery_level !== null || r.fuel_level !== null)
      .slice(-80)
      .map((r) => ({
        recorded_at: r.recorded_at,
        battery_level: r.battery_level,
        fuel_level: r.fuel_level,
        electric_range: r.electric_range,
        outside_temp: r.outside_temp
      }));

    const mileageSeries = buildDailyMileage(logs);
    const tempBuckets = buildTempBuckets(logs);

    res.json({
      latest: logs[0] || null,
      liveState,
      count: logs.length,
      tempBuckets,
      scatterPoints,
      fuelBatterySeries,
      mileageSeries,
      logs: logs.slice(0, 60)
    });
  });

  // Two-way sync endpoint: SzervizNapló -> Home Assistant summary (fuel prices, costs, reminders, telemetry stats)
  app.get('/api/integrations/ha/summary', async (req, res) => {
    const expectedToken = getOrCreateTelemetryToken();
    const providedToken = extractBearerToken(req);
    if (!timingSafeMatch(providedToken, expectedToken)) {
      return res.status(401).json({ error: 'Érvénytelen API token.' });
    }

    let vehicle = null;
    if (req.query?.vehicle_id) {
      vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(Number(req.query.vehicle_id));
    } else if (req.query?.vin) {
      vehicle = db
        .prepare('SELECT * FROM vehicles WHERE UPPER(TRIM(vin)) = UPPER(TRIM(?))')
        .get(String(req.query.vin));
    } else {
      vehicle = db.prepare('SELECT * FROM vehicles ORDER BY id ASC LIMIT 1').get();
    }

    const priceData = await getCurrentFuelPrices();
    const p = priceData?.prices || {};

    const fuelPrices = {
      source: priceData?.source || 'holtankoljak.hu',
      fetched_at: priceData?.fetchedAt || null,
      benzin95_avg: p.benzin95?.avg ?? null,
      benzin95_min: p.benzin95?.min ?? null,
      benzin95_max: p.benzin95?.max ?? null,
      benzin100_avg: p.benzin100?.avg ?? null,
      gazolaj_avg: p.gazolaj?.avg ?? null
    };

    if (!vehicle) {
      return res.json({ ok: true, vehicle: null, fuel_prices: fuelPrices });
    }

    const services = db.prepare('SELECT odometer, total_cost FROM service_records WHERE vehicle_id = ?').all(vehicle.id);
    const fuelLogs = db.prepare('SELECT odometer, total_cost, consumption, unit FROM fuel_logs WHERE vehicle_id = ?').all(vehicle.id);
    const reminders = db
      .prepare("SELECT * FROM reminders WHERE vehicle_id = ? AND status = 'active'")
      .all(vehicle.id)
      .map((r) => ({ ...r, ...evaluateReminder(r, vehicle.current_odometer) }));

    const urgencyRank = { overdue: 0, upcoming: 1, ok: 2 };
    reminders.sort((a, b) => {
      const ur = (urgencyRank[a.urgency] ?? 9) - (urgencyRank[b.urgency] ?? 9);
      if (ur !== 0) return ur;
      return (a.days_left ?? 99999) - (b.days_left ?? 99999);
    });

    const totalServiceCost = services.reduce((s, r) => s + Number(r.total_cost || 0), 0);
    const totalFuelCost = fuelLogs.reduce((s, r) => s + Number(r.total_cost || 0), 0);
    const totalSpent = totalServiceCost + totalFuelCost;

    const validCons = fuelLogs.filter((f) => f.unit === 'L' && f.consumption !== null && Number(f.consumption) > 0);
    const avgConsumption = validCons.length > 0
      ? Math.round((validCons.reduce((a, b) => a + Number(b.consumption), 0) / validCons.length) * 100) / 100
      : null;

    const allOdos = [
      ...services.map((s) => Number(s.odometer || 0)),
      ...fuelLogs.map((f) => Number(f.odometer || 0)),
      Number(vehicle.current_odometer || 0)
    ].filter((x) => x > 0);
    const trackedKm = allOdos.length > 1 ? Math.max(...allOdos) - Math.min(...allOdos) : 0;
    const totalCostPerKm = trackedKm > 0 ? Math.round((totalSpent / trackedKm) * 10) / 10 : null;

    const liveRow = db.prepare('SELECT updated_at FROM vehicle_live_state WHERE vehicle_id = ?').get(vehicle.id);
    const teleLogs = db
      .prepare('SELECT outside_temp, electric_range, est_full_range FROM telemetry_logs WHERE vehicle_id = ? ORDER BY id DESC LIMIT 500')
      .all(vehicle.id);
    const buckets = buildTempBuckets(teleLogs);
    const nextRem = reminders[0] || null;

    res.json({
      ok: true,
      vehicle: {
        id: vehicle.id,
        name: vehicle.name,
        vin: vehicle.vin,
        current_odometer: vehicle.current_odometer,
        last_sync_at: liveRow?.updated_at || null
      },
      fuel_prices: fuelPrices,
      costs: {
        total_spent: totalSpent,
        total_service_cost: totalServiceCost,
        total_fuel_cost: totalFuelCost,
        total_cost_per_km: totalCostPerKm,
        avg_consumption: avgConsumption,
        service_count: services.length,
        fuel_logs_count: fuelLogs.length
      },
      reminders: {
        active_count: reminders.length,
        urgent_count: reminders.filter((r) => r.urgency === 'upcoming' || r.urgency === 'overdue').length,
        overdue_count: reminders.filter((r) => r.urgency === 'overdue').length,
        next_title: nextRem?.title || null,
        next_due_date: nextRem?.due_date || null,
        next_due_odometer: nextRem?.due_odometer || null,
        next_days_left: nextRem?.days_left ?? null,
        next_km_left: nextRem?.km_left ?? null
      },
      telemetry: {
        count: teleLogs.length,
        avg_range_freezing: buckets.find((b) => b.key === 'freezing')?.avgRange ?? null,
        avg_range_cold: buckets.find((b) => b.key === 'cold')?.avgRange ?? null,
        avg_range_mild: buckets.find((b) => b.key === 'mild')?.avgRange ?? null,
        avg_range_warm: buckets.find((b) => b.key === 'warm')?.avgRange ?? null
      }
    });
  });

  // Home Assistant -> SzervizNapló full telemetry & state sync
  app.post('/api/integrations/ha/telemetry', async (req, res) => {
    const expectedToken = getOrCreateTelemetryToken();
    const providedToken = extractBearerToken(req);
    if (!timingSafeMatch(providedToken, expectedToken)) {
      return res.status(401).json({ error: 'Érvénytelen API token.' });
    }

    const b = req.body || {};
    let vehicle = null;
    if (b.vehicle_id) {
      vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(Number(b.vehicle_id));
    } else if (b.vin) {
      vehicle = db
        .prepare('SELECT * FROM vehicles WHERE UPPER(TRIM(vin)) = UPPER(TRIM(?))')
        .get(String(b.vin));
    }
    if (!vehicle) {
      return res.status(404).json({ error: 'A jármű nem található (VIN vagy vehicle_id alapján).' });
    }

    const odometer = numOrNull(b.odometer);
    const monthlyMileage = numOrNull(b.monthly_mileage);
    const outsideTemp = numOrNull(b.outside_temp);
    const batteryLevel = numOrNull(b.battery_level);
    const electricRange = numOrNull(b.electric_range);
    const fuelLevel = numOrNull(b.fuel_level);
    const recordedAt = b.recorded_at && !Number.isNaN(Date.parse(b.recorded_at))
      ? new Date(b.recorded_at).toISOString()
      : new Date().toISOString();

    if (odometer !== null && odometer > 0) {
      syncVehicleOdometer(vehicle.id, Math.round(odometer));
    }

    // Store complete live monitoring snapshot
    const livePayload = {
      odometer: odometer !== null ? Math.round(odometer) : vehicle.current_odometer,
      monthly_mileage: monthlyMileage,
      outside_temp: outsideTemp,
      battery_level: batteryLevel,
      electric_range: electricRange,
      fuel_level: fuelLevel,
      connection_status: strOrNull(b.connection_status),
      portal_feed_health: strOrNull(b.portal_feed_health),
      data_stale: boolOrNull(b.data_stale),
      doors_locked: strOrNull(b.doors_locked),
      trunk_locked: strOrNull(b.trunk_locked),
      doors_open: boolOrNull(b.doors_open),
      windows_open: boolOrNull(b.windows_open),
      trunk_open: boolOrNull(b.trunk_open),
      hood_open: boolOrNull(b.hood_open),
      sunroof_open: boolOrNull(b.sunroof_open),
      parking_brake: boolOrNull(b.parking_brake),
      parking_lights: strOrNull(b.parking_lights),
      charging: strOrNull(b.charging),
      climate_control: strOrNull(b.climate_control),
      doors: {
        fl: boolOrNull(b.doors?.fl),
        fr: boolOrNull(b.doors?.fr),
        rl: boolOrNull(b.doors?.rl),
        rr: boolOrNull(b.doors?.rr)
      },
      windows: {
        fl: boolOrNull(b.windows?.fl),
        fr: boolOrNull(b.windows?.fr),
        rl: boolOrNull(b.windows?.rl),
        rr: boolOrNull(b.windows?.rr),
        fl_pos: numOrNull(b.windows?.fl_pos),
        fr_pos: numOrNull(b.windows?.fr_pos),
        rl_pos: numOrNull(b.windows?.rl_pos),
        rr_pos: numOrNull(b.windows?.rr_pos)
      },
      ecu_service: {
        oil_km: numOrNull(b.ecu_service?.oil_km),
        oil_days: numOrNull(b.ecu_service?.oil_days),
        oil_date: strOrNull(b.ecu_service?.oil_date),
        oil_warning: boolOrNull(b.ecu_service?.oil_warning),
        service_km: numOrNull(b.ecu_service?.service_km),
        service_days: numOrNull(b.ecu_service?.service_days),
        service_date: strOrNull(b.ecu_service?.service_date),
        inspection_warning: boolOrNull(b.ecu_service?.inspection_warning),
        error_count: numOrNull(b.ecu_service?.error_count)
      },
      energy: {
        home_kwh_price: numOrNull(b.energy?.home_kwh_price),
        solar_power_w: numOrNull(b.energy?.solar_power_w),
        grid_power_w: numOrNull(b.energy?.grid_power_w)
      }
    };

    db.prepare(
      `INSERT INTO vehicle_live_state (vehicle_id, updated_at, recorded_at, state_json)
       VALUES (?, datetime('now'), ?, ?)
       ON CONFLICT(vehicle_id) DO UPDATE SET
         updated_at = datetime('now'),
         recorded_at = excluded.recorded_at,
         state_json = excluded.state_json`
    ).run(vehicle.id, recordedAt, JSON.stringify(livePayload));

    // Sync VW ECU Oil Change & Inspection reminders into reminders table
    const syncedReminders = {};
    const effectiveOdo = Math.round(odometer || vehicle.current_odometer || 0);
    if (b.sync_reminders !== false && livePayload.ecu_service) {
      const es = livePayload.ecu_service;
      if (es.oil_date || (es.oil_km !== null && effectiveOdo > 0)) {
        syncedReminders.oil = upsertSyncedReminder(vehicle.id, 'oil', {
          title: 'Olajcsere (VW autó adat)',
          category: 'olajcsere',
          dueDate: es.oil_date ? es.oil_date.slice(0, 10) : null,
          dueOdometer: es.oil_km !== null && effectiveOdo > 0 ? Math.round(effectiveOdo + es.oil_km) : null,
          notes: 'Automatikusan szinkronizálva a Home Assistant VW Group Connect adataiból.'
        });
      }
      if (es.service_date || (es.service_km !== null && effectiveOdo > 0)) {
        syncedReminders.inspection = upsertSyncedReminder(vehicle.id, 'inspection', {
          title: 'Inspekció / szerviz (VW autó adat)',
          category: 'karbantartas',
          dueDate: es.service_date ? es.service_date.slice(0, 10) : null,
          dueOdometer: es.service_km !== null && effectiveOdo > 0 ? Math.round(effectiveOdo + es.service_km) : null,
          notes: 'Automatikusan szinkronizálva a Home Assistant VW Group Connect adataiból.'
        });
      }
    }

    // Normalized 100%-battery electric range estimate (only when SoC >= 70%)
    let estFullRange = null;
    if (batteryLevel !== null && batteryLevel >= 70 && electricRange !== null && electricRange > 0) {
      estFullRange = Math.round((electricRange / (batteryLevel / 100)) * 10) / 10;
    }

    // Deduplicate telemetry history rows
    const prev = db
      .prepare('SELECT * FROM telemetry_logs WHERE vehicle_id = ? ORDER BY recorded_at DESC, id DESC LIMIT 1')
      .get(vehicle.id);

    const isSame =
      prev &&
      prev.odometer === (odometer !== null ? Math.round(odometer) : null) &&
      prev.outside_temp === outsideTemp &&
      prev.battery_level === batteryLevel &&
      prev.electric_range === electricRange &&
      prev.fuel_level === fuelLevel;

    const prevAgeMs = prev ? Date.now() - Date.parse(prev.recorded_at) : Infinity;
    let insertedLogId = null;
    if (!isSame || prevAgeMs > 6 * 60 * 60 * 1000) {
      const info = db
        .prepare(
          `INSERT INTO telemetry_logs (
            vehicle_id, recorded_at, odometer, monthly_mileage, outside_temp,
            battery_level, electric_range, est_full_range, fuel_level, source
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          vehicle.id,
          recordedAt,
          odometer !== null ? Math.round(odometer) : null,
          monthlyMileage,
          outsideTemp,
          batteryLevel,
          electricRange,
          estFullRange,
          fuelLevel,
          String(b.source || 'homeassistant').slice(0, 40)
        );
      insertedLogId = Number(info.lastInsertRowid);
    }

    // Auto-detect petrol refuel when fuel_level jumps by >= 10%
    let autoFuelLog = null;
    const prevFuelRow = db
      .prepare(
        `SELECT fuel_level, odometer FROM telemetry_logs
         WHERE vehicle_id = ? AND fuel_level IS NOT NULL AND (? IS NULL OR id != ?)
         ORDER BY recorded_at DESC, id DESC LIMIT 1`
      )
      .get(vehicle.id, insertedLogId, insertedLogId);

    const tankCapacity = Math.max(20, Math.min(120, Number(b.tank_capacity_l) || 50));
    if (
      b.auto_fuel_log !== false &&
      vehicle.fuel_type !== 'elektromos' &&
      fuelLevel !== null &&
      prevFuelRow &&
      fuelLevel - Number(prevFuelRow.fuel_level) >= 10 &&
      effectiveOdo > 0
    ) {
      const deltaPct = fuelLevel - Number(prevFuelRow.fuel_level);
      const estLiters = Math.round(((deltaPct / 100) * tankCapacity) * 10) / 10;
      const recentFuel = db
        .prepare("SELECT id, odometer FROM fuel_logs WHERE vehicle_id = ? AND unit = 'L' AND created_at >= datetime('now', '-12 hours') ORDER BY id DESC LIMIT 1")
        .get(vehicle.id);
      const isDupFuel = recentFuel && Math.abs(Number(recentFuel.odometer) - effectiveOdo) < 25;

      if (!isDupFuel && estLiters >= 3) {
        const priceData = await getCurrentFuelPrices();
        const { price: unitPrice, grade } = pickDefaultPrice(vehicle.fuel_type, priceData);
        const ppu = unitPrice || 0;
        const totalCost = ppu > 0 ? Math.round(estLiters * ppu) : 0;
        const fullTank = fuelLevel >= 95 ? 1 : 0;
        const note = `Automatikusan észlelt tankolás (${Math.round(prevFuelRow.fuel_level)}% → ${Math.round(fuelLevel)}%, ${tankCapacity} L tank, holtankoljak.hu átlagár) – pontosítható`;

        const fInfo = db
          .prepare(
            `INSERT INTO fuel_logs (
              vehicle_id, user_id, date, odometer, quantity, unit, price_per_unit,
              total_cost, full_tank, fuel_grade, station, notes
            ) VALUES (?, ?, ?, ?, ?, 'L', ?, ?, ?, ?, ?, ?)`
          )
          .run(
            vehicle.id,
            vehicle.owner_id,
            recordedAt.slice(0, 10),
            effectiveOdo,
            estLiters,
            ppu,
            totalCost,
            fullTank,
            grade || '95-ös benzin',
            'Automatikus (HA)',
            note
          );
        recalculateFuelConsumption(vehicle.id);
        autoFuelLog = db.prepare('SELECT * FROM fuel_logs WHERE id = ?').get(Number(fInfo.lastInsertRowid));
      }
    }

    // Auto-detect EV charging session when battery_level jumps by >= 20% on hybrid/EV
    let autoChargeLog = null;
    const prevBatRow = db
      .prepare(
        `SELECT battery_level, odometer FROM telemetry_logs
         WHERE vehicle_id = ? AND battery_level IS NOT NULL AND (? IS NULL OR id != ?)
         ORDER BY recorded_at DESC, id DESC LIMIT 1`
      )
      .get(vehicle.id, insertedLogId, insertedLogId);

    const usableKwh = Math.max(4, Math.min(150, Number(b.battery_capacity_kwh) || (vehicle.fuel_type === 'hibrid' ? 8.8 : 60)));
    if (
      b.auto_charge_log !== false &&
      (vehicle.fuel_type === 'hibrid' || vehicle.fuel_type === 'elektromos') &&
      batteryLevel !== null &&
      prevBatRow &&
      batteryLevel - Number(prevBatRow.battery_level) >= 20 &&
      effectiveOdo > 0
    ) {
      const deltaBat = batteryLevel - Number(prevBatRow.battery_level);
      const estKwh = Math.round(((deltaBat / 100) * usableKwh) * 100) / 100;
      const recentChg = db
        .prepare("SELECT id FROM fuel_logs WHERE vehicle_id = ? AND unit = 'kWh' AND created_at >= datetime('now', '-4 hours') ORDER BY id DESC LIMIT 1")
        .get(vehicle.id);

      if (!recentChg && estKwh >= 1.5) {
        const gridW = livePayload.energy.grid_power_w;
        const solarW = livePayload.energy.solar_power_w;
        const isSolar = (gridW !== null && gridW <= -300) || (solarW !== null && solarW >= 1200 && gridW !== null && gridW <= 200);
        const kwhPrice = isSolar ? 0 : (livePayload.energy.home_kwh_price ?? 36);
        const totalCost = Math.round(estKwh * kwhPrice);
        const note = `Automatikusan észlelt töltés (${Math.round(prevBatRow.battery_level)}% → ${Math.round(batteryLevel)}%, ${usableKwh} kWh akku${isSolar ? ', napelemes többlet' : `, ${kwhPrice} Ft/kWh`}) – pontosítható`;

        const cInfo = db
          .prepare(
            `INSERT INTO fuel_logs (
              vehicle_id, user_id, date, odometer, quantity, unit, price_per_unit,
              total_cost, full_tank, fuel_grade, station, notes
            ) VALUES (?, ?, ?, ?, ?, 'kWh', ?, ?, ?, ?, ?, ?)`
          )
          .run(
            vehicle.id,
            vehicle.owner_id,
            recordedAt.slice(0, 10),
            effectiveOdo,
            estKwh,
            kwhPrice,
            totalCost,
            batteryLevel >= 95 ? 1 : 0,
            isSolar ? 'Napelemes AC töltés' : 'Otthoni AC töltés',
            isSolar ? 'Otthon – Napelem (HA)' : 'Otthon (HA)',
            note
          );
        recalculateFuelConsumption(vehicle.id);
        autoChargeLog = db.prepare('SELECT * FROM fuel_logs WHERE id = ?').get(Number(cInfo.lastInsertRowid));
      }
    }

    const updatedVehicle = db.prepare('SELECT id, name, current_odometer FROM vehicles WHERE id = ?').get(vehicle.id);

    res.json({
      ok: true,
      vehicle: updatedVehicle,
      deduplicated: insertedLogId === null,
      telemetryId: insertedLogId,
      estFullRange,
      syncedReminders,
      autoFuelLog,
      autoChargeLog
    });
  });
}
