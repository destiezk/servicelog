import { api } from '../api.js';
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
        <label for="fuel-date">Dátum *</label>
        <input id="fuel-date" name="date" type="date" class="input" required value="${esc(existing?.date || todayIso())}">
      </div>

      <div class="field">
        <label for="fuel-odo">Km-óra állás *</label>
        <input id="fuel-odo" name="odometer" type="number" min="1" class="input mono" required value="${esc(existing?.odometer ?? vehicle.current_odometer)}">
      </div>

      <div class="field">
        <label for="fuel-qty">Mennyiség (${unit}) *</label>
        <input id="fuel-qty" name="quantity" type="number" step="0.01" min="0.1" class="input mono" required placeholder="${isEv ? 'pl. 42.5' : 'pl. 45.8'}" value="${esc(existing?.quantity ?? '')}">
      </div>

      <div class="field">
        <label for="fuel-unit">Mértékegység</label>
        <select id="fuel-unit" name="unit" class="select">
          <option value="L" ${unit === 'L' ? 'selected' : ''}>Liter (L)</option>
          <option value="kWh" ${unit === 'kWh' ? 'selected' : ''}>Kilowattóra (kWh)</option>
        </select>
      </div>

      <div class="field">
        <label for="fuel-ppu">Egységár (Ft / ${unit})</label>
        <input id="fuel-ppu" name="price_per_unit" type="number" step="0.1" min="0" class="input mono" placeholder="${isEv ? 'pl. 189' : 'pl. 618'}" value="${esc(existing?.price_per_unit ?? '')}">
      </div>

      <div class="field">
        <label for="fuel-total">Fizetett összeg (Ft)</label>
        <input id="fuel-total" name="total_cost" type="number" min="0" class="input mono" placeholder="Automatikusan számolódik" value="${esc(existing?.total_cost ?? '')}">
      </div>

      <div class="field">
        <label for="fuel-grade">Üzemanyag / töltés típusa</label>
        <input id="fuel-grade" name="fuel_grade" class="input" placeholder="${isEv ? 'pl. DC villámtöltés / Otthoni AC' : 'pl. 95-ös / EVO Diesel / 100-as'}" value="${esc(existing?.fuel_grade || '')}">
      </div>

      <div class="field">
        <label for="fuel-station">Töltőállomás / helyszín</label>
        <input id="fuel-station" name="station" class="input" placeholder="pl. OMV M7 Budaörs" value="${esc(existing?.station || '')}">
      </div>

      <div class="field field-full">
        <label class="checkbox-row">
          <input type="checkbox" name="full_tank" ${existing ? (existing.full_tank ? 'checked' : '') : 'checked'}>
          <span>${isEv ? 'Teljes feltöltés (100% / pontos fogyasztásszámításhoz)' : 'Teletankolás (pontos l/100 km fogyasztásszámításhoz)'}</span>
        </label>
      </div>

      <div class="field field-full">
        <label for="fuel-notes">Megjegyzés</label>
        <input id="fuel-notes" name="notes" class="input" placeholder="pl. Autópályás út, téli gumi…" value="${esc(existing?.notes || '')}">
      </div>
    </form>
  `;

  openModal({
    title: isEdit ? 'Tankolás / töltés szerkesztése' : (isEv ? 'Új elektromos töltés rögzítése' : 'Új tankolás rögzítése'),
    bodyHtml: html,
    submitLabel: isEdit ? 'Mentés' : 'Rögzítés',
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
        toast('Tankolás frissítve, fogyasztás újraszámolva.');
      } else {
        await api.createFuel(vehicle.id, body);
        toast('Tankolás rögzítve, fogyasztás kiszámolva.');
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

  const data = await api.getFuel(vehicle.id);
  const logs = data.logs || [];
  const s = data.summary || {};
  const consUnit = s.defaultUnit === 'kWh' ? 'kWh/100 km' : 'l/100 km';

  const series = [...logs]
    .reverse()
    .filter((l) => l.consumption !== null && Number(l.consumption) > 0)
    .map((l) => ({ date: l.date, odometer: l.odometer, consumption: Number(l.consumption) }));

  container.innerHTML = `
    <div class="section-head">
      <div>
        <h2>Tankolás és elektromos töltés</h2>
        <p class="section-sub">Automatikus fogyasztásszámítás, Ft/km elemzés és töltési előzmények.</p>
      </div>
      ${vehicle.permission !== 'viewer' ? `
        <button id="fuel-new-btn" class="btn btn-primary">${ICONS.plus} Új tankolás / töltés</button>
      ` : ''}
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Átlagfogyasztás</div>
        <div class="kpi-value">${s.avgConsumption !== null ? fmtNum(s.avgConsumption, 2) : '–'} <span style="font-size:13.5px; color:var(--text-secondary)">${consUnit}</span></div>
        <div class="kpi-foot">Utolsó mért: ${s.lastConsumption !== null ? `${fmtNum(s.lastConsumption, 2)} ${consUnit}` : '–'}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">Üzemanyagköltség / km</div>
        <div class="kpi-value">${s.avgCostPerKm !== null ? `${fmtNum(s.avgCostPerKm, 1)} Ft/km` : '–'}</div>
        <div class="kpi-foot">Átlagár: ${s.avgPricePerUnit !== null ? `${fmtFt(s.avgPricePerUnit)}/${s.defaultUnit}` : '–'}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">Összes üzemanyagköltség</div>
        <div class="kpi-value">${fmtFt(s.totalCost)}</div>
        <div class="kpi-foot">${s.count} alkalommal rögzítve</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-label">Összes mennyiség</div>
        <div class="kpi-value">${fmtNum(s.totalQuantity, 1)} <span style="font-size:14px; color:var(--text-secondary)">${esc(s.defaultUnit)}</span></div>
        <div class="kpi-foot">Követett táv: ${fmtKm(s.totalTrackedKm)}</div>
      </div>
    </div>

    <div class="panel" style="margin-bottom:22px;">
      <div class="panel-head">
        <h3 class="panel-title">Fogyasztás alakulása</h3>
      </div>
      ${renderConsumptionChart(series, consUnit)}
    </div>

    ${logs.length === 0 ? `
      <div class="empty-state">
        <h3>Még nincs rögzített tankolás vagy töltés</h3>
        <p>Rögzíts legalább két teletankolást, és az alkalmazás automatikusan kiszámolja a valós fogyasztást és a Ft/km költséget.</p>
      </div>
    ` : `
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Dátum</th>
              <th class="num-col">Km-óra</th>
              <th class="num-col">Mennyiség</th>
              <th class="num-col">Egységár</th>
              <th class="num-col">Összeg</th>
              <th class="num-col">Fogyasztás</th>
              <th>Állomás / típus</th>
              ${vehicle.permission !== 'viewer' ? '<th class="num-col">Művelet</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${logs.map((l) => `
              <tr>
                <td>
                  <div style="font-weight:600">${fmtDate(l.date)}</div>
                  ${!l.full_tank ? `<span class="badge badge-neutral" style="margin-top:3px">Részleges</span>` : ''}
                </td>
                <td class="num-col">
                  ${fmtKm(l.odometer)}
                  ${l.distance_delta ? `<div style="font-size:11px; color:var(--text-muted)">+${l.distance_delta.toLocaleString('hu-HU')} km</div>` : ''}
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
                    <button class="btn btn-ghost btn-sm" data-edit="${l.id}" title="Szerkesztés">${ICONS.edit}</button>
                    <button class="btn btn-ghost btn-sm" data-del="${l.id}" title="Törlés">${ICONS.trash}</button>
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
      if (!confirm('Biztosan törlöd ezt a tankolási bejegyzést?')) return;
      await api.deleteFuel(vehicle.id, Number(btn.dataset.del));
      toast('Tankolás törölve, fogyasztás újraszámolva.');
      await refreshAll();
    });
  });
}
