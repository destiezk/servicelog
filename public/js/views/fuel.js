import { api } from '../api.js';
import { t, getLang, getLocale } from '../i18n.js';
import {
  esc,
  fmtFt,
  fmtKm,
  fmtNum,
  fmtDate,
  todayIso,
  ICONS,
  renderConsumptionChart
} from '../utils.js';

export function openFuelModal(ctx, existing = null, onSaved = null) {
  const { vehicle, openModal, closeModal, toast } = ctx;
  const isEdit = Boolean(existing);
  const isEv = vehicle.fuel_type === 'elektromos';
  const unit = existing?.unit || (isEv ? 'kWh' : 'L');

  const html = `
    <form id="fuel-form" class="field-grid">
      <div class="field">
        <label for="fuel-date">${esc(t('svc_f_date'))}</label>
        <input id="fuel-date" name="date" type="date" class="input" required value="${esc(existing?.date || todayIso())}">
      </div>
      <div class="field">
        <label for="fuel-odo">${esc(t('svc_f_odo'))}</label>
        <input id="fuel-odo" name="odometer" type="number" min="1" class="input mono" required value="${esc(existing?.odometer ?? vehicle.current_odometer)}">
      </div>
      <div class="field">
        <label for="fuel-qty">${esc(t('fuel_f_qty', { unit }))}</label>
        <input id="fuel-qty" name="quantity" type="number" step="0.01" min="0.1" class="input mono" required value="${esc(existing?.quantity ?? '')}">
      </div>
      <div class="field">
        <label for="fuel-unit">${esc(t('fuel_f_unit'))}</label>
        <select id="fuel-unit" name="unit" class="select">
          <option value="L" ${unit === 'L' ? 'selected' : ''}>Liter (L)</option>
          <option value="kWh" ${unit === 'kWh' ? 'selected' : ''}>kWh</option>
        </select>
      </div>
      <div class="field">
        <label for="fuel-ppu">${esc(t('fuel_f_ppu', { unit }))}</label>
        <input id="fuel-ppu" name="price_per_unit" type="number" step="0.1" min="0" class="input mono" value="${esc(existing?.price_per_unit ?? '')}">
      </div>
      <div class="field">
        <label for="fuel-total">${esc(t('fuel_f_total'))}</label>
        <input id="fuel-total" name="total_cost" type="number" min="0" class="input mono" placeholder="${esc(t('fuel_f_total_ph'))}" value="${esc(existing?.total_cost ?? '')}">
      </div>
      <div class="field">
        <label for="fuel-grade">${esc(t('fuel_f_grade'))}</label>
        <input id="fuel-grade" name="fuel_grade" class="input" value="${esc(existing?.fuel_grade || '')}">
      </div>
      <div class="field">
        <label for="fuel-station">${esc(t('fuel_f_station'))}</label>
        <input id="fuel-station" name="station" class="input" value="${esc(existing?.station || '')}">
      </div>
      <div class="field field-full">
        <label class="checkbox-row">
          <input type="checkbox" name="full_tank" ${existing ? (existing.full_tank ? 'checked' : '') : 'checked'}>
          <span>${esc(isEv ? t('fuel_f_full_ev') : t('fuel_f_full'))}</span>
        </label>
      </div>
      <div class="field field-full">
        <label for="fuel-notes">${esc(t('fuel_f_notes'))}</label>
        <input id="fuel-notes" name="notes" class="input" value="${esc(existing?.notes || '')}">
      </div>
    </form>
  `;

  openModal({
    title: isEdit ? t('fuel_modal_edit') : (isEv ? t('fuel_modal_new_ev') : t('fuel_modal_new')),
    bodyHtml: html,
    submitLabel: isEdit ? t('save') : t('fuel_modal_submit'),
    onOpen: (modalEl) => {
      const qtyEl = modalEl.querySelector('#fuel-qty');
      const ppuEl = modalEl.querySelector('#fuel-ppu');
      const totalEl = modalEl.querySelector('#fuel-total');
      const recalcTotal = () => {
        const q = Number(qtyEl.value);
        const p = Number(ppuEl.value);
        if (q > 0 && p > 0) totalEl.value = String(Math.round(q * p));
      };
      qtyEl.addEventListener('input', recalcTotal);
      ppuEl.addEventListener('input', recalcTotal);
      if (!isEdit && !isEv) {
        const gradeEl = modalEl.querySelector('#fuel-grade');
        api.getFuelPrices().then((fp) => {
          const p = fp?.prices || {};
          const chosen = vehicle.fuel_type === 'dizel' ? p.gazolaj : p.benzin95;
          if (chosen?.avg && !ppuEl.value) {
            ppuEl.value = String(chosen.avg);
            recalcTotal();
          }
          if (chosen?.label && gradeEl && !gradeEl.value) {
            gradeEl.value = vehicle.fuel_type === 'dizel'
              ? (getLang() === 'en' ? 'Diesel' : 'Gázolaj')
              : (getLang() === 'en' ? '95 Petrol (E10)' : '95-ös benzin');
          }
        }).catch(() => {});
      }
    },
    onSubmit: async (modalEl) => {
      const form = modalEl.querySelector('#fuel-form');
      if (!form.reportValidity()) return false;
      const fd = new FormData(form);
      const body = {
        date: fd.get('date'),
        odometer: Number(fd.get('odometer')),
        quantity: Number(fd.get('quantity')),
        unit: fd.get('unit'),
        price_per_unit: fd.get('price_per_unit') ? Number(fd.get('price_per_unit')) : 0,
        total_cost: fd.get('total_cost') ? Number(fd.get('total_cost')) : 0,
        full_tank: fd.get('full_tank') === 'on',
        fuel_grade: fd.get('fuel_grade'),
        station: fd.get('station'),
        notes: fd.get('notes')
      };
      if (isEdit) {
        await api.updateFuel(vehicle.id, existing.id, body);
        toast(t('fuel_toast_updated'));
      } else {
        await api.createFuel(vehicle.id, body);
        toast(t('fuel_toast_created'));
      }
      closeModal();
      if (onSaved) await onSaved();
      return true;
    }
  });
}

export async function renderFuelPage(container, ctx) {
  const { vehicle, refreshAll, toast } = ctx;
  container.innerHTML = `<div class="boot-loader" style="min-height:240px"><div class="boot-spinner"></div></div>`;

  const [data, fuelPrices] = await Promise.all([
    api.getFuel(vehicle.id),
    api.getFuelPrices().catch(() => null)
  ]);
  const fp = fuelPrices?.prices || {};
  const logs = data.logs || [];
  const s = data.summary || {};
  const consUnit = s.defaultUnit === 'kWh' ? 'kWh/100 km' : 'l/100 km';
  const loc = getLocale();

  const series = [...logs]
    .reverse()
    .filter((l) => l.consumption !== null && Number(l.consumption) > 0)
    .map((l) => ({ date: l.date, odometer: l.odometer, consumption: Number(l.consumption) }));

  container.innerHTML = `
    <div class="section-head">
      <div>
        <h2>${esc(t('fuel_title'))}</h2>
        <p class="section-sub">${esc(t('fuel_sub'))}</p>
      </div>
      ${vehicle.permission !== 'viewer' ? `
        <button id="fuel-new-btn" class="btn btn-primary">${ICONS.plus} ${esc(t('fuel_new'))}</button>
      ` : ''}
    </div>

    ${(fp.benzin95 || fp.gazolaj || fp.benzin100) ? `
      <div class="panel" style="margin-bottom:18px; padding:13px 16px;">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
          <div style="font-weight:700; font-size:13.5px">${esc(t('fuel_live_prices'))} <span style="font-weight:500; color:var(--text-muted)">${esc(t('fuel_live_source'))}</span></div>
          <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
            ${fp.benzin95 ? `<span class="badge badge-ok mono">${esc(t('fuel_p95'))}: ${fmtNum(fp.benzin95.avg, 1)} Ft/L <span style="opacity:0.75">(${fmtNum(fp.benzin95.min, 0)}–${fmtNum(fp.benzin95.max, 0)})</span></span>` : ''}
            ${fp.benzin100 ? `<span class="badge badge-neutral mono">${esc(t('fuel_p100'))}: ${fmtNum(fp.benzin100.avg, 1)} Ft/L</span>` : ''}
            ${fp.gazolaj ? `<span class="badge badge-warn mono">${esc(t('fuel_pdiesel'))}: ${fmtNum(fp.gazolaj.avg, 1)} Ft/L</span>` : ''}
          </div>
        </div>
      </div>
    ` : ''}

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">${esc(t('fuel_avg_cons'))}</div>
        <div class="kpi-value">${s.avgConsumption !== null ? fmtNum(s.avgConsumption, 2) : '–'} <span style="font-size:13.5px; color:var(--text-secondary)">${consUnit}</span></div>
        <div class="kpi-foot">${esc(t('fuel_last_measured'))}: ${s.lastConsumption !== null ? `${fmtNum(s.lastConsumption, 2)} ${consUnit}` : '–'}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">${esc(t('fuel_cost_km'))}</div>
        <div class="kpi-value">${s.avgCostPerKm !== null ? `${fmtNum(s.avgCostPerKm, 1)} Ft/km` : '–'}</div>
        <div class="kpi-foot">${esc(t('fuel_avg_price'))}: ${s.avgPricePerUnit !== null ? `${fmtFt(s.avgPricePerUnit)}/${s.defaultUnit}` : '–'}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">${esc(t('fuel_total_cost'))}</div>
        <div class="kpi-value">${fmtFt(s.totalCost)}</div>
        <div class="kpi-foot">${esc(t('fuel_count_foot', { count: s.count }))}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">${esc(t('fuel_total_qty'))}</div>
        <div class="kpi-value">${fmtNum(s.totalQuantity, 1)} <span style="font-size:14px; color:var(--text-secondary)">${esc(s.defaultUnit)}</span></div>
        <div class="kpi-foot">${esc(t('fuel_tracked'))}: ${fmtKm(s.totalTrackedKm)}</div>
      </div>
    </div>

    <div class="panel" style="margin-bottom:22px;">
      <div class="panel-head">
        <h3 class="panel-title">${esc(t('fuel_chart_title'))}</h3>
      </div>
      ${renderConsumptionChart(series, consUnit)}
    </div>

    ${logs.length === 0 ? `
      <div class="empty-state">
        <h3>${esc(t('fuel_empty_title'))}</h3>
        <p>${esc(t('fuel_empty_desc'))}</p>
      </div>
    ` : `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>${esc(t('fuel_col_date'))}</th>
              <th class="num-col">${esc(t('fuel_col_odo'))}</th>
              <th class="num-col">${esc(t('fuel_col_qty'))}</th>
              <th class="num-col">${esc(t('fuel_col_ppu'))}</th>
              <th class="num-col">${esc(t('fuel_col_total'))}</th>
              <th class="num-col">${esc(t('fuel_col_cons'))}</th>
              <th>${esc(t('fuel_col_station'))}</th>
              ${vehicle.permission !== 'viewer' ? `<th class="num-col">${esc(t('fuel_col_action'))}</th>` : ''}
            </tr>
          </thead>
          <tbody>
            ${logs.map((l) => `
              <tr>
                <td>
                  <div style="font-weight:600">${fmtDate(l.date)}</div>
                  ${!l.full_tank ? `<span class="badge badge-neutral" style="margin-top:3px">${esc(t('fuel_partial'))}</span>` : ''}
                </td>
                <td class="num-col">
                  ${fmtKm(l.odometer)}
                  ${l.distance_delta ? `<div style="font-size:11px; color:var(--text-muted)">+${l.distance_delta.toLocaleString(loc)} km</div>` : ''}
                </td>
                <td class="num-col">${fmtNum(l.quantity, 2)} ${esc(l.unit)}</td>
                <td class="num-col">${l.price_per_unit ? `${fmtNum(l.price_per_unit, 0)} Ft` : '–'}</td>
                <td class="num-col" style="font-weight:700">${fmtFt(l.total_cost)}</td>
                <td class="num-col">
                  ${l.consumption !== null
                    ? `<span class="badge badge-ok mono">${fmtNum(l.consumption, 2)} ${l.unit === 'kWh' ? 'kWh/100' : 'l/100'}</span>`
                    : `<span style="color:var(--text-muted)">–</span>`}
                </td>
                <td>
                  <div style="font-weight:600">${esc(l.station || '–')}</div>
                  <div style="font-size:12px; color:var(--text-muted)">${esc(l.fuel_grade || l.notes || '')}</div>
                </td>
                ${vehicle.permission !== 'viewer' ? `
                  <td class="num-col">
                    <button class="btn btn-ghost btn-sm" data-edit="${l.id}" title="${esc(t('edit'))}">${ICONS.edit}</button>
                    <button class="btn btn-ghost btn-sm" data-del="${l.id}" title="${esc(t('delete'))}">${ICONS.trash}</button>
                  </td>
                ` : ''}
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `}
  `;

  container.querySelector('#fuel-new-btn')?.addEventListener('click', () => {
    openFuelModal(ctx, null, async () => { await refreshAll(); });
  });

  container.querySelectorAll('[data-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const log = logs.find((l) => l.id === Number(btn.dataset.edit));
      if (log) openFuelModal(ctx, log, async () => { await refreshAll(); });
    });
  });

  container.querySelectorAll('[data-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm(t('fuel_confirm_del'))) return;
      await api.deleteFuel(vehicle.id, Number(btn.dataset.del));
      toast(t('fuel_toast_deleted'));
      await refreshAll();
    });
  });
}
