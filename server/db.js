import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'szerviznaplo.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
`);

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vehicles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      make TEXT NOT NULL,
      model TEXT NOT NULL,
      year INTEGER,
      license_plate TEXT NOT NULL DEFAULT '',
      vin TEXT NOT NULL DEFAULT '',
      engine_code TEXT NOT NULL DEFAULT '',
      fuel_type TEXT NOT NULL DEFAULT 'benzin',
      vehicle_type TEXT NOT NULL DEFAULT 'auto',
      current_odometer INTEGER NOT NULL DEFAULT 0,
      color TEXT NOT NULL DEFAULT '',
      purchase_date TEXT DEFAULT '',
      purchase_price INTEGER DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      photo_filename TEXT DEFAULT NULL,
      share_token TEXT NOT NULL UNIQUE,
      share_enabled INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vehicle_shares (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      permission TEXT NOT NULL DEFAULT 'editor',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(vehicle_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS service_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      date TEXT NOT NULL,
      odometer INTEGER NOT NULL DEFAULT 0,
      category TEXT NOT NULL DEFAULT 'karbantartas',
      title TEXT NOT NULL,
      shop_name TEXT NOT NULL DEFAULT '',
      cost_parts INTEGER NOT NULL DEFAULT 0,
      cost_labor INTEGER NOT NULL DEFAULT 0,
      total_cost INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      next_service_km INTEGER DEFAULT NULL,
      next_service_date TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS attachments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      record_type TEXT NOT NULL,
      record_id INTEGER NOT NULL,
      filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS fuel_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      date TEXT NOT NULL,
      odometer INTEGER NOT NULL,
      quantity REAL NOT NULL,
      unit TEXT NOT NULL DEFAULT 'L',
      price_per_unit REAL NOT NULL DEFAULT 0,
      total_cost INTEGER NOT NULL DEFAULT 0,
      full_tank INTEGER NOT NULL DEFAULT 1,
      fuel_grade TEXT NOT NULL DEFAULT '',
      station TEXT NOT NULL DEFAULT '',
      consumption REAL DEFAULT NULL,
      distance_delta INTEGER DEFAULT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'olajcsere',
      reminder_type TEXT NOT NULL DEFAULT 'both',
      due_date TEXT DEFAULT NULL,
      due_odometer INTEGER DEFAULT NULL,
      recurring_months INTEGER DEFAULT NULL,
      recurring_km INTEGER DEFAULT NULL,
      notify_days_before INTEGER NOT NULL DEFAULT 14,
      notify_km_before INTEGER NOT NULL DEFAULT 1000,
      status TEXT NOT NULL DEFAULT 'active',
      last_notified_at TEXT DEFAULT NULL,
      completed_at TEXT DEFAULT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT ''
    );

    DROP INDEX IF EXISTS idx_obd_vehicle;
    DROP TABLE IF EXISTS obd_logs;

    CREATE INDEX IF NOT EXISTS idx_service_vehicle_date ON service_records(vehicle_id, date DESC);
    CREATE INDEX IF NOT EXISTS idx_fuel_vehicle_date ON fuel_logs(vehicle_id, odometer DESC);
    CREATE INDEX IF NOT EXISTS idx_reminders_vehicle ON reminders(vehicle_id, status);
    CREATE INDEX IF NOT EXISTS idx_attachments_record ON attachments(record_type, record_id);

    CREATE TABLE IF NOT EXISTS telemetry_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
      recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
      odometer INTEGER DEFAULT NULL,
      outside_temp REAL DEFAULT NULL,
      battery_level REAL DEFAULT NULL,
      electric_range REAL DEFAULT NULL,
      est_full_range REAL DEFAULT NULL,
      fuel_level REAL DEFAULT NULL,
      source TEXT NOT NULL DEFAULT 'homeassistant'
    );
    CREATE INDEX IF NOT EXISTS idx_telemetry_vehicle_time ON telemetry_logs(vehicle_id, recorded_at DESC);

    CREATE TABLE IF NOT EXISTS vehicle_live_state (
      vehicle_id INTEGER PRIMARY KEY REFERENCES vehicles(id) ON DELETE CASCADE,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      recorded_at TEXT DEFAULT NULL,
      state_json TEXT NOT NULL DEFAULT '{}'
    );
  `);

  const defaultSettings = {
    app_url: process.env.APP_URL || 'https://szerviz.example.com',
    discord_webhook_url: '',
    telegram_bot_token: '',
    telegram_chat_id: '',
    smtp_host: '',
    smtp_port: '587',
    smtp_secure: 'starttls',
    smtp_user: '',
    smtp_pass: '',
    smtp_from: '',
    smtp_to: '',
    notifications_enabled: 'false',
    allow_registration: 'true'
  };

  try {
    db.exec('ALTER TABLE telemetry_logs ADD COLUMN monthly_mileage REAL DEFAULT NULL');
  } catch {
    // column already exists
  }

    const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)'
  );
  for (const [k, v] of Object.entries(defaultSettings)) {
    insertSetting.run(k, v);
  }
}

export function getDataPaths() {
  return { DATA_DIR, UPLOADS_DIR, DB_PATH };
}

export function getOrCreateTelemetryToken() {
  if (process.env.TELEMETRY_API_TOKEN && process.env.TELEMETRY_API_TOKEN.trim()) {
    return process.env.TELEMETRY_API_TOKEN.trim();
  }
  let token = getSetting('telemetry_api_token', '');
  if (!token) {
    token = crypto.randomBytes(24).toString('hex');
    setSetting('telemetry_api_token', token);
  }
  return token;
}

export function generateShareToken() {
  return crypto.randomBytes(12).toString('hex');
}

export function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

export function setSetting(key, value) {
  db.prepare(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, String(value ?? ''));
}

export function getAllSettings() {
  const rows = db.prepare('SELECT key, value FROM app_settings').all();
  const out = {};
  for (const r of rows) out[r.key] = r.value;
  return out;
}

export function userCanAccessVehicle(userId, vehicleId, requireWrite = false) {
  const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId);
  if (!vehicle) return null;
  if (vehicle.owner_id === userId) {
    return { vehicle, permission: 'owner' };
  }
  const share = db
    .prepare('SELECT permission FROM vehicle_shares WHERE vehicle_id = ? AND user_id = ?')
    .get(vehicleId, userId);
  if (!share) return null;
  if (requireWrite && share.permission !== 'editor') return null;
  return { vehicle, permission: share.permission };
}

export function syncVehicleOdometer(vehicleId, candidateOdometer) {
  const odo = Number(candidateOdometer);
  if (!Number.isFinite(odo) || odo <= 0) return;
  db.prepare(
    `UPDATE vehicles
     SET current_odometer = MAX(current_odometer, ?), updated_at = datetime('now')
     WHERE id = ?`
  ).run(Math.round(odo), vehicleId);
}

/**
 * Recalculates fuel consumption (l/100km or kWh/100km) across all fuel logs for a vehicle.
 * Supports partial fills between full tanks accurately.
 */
export function recalculateFuelConsumption(vehicleId) {
  const logs = db
    .prepare('SELECT * FROM fuel_logs WHERE vehicle_id = ? ORDER BY odometer ASC, date ASC, id ASC')
    .all(vehicleId);

  const updateStmt = db.prepare(
    'UPDATE fuel_logs SET consumption = ?, distance_delta = ? WHERE id = ?'
  );

  let lastFullOdo = null;
  let accumulatedQty = 0;

  for (const log of logs) {
    if (lastFullOdo === null) {
      updateStmt.run(null, null, log.id);
      if (log.full_tank) {
        lastFullOdo = log.odometer;
        accumulatedQty = 0;
      }
      continue;
    }

    const delta = log.odometer - lastFullOdo;
    if (log.full_tank) {
      const totalQty = accumulatedQty + Number(log.quantity);
      if (delta > 0 && totalQty > 0) {
        const consumption = Math.round(((totalQty / delta) * 100) * 100) / 100;
        updateStmt.run(consumption, delta, log.id);
      } else {
        updateStmt.run(null, delta > 0 ? delta : null, log.id);
      }
      lastFullOdo = log.odometer;
      accumulatedQty = 0;
    } else {
      accumulatedQty += Number(log.quantity);
      updateStmt.run(null, delta > 0 ? delta : null, log.id);
    }
  }
}

/**
 * Seeds realistic Hungarian demo vehicles, service history, fuel logs, and reminders
 * for a newly created user who requests sample data.
 */
export function seedDemoGarage(userId) {
  const today = new Date();
  const fmtDate = (offsetDays) => {
    const d = new Date(today);
    d.setDate(d.getDate() + offsetDays);
    return d.toISOString().slice(0, 10);
  };

  // Vehicle 1: Škoda Octavia Combi 2.0 TDI
  const v1 = db
    .prepare(
      `INSERT INTO vehicles (
        owner_id, name, make, model, year, license_plate, vin, engine_code,
        fuel_type, vehicle_type, current_odometer, color, purchase_date, purchase_price,
        notes, share_token, share_enabled
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      userId,
      'Családi Octavia',
      'Škoda',
      'Octavia Combi 2.0 TDI',
      2019,
      'AA-KL-482',
      'TMBJJ7NE9K0148291',
      'CRMB 110 kW (150 LE)',
      'dizel',
      'auto',
      168420,
      'Kvarcszürke metál',
      '2022-04-15',
      6450000,
      'DSG6 automata, 15 000 km-es olajcsere periódus, téli-nyári 17" kerékszett.',
      generateShareToken(),
      1
    );
  const v1Id = Number(v1.lastInsertRowid);

  // Service records for Octavia
  const insertSvc = db.prepare(
    `INSERT INTO service_records (
      vehicle_id, user_id, date, odometer, category, title, shop_name,
      cost_parts, cost_labor, total_cost, notes, next_service_km, next_service_date
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  insertSvc.run(
    v1Id, userId, fmtDate(-320), 152100, 'olajcsere',
    'Éves olajcsere és szűrőszett (5W-30 LL)',
    'Kovács Autószerviz Kft. (Budaörs)',
    48500, 18000, 66500,
    'Castrol Edge 5W-30 LL 5L + Mann olajszűrő, levegőszűrő, aktívszenes pollenszűrő.',
    167100, fmtDate(45)
  );
  insertSvc.run(
    v1Id, userId, fmtDate(-240), 156800, 'fek',
    'Első féktárcsa + fékbetét csere (ATE)',
    'Kovács Autószerviz Kft. (Budaörs)',
    84000, 26000, 110000,
    'ATE 312 mm tárcsák + ATE kerámia betétek, fékfolyadék forráspont ellenőrizve.',
    null, null
  );
  insertSvc.run(
    v1Id, userId, fmtDate(-165), 160400, 'gumi',
    'Nyári gumi csere + futóműállítás',
    'GumiPont Szerviz',
    12000, 22000, 34000,
    'Michelin Primacy 4+ szett átszerelve, centírozva, 3D futóműállítás elvégezve.',
    null, null
  );
  insertSvc.run(
    v1Id, userId, fmtDate(-90), 164150, 'vezerles',
    'DSG olajcsere + üzemanyagszűrő',
    'VAG Specialisták',
    62000, 35000, 97000,
    'Gyári VW G 052 182 A2 DSG olaj (6 liter) + gyári szűrő + alapbeállítás.',
    224150, null
  );
  insertSvc.run(
    v1Id, userId, fmtDate(-22), 167250, 'olajcsere',
    'Olajcsere, szűrők és téli átvizsgálás',
    'Kovács Autószerviz Kft. (Budaörs)',
    51200, 19500, 70700,
    'Liqui Moly Top Tec 4200 5W-30, fagyálló -35°C, akkumulátor terheléses teszt OK (88%).',
    182250, fmtDate(343)
  );

  // Fuel logs for Octavia
  const insertFuel = db.prepare(
    `INSERT INTO fuel_logs (
      vehicle_id, user_id, date, odometer, quantity, unit, price_per_unit,
      total_cost, full_tank, fuel_grade, station, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const fuelData = [
    [-140, 161900, 44.2, 619, 'MOL EVO Diesel', 'MOL M7 Budaörs', 'Autópályás út Balatonra'],
    [-112, 162720, 45.8, 615, 'OMV MaxxMotion Diesel', 'OMV M1', 'Vegyes használat'],
    [-85, 163560, 46.1, 608, 'MOL EVO Diesel', 'MOL Győr', ''],
    [-58, 164410, 47.4, 622, 'Shell V-Power Diesel', 'Shell M0', ''],
    [-34, 165230, 46.9, 629, 'OMV MaxxMotion Diesel', 'OMV Budaörs', 'Hűvösebb reggelek'],
    [-14, 166040, 45.5, 624, 'MOL EVO Diesel', 'MOL Nagytétény', ''],
    [-3, 166860, 47.2, 618, 'OMV Diesel', 'OMV M7', 'Teletank']
  ];
  for (const [dOff, odo, qty, ppu, grade, station, notes] of fuelData) {
    insertFuel.run(
      v1Id, userId, fmtDate(dOff), odo, qty, 'L', ppu,
      Math.round(qty * ppu), 1, grade, station, notes
    );
  }
  recalculateFuelConsumption(v1Id);

  // Reminders for Octavia
  const insertRem = db.prepare(
    `INSERT INTO reminders (
      vehicle_id, title, category, reminder_type, due_date, due_odometer,
      recurring_months, recurring_km, notify_days_before, notify_km_before, status, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  insertRem.run(
    v1Id, 'Műszaki vizsga megújítása', 'muszaki', 'date',
    fmtDate(11), null, 24, null, 30, 0, 'active',
    'Környezetvédelmi méréssel együtt, forgalmi + kötelező igazolás kell.'
  );
  insertRem.run(
    v1Id, 'Éves országos autópálya e-matrica', 'matrica', 'date',
    fmtDate(38), null, 12, null, 14, 0, 'active',
    'D1 kategória, Nemzeti Útdíjfizetési Szolgáltató.'
  );
  insertRem.run(
    v1Id, 'Kötelező biztosítás (KGFB) fordulónap', 'biztositas', 'date',
    fmtDate(72), null, 12, null, 45, 0, 'active',
    'Fordulónap előtt legalább 30 nappal kalkuláció!'
  );
  insertRem.run(
    v1Id, 'Következő motorolaj + szűrő csere', 'olajcsere', 'both',
    fmtDate(343), 182250, 12, 15000, 21, 1000, 'active',
    '5W-30 VW 507.00 szabványú olaj (4,7 L).'
  );

  // Vehicle 2: Honda CB650R (Motor)
  const v2 = db
    .prepare(
      `INSERT INTO vehicles (
        owner_id, name, make, model, year, license_plate, vin, engine_code,
        fuel_type, vehicle_type, current_odometer, color, purchase_date, purchase_price,
        notes, share_token, share_enabled
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      userId,
      'Honda CB650R',
      'Honda',
      'CB650R Neo Sports Café',
      2021,
      'UHM-214',
      'MLHRH02A1M5201944',
      'RH02E 649 cm³ (95 LE)',
      'benzin',
      'motor',
      18450,
      'Matt fekete',
      '2023-05-10',
      3190000,
      'Szezon eleji olajcsere 6 000 km-enként, láncápolás 500 km-enként.',
      generateShareToken(),
      0
    );
  const v2Id = Number(v2.lastInsertRowid);

  insertSvc.run(
    v2Id, userId, fmtDate(-180), 15200, 'olajcsere',
    'Szezonnyitó szerviz (Motul 7100 10W-30 + fékfolyadék)',
    'MotorDepo Budapest',
    24500, 16000, 40500,
    'Motul 7100 4T 10W-30, Hiflofiltro olajszűrő, láncfeszítés és kenés.',
    21200, fmtDate(185)
  );
  insertFuel.run(v2Id, userId, fmtDate(-45), 17820, 12.4, 'L', 632, 7837, 1, '100-as benzin', 'OMV MaxxMotion 100', 'Mátra túra');
  insertFuel.run(v2Id, userId, fmtDate(-12), 18110, 13.1, 'L', 628, 8227, 1, '100-as benzin', 'Shell V-Power Racing', 'Dobogókő kör');
  recalculateFuelConsumption(v2Id);

  insertRem.run(
    v2Id, 'Láncszett és fékbetét ellenőrzés', 'karbantartas', 'odometer',
    null, 20000, null, 5000, 0, 500, 'active',
    'DID X-Ring lánc nyúlás ellenőrzése.'
  );
  insertRem.run(
    v2Id, 'Motor műszaki vizsga', 'muszaki', 'date',
    fmtDate(140), null, 24, null, 30, 0, 'active',
    ''
  );

  return [v1Id, v2Id];
}
