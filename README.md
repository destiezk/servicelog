# SzervizNapló

100% magyar nyelvű, önállóan hosztolható (self-hosted), mobilbarát PWA digitális szerviznapló, költségkövető és határidő-emlékeztető alkalmazás autókhoz és motorokhoz.

## Főbb funkciók
- **Több jármű és közös autóhasználat**: személyautók, motorok, kishaszongépjárművek, magyar rendszámtábla-jelvény, családtagokkal/partnerekkel megosztható szerkesztői vagy olvasói jogosultság.
- **Szerviz- és alkatrésznapló**: dátum, km-óra, kategória, műhely, alkatrész + munkadíj bontás, számlák/munkalapok/fotók (JPG/PNG/WEBP/PDF) feltöltése.
- **Tankolás és elektromos töltés**: teletank és részleges tankolás pontos kezelése, automatikus `l/100 km` vagy `kWh/100 km` fogyasztásszámítás, `Ft/km` statisztika, grafikonok.
- **Magyar határidő-emlékeztetők**: 1 kattintásos sablonok (műszaki vizsga, éves e-matrica, KGFB, CASCO, olajcsere), km- és időalapú riasztások, automatikus ismétlődés, **e-mail (SMTP)**, **Discord** és **Telegram** értesítések.
- **Eladási szervizlap**: egykattintásos A4 PDF nyomtatás és publikus, csak olvasható megosztási link (`https://szerviz.example.com/megosztas/<token>`) kilométeróra-igazoló görbével.
- **Nulla külső függőség**: tiszta Node.js 22+ + beépített SQLite (`node:sqlite`) és beépített SMTP kliens — másodpercek alatt elindul Dockerben vagy natív `systemd` szolgáltatásként, és a teljes adatbázis + csatolmányok egyetlen `./data` mappában menthetők.

---

## Gyors indítás (Docker Compose)

1. Állíts be egy **A** (vagy AAAA) DNS rekordot a saját domainedre (pl. `szerviz.example.com`).
2. Készítsd el a `.env` fájlt:
   ```bash
   cp .env.example .env
   # Generálj egy biztonságos SESSION_SECRET kulcsot:
   openssl rand -hex 32
   ```
   Írd be a generált kulcsot a `.env` fájl `SESSION_SECRET=` sorába, és állítsd be az `APP_URL=` értéket a saját domainedre.

3. **A) Beépített Caddy HTTPS reverse proxy-val (automatikus Let's Encrypt SSL):**
   Cseréld le a `Caddyfile`-ban a `szerviz.example.com` címet a saját domainedre, majd:
   ```bash
   docker compose --profile caddy up -d --build
   ```

4. **B) Meglévő reverse proxy (Nginx / Nginx Proxy Manager / Traefik / Cloudflare Tunnel) mögött:**
   ```bash
   docker compose up -d --build
   ```
   Majd irányítsd a reverse proxyd a `http://127.0.0.1:3080` címre (példa: `nginx.szerviz.conf.example`).

5. Nyisd meg böngészőben az alkalmazást:
   - Első indításkor létrehozhatod a saját admin fiókodat (opcionálisan minta garázzsal a gyors kipróbáláshoz).
   - Telefonon (iOS Safari / Android Chrome) válaszd a **Hozzáadás a főképernyőhöz** opciót a natív app élményhez!

## Indítás Docker nélkül (Node.js 22.13+)

```bash
PORT=3080 APP_URL=https://szerviz.example.com SESSION_SECRET=$(openssl rand -hex 32) npm start
```

## Tesztek futtatása

```bash
npm test
```

## Értesítések beállítása (E-mail / Discord / Telegram)
Admin fiókkal a **Beállítások → Rendszer és értesítések** részben állítható be:
- **E-mail (SMTP)**: támogatja a `STARTTLS` (587), `SSL/TLS` (465) és titkosítás nélküli (25) kapcsolatokat, `AUTH PLAIN` / `AUTH LOGIN` hitelesítéssel (pl. Gmail esetén `smtp.gmail.com:587` + Google Alkalmazásjelszó).
- **Discord**: Webhook URL megadásával.
- **Telegram**: Bot Token és Chat ID megadásával.

## Biztonsági mentés
- A **Beállítások → JSON mentés letöltése** gombbal bármikor exportálhatod az összes adatodat.
- Szerver oldalon a teljes állapot a `./data/` mappában (`szerviznaplo.db` + `uploads/`) található.

## Licenc
MIT – lásd a [LICENSE](LICENSE) fájlt.
