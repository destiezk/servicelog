import { api } from '../api.js';
import {
  esc,
  fmtFt,
  fmtKm,
  fmtNum,
  fmtDate,
  SERVICE_CATEGORIES,
  FUEL_TYPES,
  VEHICLE_TYPES,
  ICONS,
  renderLicensePlate,
  renderMileageChart
} from '../utils.js';

function renderSheetMarkup(vehicle, services, mileagePoints, summary, shareToken = null) {
  return `
    <div class="sales-sheet">
      <div class="sales-header">
        <div>
          <div style="display:flex; align-items:center; gap:10px; margin-bottom:8px; flex-wrap:wrap;">
            ${renderLicensePlate(vehicle.license_plate)}
            <span class="badge badge-ok">Igazolt digitális szervizlap</span>
          </div>
          <h2 style="margin:0; font-size:24px; letter-spacing:-0.025em;">${esc(vehicle.make)} ${esc(vehicle.model)}</h2>
          <p style="margin:4px 0 0; color:var(--text-secondary); font-size:13.5px;">
            ${vehicle.year ? `${vehicle.year} · ` : ''}${esc(FUEL_TYPES[vehicle.fuel_type] || vehicle.fuel_type)} · ${esc(VEHICLE_TYPES[vehicle.vehicle_type] || vehicle.vehicle_type)}${vehicle.color ? ` · ${esc(vehicle.color)}` : ''}
          </p>
        </div>
        <div style="text-align:right">
          <div style="font-size:12px; color:var(--text-muted); font-weight:600; text-transform:uppercase;">Aktuális km-óra</div>
          <div class="mono" style="font-size:24px; font-weight:800; color:var(--accent)">${fmtKm(vehicle.current_odometer)}</div>
          <div style="font-size:11.5px; color:var(--text-muted); margin-top:4px;">Generálva: ${fmtDate(new Date().toISOString())}</div>
        </div>
      </div>

      <div class="specs-grid">
        <div class="spec-cell">
          <div class="spec-cell-label">Alvázszám (VIN)</div>
          <div class="spec-cell-val mono" style="font-size:12.5px; word-break:break-all">${esc(vehicle.vin || 'Nincs megadva')}</div>
        </div>
        <div class="spec-cell">
          <div class="spec-cell-label">Motor / teljesítmény</div>
          <div class="spec-cell-val">${esc(vehicle.engine_code || 'Nincs megadva')}</div>
        </div>
        <div class="spec-cell">
          <div class="spec-cell-label">Igazolt karbantartás</div>
          <div class="spec-cell-val mono">${fmtFt(summary.totalMaintenanceCost)} (${summary.serviceCount} db)</div>
        </div>
        <div class="spec-cell">
          <div class="spec-cell-label">Mért átlagfogyasztás</div>
          <div class="spec-cell-val mono">${summary.avgConsumption !== null ? `${fmtNum(summary.avgConsumption, 2)} ${esc(summary.fuelUnit)}` : 'Nincs adat'}</div>
        </div>
      </div>

      ${mileagePoints.length >= 2 ? `
        <div style="margin-bottom:24px;">
          <h3 style="margin:0 0 10px; font-size:15px;">Kilométeróra futásteljesítmény-igazolás</h3>
          ${renderMileageChart(mileagePoints)}
        </div>
      ` : ''}

      <h3 style="margin:0 0 12px; font-size:16px;">Szerviz- és karbantartási előzmények (${services.length} bejegyzés)</h3>

      ${services.length === 0 ? `
        <div class="empty-state" style="padding:26px"><p style="margin:0">Ehhez a járműhöz még nincs rögzített szervizbejegyzés.</p></div>
      ` : `
        <div class="record-list">
          ${services.map((s) => `
            <div class="record-item">
              <div class="record-main">
                <div class="record-top">
                  <span class="badge badge-neutral">${esc(SERVICE_CATEGORIES[s.category] || s.category)}</span>
                  <span class="record-title">${esc(s.title)}</span>
                </div>
                <div class="record-meta">
                  <span>${fmtDate(s.date)}</span>
                  <span class="mono"><strong>${fmtKm(s.odometer)}</strong></span>
                  ${s.shop_name ? `<span>Műhely: ${esc(s.shop_name)}</span>` : ''}
                </div>
                ${s.notes ? `<p class="record-notes">${esc(s.notes)}</p>` : ''}
                ${s.attachments && s.attachments.length > 0 ? `
                  <div class="attachment-row no-print">
                    ${s.attachments.map((a) => `
                      <a class="attachment-chip" href="/api/attachments/${a.id}/file${shareToken ? `?token=${encodeURIComponent(shareToken)}` : ''}" target="_blank" rel="noopener">
                        ${ICONS.paperclip} ${esc(a.original_name)}
                      </a>
                    `).join('')}
                  </div>
                ` : ''}
              </div>
              <div class="record-right">
                <div class="record-cost">${fmtFt(s.total_cost)}</div>
              </div>
            </div>
          `).join('')}
        </div>
      `}

      <div style="margin-top:24px; padding-top:14px; border-top:1px solid var(--border); display:flex; justify-content:space-between; font-size:12px; color:var(--text-muted); flex-wrap:wrap; gap:8px;">
        <span>Készült a saját SzervizNapló digitális járműkönyvvel</span>
        <span class="mono">${esc(window.location.host)}</span>
      </div>
    </div>
  `;
}

export async function renderSalesSheetPage(container, ctx) {
  const { vehicle, appUrl, refreshAll, toast } = ctx;
  container.innerHTML = `<div class="boot-loader" style="min-height:240px"><div class="boot-spinner"></div></div>`;

  const [svcData, fuelData] = await Promise.all([
    api.getServices(vehicle.id),
    api.getFuel(vehicle.id)
  ]);

  const services = svcData.records || [];
  const fuelLogs = fuelData.logs || [];
  const totalMaintenanceCost = services.reduce((sum, r) => sum + Number(r.total_cost || 0), 0);

  const mileagePoints = [
    ...services.filter((s) => s.odometer > 0).map((s) => ({ date: s.date, odometer: s.odometer, source: 'Szerviz' })),
    ...fuelLogs.filter((f) => f.odometer > 0).map((f) => ({ date: f.date, odometer: f.odometer, source: 'Tankolás' }))
  ].sort((a, b) => a.date.localeCompare(b.date) || a.odometer - b.odometer);

  const summary = {
    serviceCount: services.length,
    totalMaintenanceCost,
    avgConsumption: fuelData.summary?.avgConsumption ?? null,
    fuelUnit: vehicle.fuel_type === 'elektromos' ? 'kWh/100 km' : 'l/100 km'
  };

  const base = (appUrl || window.location.origin).replace(/\/+$/, '');
  const shareUrl = `${base}/megosztas/${vehicle.share_token}`;
  const localSharePath = `/megosztas/${vehicle.share_token}`;

  container.innerHTML = `
    <div class="section-head no-print">
      <div>
        <h2>Eladási szervizlap és megosztás</h2>
        <p class="section-sub">Nyomtatható A4 PDF export vagy publikus, csak olvasható link a leendő vevőnek.</p>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button id="sales-print-btn" class="btn btn-primary">${ICONS.printer} Nyomtatás / PDF mentés</button>
      </div>
    </div>

    <div class="panel no-print" style="margin-bottom:20px;">
      <div class="panel-head" style="margin-bottom:10px;">
        <div>
          <h3 class="panel-title">Publikus, csak olvasható megosztási link</h3>
          <span class="panel-subtitle">Bejelentkezés nélkül megtekinthető szerviztörténet a hirdetésedbe (pl. Használtautó.hu).</span>
        </div>
        <label class="checkbox-row">
          <input id="share-toggle" type="checkbox" ${vehicle.share_enabled ? 'checked' : ''} ${vehicle.permission === 'viewer' ? 'disabled' : ''}>
          <strong>${vehicle.share_enabled ? 'Megosztás aktív' : 'Megosztás kikapcsolva'}</strong>
        </label>
      </div>

      ${vehicle.share_enabled ? `
        <div class="share-link-box">
          <input id="share-url-input" class="input" readonly value="${esc(shareUrl)}">
          <button id="share-copy-btn" class="btn btn-secondary">${ICONS.copy} Link másolása</button>
          <a class="btn btn-secondary" href="${esc(localSharePath)}" target="_blank" rel="noopener">Megnyitás</a>
          ${vehicle.permission !== 'viewer' ? `<button id="share-regen-btn" class="btn btn-ghost btn-sm">Új link generálása</button>` : ''}
        </div>
      ` : `
        <p style="margin:0; font-size:13px; color:var(--text-muted)">Kapcsold be a fenti kapcsolót, ha publikus linket szeretnél adni a vevőjelölteknek.</p>
      `}
    </div>

    ${renderSheetMarkup(vehicle, services, mileagePoints, summary)}
  `;

  container.querySelector('#sales-print-btn')?.addEventListener('click', () => window.print());

  container.querySelector('#share-toggle')?.addEventListener('change', async (e) => {
    await api.updateShareToken(vehicle.id, { enabled: e.target.checked });
    toast(e.target.checked ? 'Publikus szervizlap engedélyezve.' : 'Publikus megosztás kikapcsolva.');
    await refreshAll();
  });

  container.querySelector('#share-copy-btn')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast('Megosztási link vágólapra másolva!');
    } catch {
      const inp = container.querySelector('#share-url-input');
      inp?.select();
      document.execCommand('copy');
      toast('Link kijelölve és másolva.');
    }
  });

  container.querySelector('#share-regen-btn')?.addEventListener('click', async () => {
    if (!confirm('Új linket generálsz? A korábbi megosztási link érvénytelenné válik.')) return;
    await api.updateShareToken(vehicle.id, { regenerate: true, enabled: true });
    toast('Új publikus megosztási link generálva.');
    await refreshAll();
  });
}

export async function renderPublicSharePage(root, token) {
  root.innerHTML = `<div class="boot-loader"><div class="boot-spinner"></div><p>Megosztott szervizlap betöltése…</p></div>`;
  try {
    const data = await api.getPublicShare(token);
    document.title = `${data.vehicle.make} ${data.vehicle.model} – Szervizlap`;
    root.innerHTML = `
      <div style="max-width:960px; margin:0 auto; padding:24px 16px 56px;">
        <div class="section-head no-print">
          <div style="display:flex; align-items:center; gap:10px;">
            <img src="/icon.svg" alt="" style="width:32px; height:32px; border-radius:8px;">
            <div>
              <div style="font-weight:800; font-size:15px;">SzervizNapló – Publikus szervizlap</div>
              <div style="font-size:12px; color:var(--text-muted)">Csak olvasható, tulajdonos által megosztott nézet</div>
            </div>
          </div>
          <button id="pub-print-btn" class="btn btn-primary">${ICONS.printer} Nyomtatás / PDF mentés</button>
        </div>
        ${renderSheetMarkup(data.vehicle, data.services, data.mileagePoints, data.summary, token)}
      </div>
    `;
    root.querySelector('#pub-print-btn')?.addEventListener('click', () => window.print());
  } catch (err) {
    root.innerHTML = `
      <div class="auth-page">
        <div class="auth-card" style="text-align:center">
          <h2 style="margin-top:0">A szervizlap nem elérhető</h2>
          <p style="color:var(--text-secondary)">${esc(err.message)}</p>
          <a href="/" class="btn btn-primary" style="margin-top:10px">Vissza a főoldalra</a>
        </div>
      </div>
    `;
  }
}
