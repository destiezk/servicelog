import { api } from '../api.js';
import { t } from '../i18n.js';
import {
  esc,
  fmtKm,
  fmtNum,
  fmtDate,
  fmtDateTime,
  renderRangeVsTempChart,
  renderFuelBatteryHistoryChart,
  renderDailyMileageChart
} from '../utils.js';

function statusBadge(val, { onText, offText, onDanger = true } = {}) {
  if (val === null || val === undefined) {
    return `<span class="badge badge-neutral">${esc(t('tel_unknown'))}</span>`;
  }
  const isOn = Boolean(val);
  const cls = isOn ? (onDanger ? 'badge-danger' : 'badge-ok') : (onDanger ? 'badge-ok' : 'badge-neutral');
  return `<span class="badge ${cls}">${esc(isOn ? onText : offText)}</span>`;
}

function lockBadge(val) {
  if (!val) return `<span class="badge badge-neutral">${esc(t('tel_unknown'))}</span>`;
  const s = String(val).toLowerCase();
  const locked = s === 'locked' || s === 'off' || s === 'false';
  return `<span class="badge ${locked ? 'badge-ok' : 'badge-danger'}">${esc(locked ? t('tel_locked') : t('tel_unlocked'))}</span>`;
}

function rowItem(label, badgeHtml) {
  return `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:7px 10px; border:1px solid var(--border); border-radius:8px; background:var(--bg);">
      <span style="font-size:13px; color:var(--text-secondary)">${esc(label)}</span>
      ${badgeHtml}
    </div>
  `;
}

export async function renderTelemetryPage(container, ctx) {
  const { vehicle } = ctx;
  container.innerHTML = `<div class="boot-loader" style="min-height:260px"><div class="boot-spinner"></div></div>`;

  const data = await api.getTelemetry(vehicle.id);
  const ls = data.liveState;
  const logs = data.logs || [];

  if (!ls && logs.length === 0) {
    container.innerHTML = `
      <div class="section-head">
        <div>
          <h2>${esc(t('tel_title'))}</h2>
          <p class="section-sub">${esc(t('tel_sub'))}</p>
        </div>
      </div>
      <div class="empty-state">
        <h3>${esc(t('tel_no_data_title'))}</h3>
        <p>${esc(t('tel_no_data_desc'))}</p>
      </div>
    `;
    return;
  }

  const doors = ls?.doors || {};
  const wins = ls?.windows || {};
  const ecu = ls?.ecu_service || {};
  const energy = ls?.energy || {};

  const isOnline = ls?.connection_status === 'online';
  const feedOk = ls?.portal_feed_health === 'ok';
  const isStale = ls?.data_stale === true;

  const winLabel = (baseKey, pos) => {
    const base = t(baseKey);
    return pos !== null && pos !== undefined && Number(pos) > 0 ? `${base} (${Math.round(Number(pos))}%)` : base;
  };

  container.innerHTML = `
    <div class="section-head">
      <div>
        <h2>${esc(t('tel_title'))}</h2>
        <p class="section-sub">${esc(t('tel_sub'))}</p>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
        ${ls?.connection_status ? `<span class="badge ${isOnline ? 'badge-ok' : 'badge-warn'}">${esc(isOnline ? t('tel_status_online') : t('tel_status_offline'))}</span>` : ''}
        ${ls?.portal_feed_health ? `<span class="badge ${feedOk ? 'badge-ok' : 'badge-warn'}">${esc(feedOk ? t('tel_feed_ok') : t('tel_feed_warn'))}</span>` : ''}
        ${ls?.data_stale !== null && ls?.data_stale !== undefined ? `<span class="badge ${isStale ? 'badge-warn' : 'badge-ok'}">${esc(isStale ? t('tel_stale') : t('tel_fresh'))}</span>` : ''}
        <button id="tel-refresh-btn" class="btn btn-secondary btn-sm">${esc(t('tel_refresh'))}</button>
      </div>
    </div>

    ${ls ? `
      <div style="font-size:12px; color:var(--text-muted); margin:-10px 0 16px; display:flex; gap:14px; flex-wrap:wrap;">
        <span>${esc(t('tel_last_vehicle'))}: <strong class="mono">${fmtDateTime(ls.recorded_at)}</strong></span>
        <span>${esc(t('tel_last_sync'))}: <strong class="mono">${fmtDateTime(ls.updated_at)}</strong></span>
      </div>
    ` : ''}

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">${esc(t('tel_kpi_bat'))}</div>
        <div class="kpi-value">${ls?.battery_level !== null && ls?.battery_level !== undefined ? `${fmtNum(ls.battery_level, 0)}%` : '–'}</div>
        <div class="kpi-foot">${esc(t('tel_kpi_erange'))}: <strong class="mono">${ls?.electric_range !== null && ls?.electric_range !== undefined ? `${fmtNum(ls.electric_range, 0)} km` : '–'}</strong></div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">${esc(t('tel_kpi_fuel'))}</div>
        <div class="kpi-value">${ls?.fuel_level !== null && ls?.fuel_level !== undefined ? `${fmtNum(ls.fuel_level, 0)}%` : '–'}</div>
        <div class="kpi-foot">${esc(t('tel_climate'))}: <strong>${esc(ls?.climate_control || t('tel_unknown'))}</strong></div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">${esc(t('tel_kpi_temp'))}</div>
        <div class="kpi-value">${ls?.outside_temp !== null && ls?.outside_temp !== undefined ? `${fmtNum(ls.outside_temp, 1)} °C` : '–'}</div>
        <div class="kpi-foot">${esc(t('ov_samples', { count: data.count }))}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">${esc(t('tel_kpi_month'))}</div>
        <div class="kpi-value">${ls?.monthly_mileage !== null && ls?.monthly_mileage !== undefined ? fmtKm(ls.monthly_mileage) : '–'}</div>
        <div class="kpi-foot">${esc(t('tel_col_odo'))}: <strong class="mono">${fmtKm(ls?.odometer || vehicle.current_odometer)}</strong></div>
      </div>
    </div>

    <div class="two-col" style="margin-bottom:20px;">
      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">${esc(t('tel_sec_body'))}</h3>
        </div>
        <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(210px, 1fr)); gap:8px;">
          ${rowItem(t('tel_central_lock'), lockBadge(ls?.doors_locked))}
          ${rowItem(t('tel_trunk_lock'), lockBadge(ls?.trunk_locked))}
          ${rowItem(t('tel_door_fl'), statusBadge(doors.fl, { onText: t('tel_open'), offText: t('tel_closed') }))}
          ${rowItem(t('tel_door_fr'), statusBadge(doors.fr, { onText: t('tel_open'), offText: t('tel_closed') }))}
          ${rowItem(t('tel_door_rl'), statusBadge(doors.rl, { onText: t('tel_open'), offText: t('tel_closed') }))}
          ${rowItem(t('tel_door_rr'), statusBadge(doors.rr, { onText: t('tel_open'), offText: t('tel_closed') }))}
          ${rowItem(t('tel_trunk'), statusBadge(ls?.trunk_open, { onText: t('tel_open'), offText: t('tel_closed') }))}
          ${rowItem(t('tel_hood'), statusBadge(ls?.hood_open, { onText: t('tel_open'), offText: t('tel_closed') }))}
          ${rowItem(t('tel_sunroof'), statusBadge(ls?.sunroof_open, { onText: t('tel_open'), offText: t('tel_closed') }))}
          ${rowItem(winLabel('tel_win_fl', wins.fl_pos), statusBadge(wins.fl, { onText: t('tel_open'), offText: t('tel_closed') }))}
          ${rowItem(winLabel('tel_win_fr', wins.fr_pos), statusBadge(wins.fr, { onText: t('tel_open'), offText: t('tel_closed') }))}
          ${rowItem(winLabel('tel_win_rl', wins.rl_pos), statusBadge(wins.rl, { onText: t('tel_open'), offText: t('tel_closed') }))}
          ${rowItem(winLabel('tel_win_rr', wins.rr_pos), statusBadge(wins.rr, { onText: t('tel_open'), offText: t('tel_closed') }))}
          ${rowItem(t('tel_pbrake'), statusBadge(ls?.parking_brake, { onText: t('tel_on'), offText: t('tel_off'), onDanger: false }))}
          ${rowItem(t('tel_plights'), ls?.parking_lights ? `<span class="badge ${ls.parking_lights === 'off' ? 'badge-ok' : 'badge-warn'}">${esc(ls.parking_lights === 'off' ? t('tel_off') : ls.parking_lights)}</span>` : `<span class="badge badge-neutral">${esc(t('tel_unknown'))}</span>`)}
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">${esc(t('tel_sec_ecu'))}</h3>
        </div>
        <div style="display:flex; flex-direction:column; gap:8px;">
          ${rowItem(
            t('tel_oil_change'),
            `<span class="badge ${ecu.oil_warning ? 'badge-warn' : 'badge-ok'} mono">${ecu.oil_km !== null && ecu.oil_km !== undefined ? fmtKm(ecu.oil_km) : '–'} · ${ecu.oil_date ? fmtDate(ecu.oil_date) : '–'}</span>`
          )}
          ${rowItem(
            t('tel_inspection'),
            `<span class="badge ${ecu.inspection_warning ? 'badge-warn' : 'badge-ok'} mono">${ecu.service_km !== null && ecu.service_km !== undefined ? fmtKm(ecu.service_km) : '–'} · ${ecu.service_date ? fmtDate(ecu.service_date) : '–'}</span>`
          )}
          ${rowItem(
            t('tel_errors'),
            `<span class="badge ${Number(ecu.error_count || 0) > 0 ? 'badge-danger' : 'badge-ok'} mono">${ecu.error_count !== null && ecu.error_count !== undefined ? ecu.error_count : '–'}</span>`
          )}
          ${rowItem(
            t('tel_home_kwh'),
            `<span class="badge badge-neutral mono">${energy.home_kwh_price !== null && energy.home_kwh_price !== undefined ? `${fmtNum(energy.home_kwh_price, 1)} Ft/kWh` : '–'}</span>`
          )}
          ${rowItem(
            t('tel_solar_now'),
            `<span class="badge badge-ok mono">${energy.solar_power_w !== null && energy.solar_power_w !== undefined ? `${fmtNum(energy.solar_power_w, 0)} W` : '–'}</span>`
          )}
          ${rowItem(
            t('tel_grid_now'),
            `<span class="badge badge-neutral mono">${energy.grid_power_w !== null && energy.grid_power_w !== undefined ? `${fmtNum(energy.grid_power_w, 0)} W` : '–'}</span>`
          )}
        </div>
      </div>
    </div>

    <div class="panel" style="margin-bottom:20px;">
      <div class="panel-head">
        <h3 class="panel-title">${esc(t('tel_chart_range_temp'))}</h3>
        <span class="badge badge-ok mono">${esc(t('ov_samples', { count: data.scatterPoints.length }))}</span>
      </div>
      ${renderRangeVsTempChart(data.scatterPoints, data.tempBuckets)}
    </div>

    <div class="equal-col" style="margin-bottom:20px;">
      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">${esc(t('tel_chart_bat_fuel'))}</h3>
        </div>
        ${renderFuelBatteryHistoryChart(data.fuelBatterySeries)}
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">${esc(t('tel_chart_daily_km'))}</h3>
        </div>
        ${renderDailyMileageChart(data.mileageSeries)}
      </div>
    </div>

    ${logs.length > 0 ? `
      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">${esc(t('tel_history_title'))}</h3>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>${esc(t('tel_col_time'))}</th>
                <th class="num-col">${esc(t('tel_col_odo'))}</th>
                <th class="num-col">${esc(t('tel_col_bat'))}</th>
                <th class="num-col">${esc(t('tel_col_erange'))}</th>
                <th class="num-col">${esc(t('tel_col_fuel'))}</th>
                <th class="num-col">${esc(t('tel_col_temp'))}</th>
                <th class="num-col">${esc(t('tel_col_month'))}</th>
              </tr>
            </thead>
            <tbody>
              ${logs.slice(0, 25).map((r) => `
                <tr>
                  <td class="mono" style="font-size:12.5px">${fmtDateTime(r.recorded_at)}</td>
                  <td class="num-col mono">${r.odometer ? fmtKm(r.odometer) : '–'}</td>
                  <td class="num-col mono">${r.battery_level !== null ? `${fmtNum(r.battery_level, 0)}%` : '–'}</td>
                  <td class="num-col mono">${r.electric_range !== null ? `${fmtNum(r.electric_range, 0)} km` : '–'}</td>
                  <td class="num-col mono">${r.fuel_level !== null ? `${fmtNum(r.fuel_level, 0)}%` : '–'}</td>
                  <td class="num-col mono">${r.outside_temp !== null ? `${fmtNum(r.outside_temp, 1)} °C` : '–'}</td>
                  <td class="num-col mono">${r.monthly_mileage !== null && r.monthly_mileage !== undefined ? fmtKm(r.monthly_mileage) : '–'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    ` : ''}
  `;

  container.querySelector('#tel-refresh-btn')?.addEventListener('click', () => renderTelemetryPage(container, ctx));
}
