import { api } from '../api.js';
import {
  esc,
  fmtFt,
  fmtKm,
  fmtNum,
  fmtDate,
  SERVICE_CATEGORIES,
  CATEGORY_LABELS,
  ICONS,
  renderMonthlyCostChart,
  renderConsumptionChart
} from '../utils.js';

export async function renderOverviewPage(container, ctx) {
  const { vehicle, navigate, openQuickService, openQuickFuel } = ctx;
  container.innerHTML = `<div class="boot-loader" style="min-height:280px"><div class="boot-spinner"></div></div>`;

  const stats = await api.getStats(vehicle.id);
  const { kpis, monthlyCosts, categoryBreakdown, consumptionSeries, urgentReminders, recentServices } = stats;

  const maxCat = Math.max(1, ...categoryBreakdown.map((c) => c.amount));

  container.innerHTML = `
    <div class="section-head">
      <div>
        <h2>Áttekintés</h2>
        <p class="section-sub">Költségek, fogyasztás és közelgő határidők egy helyen.</p>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button id="ov-add-fuel" class="btn btn-secondary">${ICONS.fuel} Tankolás rögzítése</button>
        <button id="ov-add-service" class="btn btn-primary">${ICONS.plus} Új szerviz</button>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Összes költség</div>
        <div class="kpi-value">${fmtFt(kpis.totalSpent)}</div>
        <div class="kpi-foot">Szerviz: ${fmtFt(kpis.totalServiceCost)} · Üzemanyag: ${fmtFt(kpis.totalFuelCost)}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">Átlagfogyasztás</div>
        <div class="kpi-value">${kpis.avgConsumption !== null ? `${fmtNum(kpis.avgConsumption, 2)}` : '–'} <span style="font-size:14px; font-weight:600; color:var(--text-secondary)">${esc(kpis.fuelUnit)}</span></div>
        <div class="kpi-foot">${kpis.fuelCount} rögzített tankolás / töltés</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">Fajlagos költség</div>
        <div class="kpi-value">${kpis.totalCostPerKm !== null ? `${fmtNum(kpis.totalCostPerKm, 1)} Ft/km` : '–'}</div>
        <div class="kpi-foot">${kpis.trackedKm > 0 ? `${fmtKm(kpis.trackedKm)} követett út alapján` : 'Több km-adat szükséges'}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">Szervizbejegyzések</div>
        <div class="kpi-value">${kpis.serviceCount} <span style="font-size:14px; font-weight:600; color:var(--text-secondary)">bejegyzés</span></div>
        <div class="kpi-foot">
          ${recentServices[0]
            ? `Utolsó szerviz: ${fmtDate(recentServices[0].date)}`
            : 'Még nincs rögzített szerviz'}
        </div>
      </div>
    </div>

    <div class="two-col">
      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">Havi költségbontás (utolsó 12 hónap)</h3>
        </div>
        ${renderMonthlyCostChart(monthlyCosts)}
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">Közelgő emlékeztetők</h3>
          <button class="btn btn-ghost btn-sm" data-goto="reminders">Összes →</button>
        </div>
        ${urgentReminders.length === 0 ? `
          <div class="empty-state" style="padding:26px 14px">
            <p style="margin:0">Nincs aktív emlékeztető beállítva ehhez a járműhöz.</p>
          </div>
        ` : `
          <div style="display:flex; flex-direction:column; gap:9px;">
            ${urgentReminders.map((r) => {
              const cls = r.urgency === 'overdue' ? 'is-overdue' : r.urgency === 'upcoming' ? 'is-upcoming' : 'is-ok';
              const badgeCls = r.urgency === 'overdue' ? 'badge-danger' : r.urgency === 'upcoming' ? 'badge-warn' : 'badge-ok';
              const parts = [];
              if (r.days_left !== null) {
                parts.push(r.days_left < 0 ? `${Math.abs(r.days_left)} napja lejárt` : `${r.days_left} nap`);
              }
              if (r.km_left !== null) {
                parts.push(r.km_left <= 0 ? `${Math.abs(r.km_left).toLocaleString('hu-HU')} km túllépés` : `${r.km_left.toLocaleString('hu-HU')} km`);
              }
              return `
                <div class="reminder-card ${cls}" style="padding:11px 13px">
                  <div style="min-width:0">
                    <div style="font-weight:700; font-size:13.5px">${esc(r.title)}</div>
                    <div style="font-size:12px; color:var(--text-muted)">
                      ${r.due_date ? fmtDate(r.due_date) : ''}${r.due_date && r.due_odometer ? ' · ' : ''}${r.due_odometer ? fmtKm(r.due_odometer) : ''}
                    </div>
                  </div>
                  <span class="badge ${badgeCls} mono">${esc(parts.join(' / '))}</span>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>
    </div>

    <div class="equal-col">
      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">Fogyasztási trend</h3>
          <button class="btn btn-ghost btn-sm" data-goto="fuel">Részletek →</button>
        </div>
        ${renderConsumptionChart(consumptionSeries, kpis.fuelUnit)}
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">Költségek kategóriánként</h3>
        </div>
        ${categoryBreakdown.length === 0 ? `
          <div class="empty-state" style="padding:26px 14px"><p style="margin:0">Még nincs rögzített kiadás.</p></div>
        ` : `
          <div class="cat-bars">
            ${categoryBreakdown.slice(0, 6).map((c) => `
              <div class="cat-bar-row">
                <div class="cat-bar-head">
                  <span>${esc(CATEGORY_LABELS[c.category] || c.category)}</span>
                  <span class="mono">${fmtFt(c.amount)}</span>
                </div>
                <div class="cat-bar-track">
                  <div class="cat-bar-fill" style="width:${Math.max(4, Math.round((c.amount / maxCat) * 100))}%"></div>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <h3 class="panel-title">Legutóbbi szervizek</h3>
        <button class="btn btn-ghost btn-sm" data-goto="services">Teljes napló →</button>
      </div>
      ${recentServices.length === 0 ? `
        <div class="empty-state" style="padding:24px"><p style="margin:0">Még nincs szervizbejegyzés.</p></div>
      ` : `
        <div style="display:flex; flex-direction:column; gap:10px;">
          ${recentServices.map((s) => `
            <div style="display:flex; justify-content:space-between; gap:12px; padding-bottom:10px; border-bottom:1px solid var(--border)">
              <div style="min-width:0">
                <div style="font-weight:700; font-size:14px">${esc(s.title)}</div>
                <div style="font-size:12px; color:var(--text-muted)">
                  ${fmtDate(s.date)} · <span class="mono">${fmtKm(s.odometer)}</span> · ${esc(SERVICE_CATEGORIES[s.category] || s.category)}
                </div>
              </div>
              <div class="mono" style="font-weight:700; white-space:nowrap">${fmtFt(s.total_cost)}</div>
            </div>
          `).join('')}
        </div>
      `}
    </div>
  `;

  container.querySelector('#ov-add-service')?.addEventListener('click', openQuickService);
  container.querySelector('#ov-add-fuel')?.addEventListener('click', openQuickFuel);
  container.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.goto));
  });
}
