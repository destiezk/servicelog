import { api } from '../api.js';
import { t, getLocale } from '../i18n.js';
import {
  esc,
  fmtFt,
  fmtKm,
  fmtNum,
  fmtDate,
  fmtDateTime,
  getServiceCategories,
  getCategoryLabels,
  ICONS,
  renderMonthlyCostChart,
  renderConsumptionChart,
  renderRangeVsTempChart
} from '../utils.js';

export async function renderOverviewPage(container, ctx) {
  const { vehicle, navigate, openQuickService, openQuickFuel } = ctx;
  container.innerHTML = `<div class="boot-loader" style="min-height:280px"><div class="boot-spinner"></div></div>`;

  const [stats, telemetry] = await Promise.all([
    api.getStats(vehicle.id),
    api.getTelemetry(vehicle.id).catch(() => ({ latest: null, liveState: null, count: 0, tempBuckets: [], scatterPoints: [] }))
  ]);
  const { kpis, monthlyCosts, categoryBreakdown, consumptionSeries, urgentReminders, recentServices } = stats;
  const svcCats = getServiceCategories();
  const catLabels = getCategoryLabels();
  const maxCat = Math.max(1, ...categoryBreakdown.map((c) => c.amount));
  const loc = getLocale();

  container.innerHTML = `
    <div class="section-head">
      <div>
        <h2>${esc(t('ov_title'))}</h2>
        <p class="section-sub">${esc(t('ov_sub'))}</p>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button id="ov-add-fuel" class="btn btn-secondary">${ICONS.fuel} ${esc(t('ov_add_fuel'))}</button>
        <button id="ov-add-service" class="btn btn-primary">${ICONS.plus} ${esc(t('ov_add_service'))}</button>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">${esc(t('ov_total_cost'))}</div>
        <div class="kpi-value">${fmtFt(kpis.totalSpent)}</div>
        <div class="kpi-foot">${esc(t('ov_service_fuel_foot', { svc: fmtFt(kpis.totalServiceCost), fuel: fmtFt(kpis.totalFuelCost) }))}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">${esc(t('ov_avg_cons'))}</div>
        <div class="kpi-value">${kpis.avgConsumption !== null ? `${fmtNum(kpis.avgConsumption, 2)}` : '–'} <span style="font-size:14px; font-weight:600; color:var(--text-secondary)">${esc(kpis.fuelUnit)}</span></div>
        <div class="kpi-foot">${esc(t('ov_fuel_count', { count: kpis.fuelCount }))}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">${esc(t('ov_cost_per_km'))}</div>
        <div class="kpi-value">${kpis.totalCostPerKm !== null ? `${fmtNum(kpis.totalCostPerKm, 1)} Ft/km` : '–'}</div>
        <div class="kpi-foot">${kpis.trackedKm > 0 ? esc(t('ov_tracked_km', { km: fmtKm(kpis.trackedKm) })) : esc(t('ov_need_more_km'))}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">${esc(t('ov_service_records'))}</div>
        <div class="kpi-value">${kpis.serviceCount} <span style="font-size:14px; font-weight:600; color:var(--text-secondary)">${esc(t('ov_records_unit'))}</span></div>
        <div class="kpi-foot">
          ${recentServices[0]
            ? esc(t('ov_last_service', { date: fmtDate(recentServices[0].date) }))
            : esc(t('ov_no_service'))}
        </div>
      </div>
    </div>

    <div class="two-col">
      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">${esc(t('ov_monthly_costs'))}</h3>
        </div>
        ${renderMonthlyCostChart(monthlyCosts)}
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">${esc(t('ov_upcoming_rem'))}</h3>
          <button class="btn btn-ghost btn-sm" data-goto="reminders">${esc(t('ov_all_link'))}</button>
        </div>
        ${urgentReminders.length === 0 ? `
          <div class="empty-state" style="padding:26px 14px">
            <p style="margin:0">${esc(t('ov_no_rem'))}</p>
          </div>
        ` : `
          <div style="display:flex; flex-direction:column; gap:9px;">
            ${urgentReminders.map((r) => {
              const cls = r.urgency === 'overdue' ? 'is-overdue' : r.urgency === 'upcoming' ? 'is-upcoming' : 'is-ok';
              const badgeCls = r.urgency === 'overdue' ? 'badge-danger' : r.urgency === 'upcoming' ? 'badge-warn' : 'badge-ok';
              const parts = [];
              if (r.days_left !== null) {
                parts.push(r.days_left < 0 ? t('days_overdue', { n: Math.abs(r.days_left) }) : t('days_left', { n: r.days_left }));
              }
              if (r.km_left !== null) {
                parts.push(r.km_left <= 0 ? t('km_overdue', { n: Math.abs(r.km_left).toLocaleString(loc) }) : `${r.km_left.toLocaleString(loc)} km`);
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
          <h3 class="panel-title">${esc(t('ov_cons_trend'))}</h3>
          <button class="btn btn-ghost btn-sm" data-goto="fuel">${esc(t('ov_details_link'))}</button>
        </div>
        ${renderConsumptionChart(consumptionSeries, kpis.fuelUnit)}
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">${esc(t('ov_cost_by_cat'))}</h3>
        </div>
        ${categoryBreakdown.length === 0 ? `
          <div class="empty-state" style="padding:26px 14px"><p style="margin:0">${esc(t('ov_no_expenses'))}</p></div>
        ` : `
          <div class="cat-bars">
            ${categoryBreakdown.slice(0, 6).map((c) => `
              <div class="cat-bar-row">
                <div class="cat-bar-head">
                  <span>${esc(catLabels[c.category] || c.category)}</span>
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

    ${(telemetry.count > 0 || vehicle.fuel_type === 'hibrid' || vehicle.fuel_type === 'elektromos') ? `
      <div class="panel" style="margin-bottom:22px;">
        <div class="panel-head">
          <div>
            <h3 class="panel-title">${esc(t('ov_range_temp_title'))}</h3>
            ${telemetry.latest ? `
              <div style="font-size:12px; color:var(--text-muted); margin-top:3px">
                ${esc(t('ov_last_data'))}: <span class="mono">${fmtDateTime(telemetry.latest.recorded_at)}</span>
                ${telemetry.latest.battery_level !== null ? ` · ${esc(t('ov_battery'))}: <strong class="mono">${fmtNum(telemetry.latest.battery_level, 0)}%</strong>` : ''}
                ${telemetry.latest.electric_range !== null ? ` · ${esc(t('ov_erange'))}: <strong class="mono">${fmtNum(telemetry.latest.electric_range, 0)} km</strong>` : ''}
                ${telemetry.latest.fuel_level !== null ? ` · ${esc(t('ov_fuel'))}: <strong class="mono">${fmtNum(telemetry.latest.fuel_level, 0)}%</strong>` : ''}
                ${telemetry.latest.outside_temp !== null ? ` · ${esc(t('ov_outside'))}: <strong class="mono">${fmtNum(telemetry.latest.outside_temp, 1)} °C</strong>` : ''}
              </div>
            ` : ''}
          </div>
          <div style="display:flex; gap:8px; align-items:center;">
            <span class="badge badge-ok mono">${esc(t('ov_samples', { count: telemetry.count }))}</span>
            <button class="btn btn-ghost btn-sm" data-goto="telemetry">${esc(t('ov_details_link'))}</button>
          </div>
        </div>
        ${renderRangeVsTempChart(telemetry.scatterPoints, telemetry.tempBuckets)}
      </div>
    ` : ''}

    <div class="panel">
      <div class="panel-head">
        <h3 class="panel-title">${esc(t('ov_recent_services'))}</h3>
        <button class="btn btn-ghost btn-sm" data-goto="services">${esc(t('ov_full_log'))}</button>
      </div>
      ${recentServices.length === 0 ? `
        <div class="empty-state" style="padding:24px"><p style="margin:0">${esc(t('ov_no_services_short'))}</p></div>
      ` : `
        <div style="display:flex; flex-direction:column; gap:10px;">
          ${recentServices.map((s) => `
            <div style="display:flex; justify-content:space-between; gap:12px; padding-bottom:10px; border-bottom:1px solid var(--border)">
              <div style="min-width:0">
                <div style="font-weight:700; font-size:14px">${esc(s.title)}</div>
                <div style="font-size:12px; color:var(--text-muted)">
                  ${fmtDate(s.date)} · <span class="mono">${fmtKm(s.odometer)}</span> · ${esc(svcCats[s.category] || s.category)}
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
