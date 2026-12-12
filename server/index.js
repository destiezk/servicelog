import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MiniApp } from './http.js';
import { initDatabase } from './db.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerVehicleRoutes } from './routes/vehicles.js';
import { registerServiceRoutes } from './routes/services.js';
import { registerFuelRoutes } from './routes/fuel.js';
import { registerReminderRoutes } from './routes/reminders.js';
import { registerStatsAndSettingsRoutes } from './routes/stats.js';
import { registerTelemetryRoutes } from './routes/telemetry.js';
import { checkAndNotifyReminders } from './notifications.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');

initDatabase();

export function createApp() {
  const app = new MiniApp();
  app.setStaticDir(PUBLIC_DIR);

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, service: 'szerviznaplo', time: new Date().toISOString() });
  });

  registerAuthRoutes(app);
  registerVehicleRoutes(app);
  registerServiceRoutes(app);
  registerFuelRoutes(app);
  registerReminderRoutes(app);
  registerStatsAndSettingsRoutes(app);
  registerTelemetryRoutes(app);

  return app;
}

// Start server when run directly
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const PORT = Number(process.env.PORT || 3080);
  const HOST = process.env.HOST || '0.0.0.0';
  const app = createApp();
  const server = app.listen(PORT, HOST, () => {
    console.log(`SzervizNapló fut: http://${HOST}:${PORT} (APP_URL: ${process.env.APP_URL || 'https://szerviz.example.com'})`);
  });

  // Periodic reminder webhook check
  const intervalMin = Math.max(15, Number(process.env.REMINDER_CHECK_MINUTES || 360));
  const timer = setInterval(() => {
    checkAndNotifyReminders().catch((err) => console.error('[Értesítés hiba]', err));
  }, intervalMin * 60 * 1000);
  timer.unref();

  process.on('SIGTERM', () => {
    clearInterval(timer);
    server.close(() => process.exit(0));
  });
}
