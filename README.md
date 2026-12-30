# ServiceLog

![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white)
![SQLite](https://img.shields.io/badge/Database-SQLite-003B57?logo=sqlite&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
![PWA](https://img.shields.io/badge/App-PWA%20(EN%2FHU)-18181B)
![License](https://img.shields.io/badge/License-MIT-10B981)

🇬🇧 **English** | [🇭🇺 Magyar](README.hu.md)

A self-hosted, mobile-friendly PWA digital vehicle service log, expense tracker, live vehicle telemetry monitor, and maintenance reminder app for cars, motorcycles, and vans — fully bilingual (English / Hungarian, formerly *SzervizNapló*).

---

## Key Features

- **Bilingual UI (EN / HU):** One-click language switching between English and Hungarian, with light and dark themes.
- **Multi-Vehicle & Shared Garage:** Manage cars, motorcycles, and light commercial vehicles with license plate badges and shareable editor/viewer access for family members or partners.
- **Live Monitor & Telemetry (Home Assistant / API):** Bearer-token telemetry ingestion endpoint for external sensors (e.g., Home Assistant, OBD, or manufacturer integrations), automatic odometer sync, automatic refuel detection, and consumption breakdown by outside temperature.
- **Service & Maintenance Log:** Track date, odometer reading, category, workshop, parts + labor cost breakdown, and attach invoices, work orders, or photos (`JPG`/`PNG`/`WEBP`/`PDF`).
- **Fuel, EV Charging & Live Fuel Prices:** Accurate full and partial fill-up handling, automatic `l/100 km` or `kWh/100 km` consumption calculation, automatic Hungarian average fuel price fetching, cost-per-km statistics, and charts.
- **Maintenance & Deadline Reminders:** One-click templates (MOT/technical inspection, annual vignette, insurance, oil change), mileage- and date-based alerts, automatic recurrence, and **Email (SMTP)**, **Discord**, and **Telegram** notifications.
- **Sale Service Sheet:** One-click A4 PDF print view and a public, read-only shareable link (`https://servicelog.example.com/megosztas/<token>`) with an odometer verification chart.
- **Zero External Dependencies:** Pure Node.js 22+ with built-in SQLite (`node:sqlite`) and a built-in SMTP client — starts in seconds with Docker or native `systemd`, and all database + attachment data lives in a single `./data` directory.

---

## Quick Start (Docker Compose)

1. Clone the repository and point an **A** (or AAAA) DNS record for your domain (e.g., `servicelog.example.com`) to your server's IP address:
   ```bash
   git clone https://github.com/destiezk/servicelog.git
   cd servicelog
   ```
2. Create the `.env` file:
   ```bash
   cp .env.example .env
   # Generate a secure SESSION_SECRET:
   openssl rand -hex 32
   ```
   Set `SESSION_SECRET=` to the generated key and update `APP_URL=` to your domain.

3. **Option A — Built-in Caddy HTTPS reverse proxy (automatic Let's Encrypt SSL):**
   Replace the domain in [`Caddyfile`](Caddyfile) with your own, then run:
   ```bash
   docker compose --profile caddy up -d --build
   ```

4. **Option B — Behind an existing reverse proxy (Nginx / Nginx Proxy Manager / Traefik / Cloudflare Tunnel):**
   ```bash
   docker compose up -d --build
   ```
   Then forward your reverse proxy to `http://127.0.0.1:3080` (see [`nginx.szerviz.conf.example`](nginx.szerviz.conf.example)).

5. Open the app in your browser:
   - On first launch, create your admin account (optionally with a sample garage to explore right away).
   - On mobile (iOS Safari / Android Chrome), choose **Add to Home Screen** for a native PWA experience.

---

## Running Without Docker (Node.js 22.13+)

```bash
PORT=3080 APP_URL=https://servicelog.example.com SESSION_SECRET=$(openssl rand -hex 32) npm start
```

## Running Tests

```bash
npm test
```

## Notifications (Email / Discord / Telegram)

With an admin account, configure notifications under **Settings → System & Notifications**:
- **Email (SMTP):** Supports `STARTTLS` (587), `SSL/TLS` (465), and plain (25) connections with `AUTH PLAIN` / `AUTH LOGIN` (e.g., for Gmail use `smtp.gmail.com:587` + a Google App Password).
- **Discord:** Provide a Discord Webhook URL.
- **Telegram:** Provide a Bot Token and Chat ID.

## Backups

- Export all your data at any time via **Settings → Download JSON Backup**.
- On the server side, the entire state is stored in `./data/` (`szerviznaplo.db` + `uploads/`).

## License

MIT – see [LICENSE](LICENSE).
