import { db, userCanAccessVehicle, getAllSettings, setSetting } from '../db.js';
import { requireAuth } from '../auth.js';
import { evaluateReminder, sendWebhookMessage } from '../notifications.js';

export function registerStatsAndSettingsRoutes(app) {
  // Vehicle analytics & dashboard stats
  app.get('/api/vehicles/:id/stats', requireAuth, (req, res) => {
    const vehicleId = Number(req.params.id);
    const access = userCanAccessVehicle(req.user.id, vehicleId);
    if (!access) return res.status(404).json({ error: 'A jármű nem található.' });

    const services = db
      .prepare('SELECT * FROM service_records WHERE vehicle_id = ? ORDER BY date DESC, odometer DESC')
      .all(vehicleId);
    const fuelLogs = db
      .prepare('SELECT * FROM fuel_logs WHERE vehicle_id = ? ORDER BY date ASC, odometer ASC')
      .all(vehicleId);
    const reminders = db
      .prepare("SELECT * FROM reminders WHERE vehicle_id = ? AND status = 'active'")
      .all(vehicleId)
      .map((r) => ({ ...r, ...evaluateReminder(r, access.vehicle.current_odometer) }));

    const totalServiceCost = services.reduce((s, r) => s + Number(r.total_cost || 0), 0);
    const totalFuelCost = fuelLogs.reduce((s, r) => s + Number(r.total_cost || 0), 0);
    const totalSpent = totalServiceCost + totalFuelCost;

    // Monthly spend for last 12 months
    const months = [];
    const now = new Date();
    for (let i = 11; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const key = d.toISOString().slice(0, 7);
      months.push({ month: key, service: 0, fuel: 0, total: 0 });
    }
    const monthMap = new Map(months.map((m) => [m.month, m]));
    for (const s of services) {
      const k = String(s.date || '').slice(0, 7);
      if (monthMap.has(k)) {
        monthMap.get(k).service += Number(s.total_cost || 0);
        monthMap.get(k).total += Number(s.total_cost || 0);
      }
    }
    for (const f of fuelLogs) {
      const k = String(f.date || '').slice(0, 7);
      if (monthMap.has(k)) {
        monthMap.get(k).fuel += Number(f.total_cost || 0);
        monthMap.get(k).total += Number(f.total_cost || 0);
      }
    }

    // Category breakdown (service + fuel)
    const catTotals = {};
    for (const s of services) {
      const cat = s.category || 'egyeb';
      catTotals[cat] = (catTotals[cat] || 0) + Number(s.total_cost || 0);
    }
    if (totalFuelCost > 0) {
      catTotals.uzemanyag = totalFuelCost;
    }

    // Consumption series
    const consumptionSeries = fuelLogs
      .filter((f) => f.consumption !== null && Number(f.consumption) > 0)
      .slice(-16)
      .map((f) => ({
        date: f.date,
        odometer: f.odometer,
        consumption: Number(f.consumption),
        unit: f.unit === 'kWh' ? 'kWh/100 km' : 'l/100 km'
      }));

    const avgConsumption = consumptionSeries.length > 0
      ? Math.round((consumptionSeries.reduce((a, b) => a + b.consumption, 0) / consumptionSeries.length) * 100) / 100
      : null;

    // Mileage span for overall Ft/km
    const allOdos = [
      ...services.map((s) => Number(s.odometer || 0)),
      ...fuelLogs.map((f) => Number(f.odometer || 0)),
      Number(access.vehicle.current_odometer || 0)
    ].filter((x) => x > 0);

    const minOdo = allOdos.length > 1 ? Math.min(...allOdos) : null;
    const maxOdo = allOdos.length > 1 ? Math.max(...allOdos) : null;
    const trackedKm = minOdo !== null && maxOdo > minOdo ? maxOdo - minOdo : 0;
    const totalCostPerKm = trackedKm > 0 ? Math.round((totalSpent / trackedKm) * 10) / 10 : null;

    // Sort reminders by urgency
    const urgencyRank = { overdue: 0, upcoming: 1, ok: 2 };
    reminders.sort((a, b) => (urgencyRank[a.urgency] ?? 9) - (urgencyRank[b.urgency] ?? 9));

    res.json({
      vehicle: access.vehicle,
      kpis: {
        totalSpent,
        totalServiceCost,
        totalFuelCost,
        serviceCount: services.length,
        fuelCount: fuelLogs.length,
        avgConsumption,
        fuelUnit: access.vehicle.fuel_type === 'elektromos' ? 'kWh/100 km' : 'l/100 km',
        trackedKm,
        totalCostPerKm
      },
      monthlyCosts: months,
      categoryBreakdown: Object.entries(catTotals)
        .map(([category, amount]) => ({ category, amount }))
        .sort((a, b) => b.amount - a.amount),
      consumptionSeries,
      urgentReminders: reminders.slice(0, 6),
      recentServices: services.slice(0, 5)
    });
  });

  // Public read-only sales service sheet (/megosztas/:token)
  app.get('/api/public/share/:token', (req, res) => {
    const token = String(req.params.token || '').trim();
    const vehicle = db
      .prepare('SELECT * FROM vehicles WHERE share_token = ? AND share_enabled = 1')
      .get(token);

    if (!vehicle) {
      return res.status(404).json({ error: 'Ez a megosztott szervizlap nem létezik vagy vissza lett vonva.' });
    }

    const services = db
      .prepare(
        `SELECT id, date, odometer, category, title, shop_name, cost_parts, cost_labor, total_cost, notes
         FROM service_records
         WHERE vehicle_id = ?
         ORDER BY date DESC, odometer DESC`
      )
      .all(vehicle.id);

    const attRows = db
      .prepare(
        `SELECT a.id, a.record_id, a.original_name, a.mime_type, a.size
         FROM attachments a
         JOIN service_records s ON s.id = a.record_id
         WHERE a.record_type = 'service' AND s.vehicle_id = ?`
      )
      .all(vehicle.id);

    const attMap = new Map();
    for (const a of attRows) {
      if (!attMap.has(a.record_id)) attMap.set(a.record_id, []);
      attMap.get(a.record_id).push(a);
    }

    const fuelRows = db
      .prepare('SELECT date, odometer, consumption, unit FROM fuel_logs WHERE vehicle_id = ? ORDER BY odometer ASC')
      .all(vehicle.id);

    const validCons = fuelRows.filter((f) => f.consumption !== null && Number(f.consumption) > 0);
    const avgConsumption = validCons.length > 0
      ? Math.round((validCons.reduce((a, b) => a + Number(b.consumption), 0) / validCons.length) * 100) / 100
      : null;

    // Mileage timeline combining service + fuel points
    const mileagePoints = [
      ...services.filter((s) => s.odometer > 0).map((s) => ({ date: s.date, odometer: s.odometer, source: 'Szerviz' })),
      ...fuelRows.filter((f) => f.odometer > 0).map((f) => ({ date: f.date, odometer: f.odometer, source: 'Tankolás' }))
    ].sort((a, b) => a.date.localeCompare(b.date) || a.odometer - b.odometer);

    const totalMaintenanceCost = services.reduce((s, r) => s + Number(r.total_cost || 0), 0);

    res.json({
      vehicle: {
        name: vehicle.name,
        make: vehicle.make,
        model: vehicle.model,
        year: vehicle.year,
        license_plate: vehicle.license_plate,
        vin: vehicle.vin,
        engine_code: vehicle.engine_code,
        fuel_type: vehicle.fuel_type,
        vehicle_type: vehicle.vehicle_type,
        current_odometer: vehicle.current_odometer,
        color: vehicle.color,
        notes: vehicle.notes
      },
      summary: {
        serviceCount: services.length,
        totalMaintenanceCost,
        avgConsumption,
        fuelUnit: vehicle.fuel_type === 'elektromos' ? 'kWh/100 km' : 'l/100 km',
        generatedAt: new Date().toISOString()
      },
      mileagePoints,
      services: services.map((s) => ({ ...s, attachments: attMap.get(s.id) || [] }))
    });
  });

  // App settings (admin / notifications)
  app.get('/api/settings', requireAuth, (req, res) => {
    const isAdmin = req.user.role === 'admin';
    const raw = getAllSettings();
    const settings = isAdmin
      ? { ...raw, smtp_pass: '', smtp_pass_set: Boolean(raw.smtp_pass) }
      : { app_url: raw.app_url };
    res.json({ settings, isAdmin });
  });

  app.put('/api/settings', requireAuth, (req, res) => {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Csak adminisztrátor módosíthatja a rendszerbeállításokat.' });
    }
    const allowed = [
      'app_url',
      'discord_webhook_url',
      'telegram_bot_token',
      'telegram_chat_id',
      'smtp_host',
      'smtp_port',
      'smtp_secure',
      'smtp_user',
      'smtp_from',
      'smtp_to',
      'notifications_enabled',
      'allow_registration'
    ];
    for (const key of allowed) {
      if (req.body?.[key] !== undefined) {
        setSetting(key, String(req.body[key]).trim());
      }
    }
    if (req.body?.clear_smtp_pass === true) {
      setSetting('smtp_pass', '');
    } else if (typeof req.body?.smtp_pass === 'string' && req.body.smtp_pass.length > 0) {
      setSetting('smtp_pass', req.body.smtp_pass);
    }

    const updated = getAllSettings();
    res.json({
      settings: { ...updated, smtp_pass: '', smtp_pass_set: Boolean(updated.smtp_pass) }
    });
  });

  app.post('/api/settings/test-notification', requireAuth, async (req, res) => {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Csak adminisztrátor küldhet teszt értesítést.' });
    }
    const results = await sendWebhookMessage(
      'SzervizNapló – Teszt értesítés',
      [
        'Sikeres kapcsolat! A közelgő műszaki vizsgákról, olajcserékről és matricákról itt fogsz értesítést kapni.'
      ],
      { fallbackEmails: [req.user.email] }
    );
    if (results.length === 0) {
      return res.status(400).json({ error: 'Nincs beállítva sem e-mail (SMTP), sem Discord webhook, sem Telegram bot.' });
    }
    res.json({ results });
  });

  // Full JSON backup export for the logged-in user
  app.get('/api/settings/export', requireAuth, (req, res) => {
    const vehicles = db
      .prepare('SELECT * FROM vehicles WHERE owner_id = ?')
      .all(req.user.id);

    const exportData = {
      exportedAt: new Date().toISOString(),
      app: 'SzervizNapló',
      user: { name: req.user.name, email: req.user.email },
      vehicles: vehicles.map((v) => ({
        ...v,
        services: db.prepare('SELECT * FROM service_records WHERE vehicle_id = ? ORDER BY date DESC').all(v.id),
        fuel_logs: db.prepare('SELECT * FROM fuel_logs WHERE vehicle_id = ? ORDER BY date DESC').all(v.id),
        reminders: db.prepare('SELECT * FROM reminders WHERE vehicle_id = ?').all(v.id)
      }))
    };

    res.setHeader('Content-Disposition', `attachment; filename="szerviznaplo-mentes-${new Date().toISOString().slice(0, 10)}.json"`);
    res.json(exportData);
  });
}
