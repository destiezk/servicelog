import { api } from '../api.js';
import {
  esc,
  fmtFt,
  fmtKm,
  fmtDate,
  todayIso,
  SERVICE_CATEGORIES,
  ICONS
} from '../utils.js';

export function openServiceModal(ctx, existing = null, onSaved = null) {
  const { vehicle, openModal, closeModal, toast } = ctx;
  const isEdit = Boolean(existing);

  const catOptions = Object.entries(SERVICE_CATEGORIES)
    .map(([k, label]) => `<option value="${k}" ${(existing?.category || 'olajcsere') === k ? 'selected' : ''}>${esc(label)}</option>`)
    .join('');

  const html = `
    <form id="service-form" class="field-grid">
      <div class="field field-full">
        <label for="svc-title">Elvégzett munka / megnevezés *</label>
        <input id="svc-title" name="title" class="input" required placeholder="pl. Olajcsere + szűrőszett (5W-30)" value="${esc(existing?.title || '')}">
      </div>

      <div class="field">
        <label for="svc-date">Dátum *</label>
        <input id="svc-date" name="date" type="date" class="input" required value="${esc(existing?.date || todayIso())}">
      </div>

      <div class="field">
        <label for="svc-odo">Km-óra állás *</label>
        <input id="svc-odo" name="odometer" type="number" min="0" class="input mono" required value="${esc(existing?.odometer ?? vehicle.current_odometer)}">
      </div>

      <div class="field">
        <label for="svc-cat">Kategória</label>
        <select id="svc-cat" name="category" class="select">${catOptions}</select>
      </div>

      <div class="field">
        <label for="svc-shop">Szerviz / műhely / eladó</label>
        <input id="svc-shop" name="shop_name" class="input" placeholder="pl. Kovács Autószerviz Kft." value="${esc(existing?.shop_name || '')}">
      </div>

      <div class="field">
        <label for="svc-parts">Alkatrészköltség (Ft)</label>
        <input id="svc-parts" name="cost_parts" type="number" min="0" class="input mono" value="${esc(existing?.cost_parts ?? 0)}">
      </div>

      <div class="field">
        <label for="svc-labor">Munkadíj (Ft)</label>
        <input id="svc-labor" name="cost_labor" type="number" min="0" class="input mono" value="${esc(existing?.cost_labor ?? 0)}">
      </div>

      <div class="field field-full">
        <label for="svc-total">Végösszeg (Ft) – üresen hagyva automatikusan összeadódik</label>
        <input id="svc-total" name="total_cost" type="number" min="0" class="input mono" placeholder="Alkatrész + Munkadíj" value="${isEdit ? esc(existing.total_cost) : ''}">
      </div>

      <div class="field field-full">
        <label for="svc-notes">Részletek, cikkszámok, megjegyzés</label>
        <textarea id="svc-notes" name="notes" class="textarea" placeholder="pl. Castrol Edge 5W-30 5L, Mann szűrők, garancia…">${esc(existing?.notes || '')}</textarea>
      </div>

      <div class="field field-full">
        <label for="svc-files">Számlák, munkalapok, fotók csatolása (JPG, PNG, WEBP, PDF)</label>
        <input id="svc-files" name="files" type="file" multiple accept="image/*,.pdf" class="input">
      </div>
    </form>
  `;

  openModal({
    title: isEdit ? 'Szervizbejegyzés szerkesztése' : 'Új szervizbejegyzés rögzítése',
    bodyHtml: html,
    submitLabel: isEdit ? 'Módosítások mentése' : 'Szerviz mentése',
    onSubmit: async (modalEl) => {
      const form = modalEl.querySelector('#service-form');
      if (!form.reportValidity()) return false;
      const fd = new FormData(form);
      if (isEdit) {
        await api.updateService(vehicle.id, existing.id, fd);
        toast('Szervizbejegyzés frissítve.');
      } else {
        await api.createService(vehicle.id, fd);
        toast('Új szervizbejegyzés mentve.');
      }
      closeModal();
      if (onSaved) await onSaved();
      return true;
    }
  });
}

export async function renderServicesPage(container, ctx) {
  const { vehicle, refreshAll, toast } = ctx;
  let records = [];
  let filterCat = 'all';
  let searchQ = '';

  async function load() {
    container.innerHTML = `<div class="boot-loader" style="min-height:240px"><div class="boot-spinner"></div></div>`;
    const data = await api.getServices(vehicle.id);
    records = data.records || [];
    draw();
  }

  function draw() {
    const filtered = records.filter((r) => {
      if (filterCat !== 'all' && r.category !== filterCat) return false;
      if (searchQ) {
        const hay = `${r.title} ${r.shop_name} ${r.notes} ${SERVICE_CATEGORIES[r.category] || ''}`.toLowerCase();
        if (!hay.includes(searchQ.toLowerCase())) return false;
      }
      return true;
    });

    const filteredTotal = filtered.reduce((sum, r) => sum + Number(r.total_cost || 0), 0);
    const usedCats = [...new Set(records.map((r) => r.category))];

    container.innerHTML = `
      <div class="section-head">
        <div>
          <h2>Szerviz- és alkatrésznapló</h2>
          <p class="section-sub">${filtered.length} bejegyzés · Szűrt összeg: <strong class="mono">${fmtFt(filteredTotal)}</strong></p>
        </div>
        ${vehicle.permission !== 'viewer' ? `
          <button id="svc-new-btn" class="btn btn-primary">${ICONS.plus} Új szerviz rögzítése</button>
        ` : ''}
      </div>

      <div class="filter-bar">
        <input id="svc-search" class="input" type="search" placeholder="Keresés munka, műhely vagy cikkszám szerint…" value="${esc(searchQ)}">
        <div class="pill-tabs">
          <button class="pill-tab ${filterCat === 'all' ? 'active' : ''}" data-cat="all">Összes (${records.length})</button>
          ${usedCats.map((c) => `
            <button class="pill-tab ${filterCat === c ? 'active' : ''}" data-cat="${esc(c)}">${esc(SERVICE_CATEGORIES[c] || c)}</button>
          `).join('')}
        </div>
      </div>

      ${filtered.length === 0 ? `
        <div class="empty-state">
          <h3>Nincs megjeleníthető szervizbejegyzés</h3>
          <p>Rögzítsd az első olajcserét, fékjavítást vagy műszaki vizsgát, és csatold hozzá a számlát vagy fotót.</p>
          ${vehicle.permission !== 'viewer' ? `<button id="svc-empty-add" class="btn btn-primary">${ICONS.plus} Első szerviz rögzítése</button>` : ''}
        </div>
      ` : `
        <div class="record-list">
          ${filtered.map((r) => `
            <article class="record-item">
              <div class="record-main">
                <div class="record-top">
                  <span class="badge badge-neutral">${esc(SERVICE_CATEGORIES[r.category] || r.category)}</span>
                  <span class="record-title">${esc(r.title)}</span>
                </div>
                <div class="record-meta">
                  <span>${fmtDate(r.date)}</span>
                  <span class="mono">${fmtKm(r.odometer)}</span>
                  ${r.shop_name ? `<span>Műhely: <strong>${esc(r.shop_name)}</strong></span>` : ''}
                </div>
                ${r.notes ? `<p class="record-notes">${esc(r.notes)}</p>` : ''}
                ${r.attachments && r.attachments.length > 0 ? `
                  <div class="attachment-row">
                    ${r.attachments.map((a) => `
                      <a class="attachment-chip" href="/api/attachments/${a.id}/file" target="_blank" rel="noopener">
                        ${ICONS.paperclip}
                        <span>${esc(a.original_name)}</span>
                      </a>
                    `).join('')}
                  </div>
                ` : ''}
              </div>
              <div class="record-right">
                <div>
                  <div class="record-cost">${fmtFt(r.total_cost)}</div>
                  ${(r.cost_parts || r.cost_labor) ? `
                    <div class="record-cost-sub">Alkatrész: ${fmtFt(r.cost_parts)} · Munka: ${fmtFt(r.cost_labor)}</div>
                  ` : ''}
                </div>
                ${vehicle.permission !== 'viewer' ? `
                  <div style="display:flex; gap:6px;">
                    <button class="btn btn-secondary btn-sm" data-edit="${r.id}">${ICONS.edit} Szerkesztés</button>
                    <button class="btn btn-ghost btn-sm" data-del="${r.id}" title="Törlés">${ICONS.trash}</button>
                  </div>
                ` : ''}
              </div>
            </article>
          `).join('')}
        </div>
      `}
    `;

    const onAdd = () => openServiceModal(ctx, null, async () => { await refreshAll(); });
    container.querySelector('#svc-new-btn')?.addEventListener('click', onAdd);
    container.querySelector('#svc-empty-add')?.addEventListener('click', onAdd);

    container.querySelector('#svc-search')?.addEventListener('input', (e) => {
      searchQ = e.target.value;
      draw();
      const el = container.querySelector('#svc-search');
      if (el) { el.focus(); el.setSelectionRange(searchQ.length, searchQ.length); }
    });

    container.querySelectorAll('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        filterCat = btn.dataset.cat;
        draw();
      });
    });

    container.querySelectorAll('[data-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rec = records.find((r) => r.id === Number(btn.dataset.edit));
        if (rec) openServiceModal(ctx, rec, async () => { await refreshAll(); });
      });
    });

    container.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Biztosan törlöd ezt a szervizbejegyzést és a csatolt fájljait?')) return;
        await api.deleteService(vehicle.id, Number(btn.dataset.del));
        toast('Szervizbejegyzés törölve.');
        await refreshAll();
      });
    });
  }

  await load();
}
