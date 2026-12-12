import { api } from '../api.js';
import { t } from '../i18n.js';
import {
  esc,
  fmtFt,
  fmtKm,
  fmtDate,
  todayIso,
  getServiceCategories,
  ICONS
} from '../utils.js';

export function openServiceModal(ctx, existing = null, onSaved = null) {
  const { vehicle, openModal, closeModal, toast } = ctx;
  const isEdit = Boolean(existing);
  const svcCats = getServiceCategories();

  const catOptions = Object.entries(svcCats)
    .map(([k, label]) => `<option value="${k}" ${(existing?.category || 'olajcsere') === k ? 'selected' : ''}>${esc(label)}</option>`)
    .join('');

  const html = `
    <form id="service-form" class="field-grid">
      <div class="field field-full">
        <label for="svc-title">${esc(t('svc_f_title'))}</label>
        <input id="svc-title" name="title" class="input" required value="${esc(existing?.title || '')}">
      </div>
      <div class="field">
        <label for="svc-date">${esc(t('svc_f_date'))}</label>
        <input id="svc-date" name="date" type="date" class="input" required value="${esc(existing?.date || todayIso())}">
      </div>
      <div class="field">
        <label for="svc-odo">${esc(t('svc_f_odo'))}</label>
        <input id="svc-odo" name="odometer" type="number" min="0" class="input mono" required value="${esc(existing?.odometer ?? vehicle.current_odometer)}">
      </div>
      <div class="field">
        <label for="svc-cat">${esc(t('svc_f_cat'))}</label>
        <select id="svc-cat" name="category" class="select">${catOptions}</select>
      </div>
      <div class="field">
        <label for="svc-shop">${esc(t('svc_f_shop'))}</label>
        <input id="svc-shop" name="shop_name" class="input" value="${esc(existing?.shop_name || '')}">
      </div>
      <div class="field">
        <label for="svc-parts">${esc(t('svc_f_parts'))}</label>
        <input id="svc-parts" name="cost_parts" type="number" min="0" class="input mono" value="${esc(existing?.cost_parts ?? 0)}">
      </div>
      <div class="field">
        <label for="svc-labor">${esc(t('svc_f_labor'))}</label>
        <input id="svc-labor" name="cost_labor" type="number" min="0" class="input mono" value="${esc(existing?.cost_labor ?? 0)}">
      </div>
      <div class="field field-full">
        <label for="svc-total">${esc(t('svc_f_total'))}</label>
        <input id="svc-total" name="total_cost" type="number" min="0" class="input mono" value="${isEdit ? esc(existing.total_cost) : ''}">
      </div>
      <div class="field field-full">
        <label for="svc-notes">${esc(t('svc_f_notes'))}</label>
        <textarea id="svc-notes" name="notes" class="textarea">${esc(existing?.notes || '')}</textarea>
      </div>
      <div class="field field-full">
        <label for="svc-files">${esc(t('svc_f_files'))}</label>
        <input id="svc-files" name="files" type="file" multiple accept="image/*,.pdf" class="input">
      </div>
    </form>
  `;

  openModal({
    title: isEdit ? t('svc_modal_edit') : t('svc_modal_new'),
    bodyHtml: html,
    submitLabel: isEdit ? t('svc_modal_save_edit') : t('svc_modal_save_new'),
    onSubmit: async (modalEl) => {
      const form = modalEl.querySelector('#service-form');
      if (!form.reportValidity()) return false;
      const fd = new FormData(form);
      if (isEdit) {
        await api.updateService(vehicle.id, existing.id, fd);
        toast(t('svc_toast_updated'));
      } else {
        await api.createService(vehicle.id, fd);
        toast(t('svc_toast_created'));
      }
      closeModal();
      if (onSaved) await onSaved();
      return true;
    }
  });
}

export async function renderServicesPage(container, ctx) {
  const { vehicle, refreshAll, toast } = ctx;
  const svcCats = getServiceCategories();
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
        const hay = `${r.title} ${r.shop_name} ${r.notes} ${svcCats[r.category] || ''}`.toLowerCase();
        if (!hay.includes(searchQ.toLowerCase())) return false;
      }
      return true;
    });

    const filteredTotal = filtered.reduce((sum, r) => sum + Number(r.total_cost || 0), 0);
    const usedCats = [...new Set(records.map((r) => r.category))];

    container.innerHTML = `
      <div class="section-head">
        <div>
          <h2>${esc(t('svc_title'))}</h2>
          <p class="section-sub">${esc(t('svc_sub', { count: filtered.length }))}<strong class="mono">${fmtFt(filteredTotal)}</strong></p>
        </div>
        ${vehicle.permission !== 'viewer' ? `
          <button id="svc-new-btn" class="btn btn-primary">${ICONS.plus} ${esc(t('svc_new'))}</button>
        ` : ''}
      </div>

      <div class="filter-bar">
        <input id="svc-search" class="input" type="search" placeholder="${esc(t('svc_search_ph'))}" value="${esc(searchQ)}">
        <div class="pill-tabs">
          <button class="pill-tab ${filterCat === 'all' ? 'active' : ''}" data-cat="all">${esc(t('svc_all', { count: records.length }))}</button>
          ${usedCats.map((c) => `
            <button class="pill-tab ${filterCat === c ? 'active' : ''}" data-cat="${esc(c)}">${esc(svcCats[c] || c)}</button>
          `).join('')}
        </div>
      </div>

      ${filtered.length === 0 ? `
        <div class="empty-state">
          <h3>${esc(t('svc_empty_title'))}</h3>
          <p>${esc(t('svc_empty_desc'))}</p>
          ${vehicle.permission !== 'viewer' ? `<button id="svc-empty-add" class="btn btn-primary">${ICONS.plus} ${esc(t('svc_empty_add'))}</button>` : ''}
        </div>
      ` : `
        <div class="record-list">
          ${filtered.map((r) => `
            <article class="record-item">
              <div class="record-main">
                <div class="record-top">
                  <span class="badge badge-neutral">${esc(svcCats[r.category] || r.category)}</span>
                  <span class="record-title">${esc(r.title)}</span>
                </div>
                <div class="record-meta">
                  <span>${fmtDate(r.date)}</span>
                  <span class="mono">${fmtKm(r.odometer)}</span>
                  ${r.shop_name ? `<span>${esc(t('svc_shop'))}: <strong>${esc(r.shop_name)}</strong></span>` : ''}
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
                    <div class="record-cost-sub">${esc(t('svc_parts_labor', { parts: fmtFt(r.cost_parts), labor: fmtFt(r.cost_labor) }))}</div>
                  ` : ''}
                </div>
                ${vehicle.permission !== 'viewer' ? `
                  <div style="display:flex; gap:6px;">
                    <button class="btn btn-secondary btn-sm" data-edit="${r.id}">${ICONS.edit} ${esc(t('edit'))}</button>
                    <button class="btn btn-ghost btn-sm" data-del="${r.id}" title="${esc(t('delete'))}">${ICONS.trash}</button>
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
        if (!confirm(t('svc_confirm_del'))) return;
        await api.deleteService(vehicle.id, Number(btn.dataset.del));
        toast(t('svc_toast_deleted'));
        await refreshAll();
      });
    });
  }

  await load();
}
