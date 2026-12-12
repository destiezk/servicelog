import { api } from '../api.js';
import { t, getLang, getLocale } from '../i18n.js';
import { esc, fmtKm, fmtDate, getReminderCategories, ICONS } from '../utils.js';

function getPresets() {
  if (getLang() === 'en') {
    return [
      { label: 'Technical inspection (2 yr)', title: 'Technical inspection renewal', category: 'muszaki', recurring_months: 24, notify_days_before: 30 },
      { label: 'Annual vignette', title: 'Annual highway e-vignette (D1)', category: 'matrica', recurring_months: 12, notify_days_before: 14 },
      { label: 'Liability insurance', title: 'Liability insurance renewal', category: 'biztositas', recurring_months: 12, notify_days_before: 45 },
      { label: 'CASCO insurance', title: 'CASCO insurance renewal', category: 'casco', recurring_months: 12, notify_days_before: 30 },
      { label: 'Oil change (15k km / 1 yr)', title: 'Engine oil & filter change', category: 'olajcsere', recurring_months: 12, recurring_km: 15000, notify_days_before: 21, notify_km_before: 1000 }
    ];
  }
  return [
    { label: 'Műszaki vizsga (2 év)', title: 'Műszaki vizsga megújítása', category: 'muszaki', recurring_months: 24, notify_days_before: 30 },
    { label: 'Éves e-matrica', title: 'Éves autópálya e-matrica (D1)', category: 'matrica', recurring_months: 12, notify_days_before: 14 },
    { label: 'Kötelező (KGFB)', title: 'Kötelező biztosítás (KGFB) fordulónap', category: 'biztositas', recurring_months: 12, notify_days_before: 45 },
    { label: 'CASCO biztosítás', title: 'CASCO biztosítás megújítás', category: 'casco', recurring_months: 12, notify_days_before: 30 },
    { label: 'Olajcsere (15e km / 1 év)', title: 'Motorolaj és szűrők cseréje', category: 'olajcsere', recurring_months: 12, recurring_km: 15000, notify_days_before: 21, notify_km_before: 1000 }
  ];
}

function openReminderModal(ctx, presetOrExisting = null, isEdit = false, onSaved = null) {
  const { vehicle, openModal, closeModal, toast } = ctx;
  const item = presetOrExisting || {};
  const remCats = getReminderCategories();

  let defaultDate = item.due_date || '';
  if (!isEdit && item.recurring_months && !defaultDate) {
    const d = new Date();
    d.setMonth(d.getMonth() + Number(item.recurring_months));
    defaultDate = d.toISOString().slice(0, 10);
  }
  let defaultOdo = item.due_odometer || '';
  if (!isEdit && item.recurring_km && !defaultOdo && vehicle.current_odometer > 0) {
    defaultOdo = vehicle.current_odometer + Number(item.recurring_km);
  }

  const catOpts = Object.entries(remCats)
    .map(([k, v]) => `<option value="${k}" ${(item.category || 'olajcsere') === k ? 'selected' : ''}>${esc(v)}</option>`)
    .join('');

  const html = `
    <form id="rem-form" class="field-grid">
      <div class="field field-full">
        <label for="rem-title">${esc(t('rem_f_title'))}</label>
        <input id="rem-title" name="title" class="input" required value="${esc(item.title || '')}">
      </div>
      <div class="field">
        <label for="rem-cat">${esc(t('rem_f_cat'))}</label>
        <select id="rem-cat" name="category" class="select">${catOpts}</select>
      </div>
      <div class="field">
        <label for="rem-date">${esc(t('rem_f_date'))}</label>
        <input id="rem-date" name="due_date" type="date" class="input" value="${esc(defaultDate)}">
      </div>
      <div class="field">
        <label for="rem-odo">${esc(t('rem_f_odo'))}</label>
        <input id="rem-odo" name="due_odometer" type="number" min="0" class="input mono" placeholder="${vehicle.current_odometer + 15000}" value="${esc(defaultOdo)}">
      </div>
      <div class="field">
        <label for="rem-rec-m">${esc(t('rem_f_recm'))}</label>
        <input id="rem-rec-m" name="recurring_months" type="number" min="0" class="input mono" value="${esc(item.recurring_months ?? '')}">
      </div>
      <div class="field">
        <label for="rem-rec-km">${esc(t('rem_f_reckm'))}</label>
        <input id="rem-rec-km" name="recurring_km" type="number" min="0" class="input mono" value="${esc(item.recurring_km ?? '')}">
      </div>
      <div class="field">
        <label for="rem-nd">${esc(t('rem_f_nd'))}</label>
        <input id="rem-nd" name="notify_days_before" type="number" min="0" class="input mono" value="${esc(item.notify_days_before ?? 14)}">
      </div>
      <div class="field">
        <label for="rem-nk">${esc(t('rem_f_nk'))}</label>
        <input id="rem-nk" name="notify_km_before" type="number" min="0" class="input mono" value="${esc(item.notify_km_before ?? 1000)}">
      </div>
      <div class="field field-full">
        <label for="rem-notes">${esc(t('rem_f_notes'))}</label>
        <textarea id="rem-notes" name="notes" class="textarea">${esc(item.notes || '')}</textarea>
      </div>
    </form>
  `;

  openModal({
    title: isEdit ? t('rem_modal_edit') : t('rem_modal_new'),
    bodyHtml: html,
    submitLabel: isEdit ? t('save') : t('rem_modal_add'),
    onSubmit: async (modalEl) => {
      const form = modalEl.querySelector('#rem-form');
      if (!form.reportValidity()) return false;
      const fd = new FormData(form);
      const body = {
        title: fd.get('title'),
        category: fd.get('category'),
        due_date: fd.get('due_date') || null,
        due_odometer: fd.get('due_odometer') ? Number(fd.get('due_odometer')) : null,
        recurring_months: fd.get('recurring_months') ? Number(fd.get('recurring_months')) : null,
        recurring_km: fd.get('recurring_km') ? Number(fd.get('recurring_km')) : null,
        notify_days_before: Number(fd.get('notify_days_before') || 14),
        notify_km_before: Number(fd.get('notify_km_before') || 1000),
        notes: fd.get('notes')
      };
      if (isEdit) {
        await api.updateReminder(vehicle.id, item.id, body);
        toast(t('rem_toast_updated'));
      } else {
        await api.createReminder(vehicle.id, body);
        toast(t('rem_toast_created'));
      }
      closeModal();
      if (onSaved) await onSaved();
      return true;
    }
  });
}

export async function renderRemindersPage(container, ctx) {
  const { vehicle, refreshAll, toast } = ctx;
  const remCats = getReminderCategories();
  const presets = getPresets();
  const loc = getLocale();
  container.innerHTML = `<div class="boot-loader" style="min-height:240px"><div class="boot-spinner"></div></div>`;

  const data = await api.getReminders(vehicle.id);
  const all = data.reminders || [];
  const active = all.filter((r) => r.status === 'active');
  const completed = all.filter((r) => r.status !== 'active');

  const renderCard = (r) => {
    const cls = r.status !== 'active' ? 'is-done' : (r.urgency === 'overdue' ? 'is-overdue' : r.urgency === 'upcoming' ? 'is-upcoming' : 'is-ok');
    const badgeCls = r.status !== 'active' ? 'badge-neutral' : (r.urgency === 'overdue' ? 'badge-danger' : r.urgency === 'upcoming' ? 'badge-warn' : 'badge-ok');

    const statusBits = [];
    if (r.status !== 'active') {
      statusBits.push(t('rem_done'));
    } else {
      if (r.days_left !== null) {
        statusBits.push(r.days_left < 0 ? t('days_overdue', { n: Math.abs(r.days_left) }) : r.days_left === 0 ? t('due_today') : t('days_left_in', { n: r.days_left }));
      }
      if (r.km_left !== null) {
        statusBits.push(r.km_left <= 0 ? t('km_overdue', { n: Math.abs(r.km_left).toLocaleString(loc) }) : t('km_left_in', { n: r.km_left.toLocaleString(loc) }));
      }
    }

    return `
      <div class="reminder-card ${cls}">
        <div style="min-width:0; flex:1">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:4px;">
            <span class="badge badge-neutral">${esc(remCats[r.category] || r.category)}</span>
            <strong style="font-size:15px">${esc(r.title)}</strong>
            <span class="badge ${badgeCls} mono">${esc(statusBits.join(' · '))}</span>
          </div>
          <div class="record-meta">
            ${r.due_date ? `<span>${esc(t('rem_date'))}: <strong>${fmtDate(r.due_date)}</strong></span>` : ''}
            ${r.due_odometer ? `<span>${esc(t('rem_km_limit'))}: <strong class="mono">${fmtKm(r.due_odometer)}</strong></span>` : ''}
            ${(r.recurring_months || r.recurring_km) ? `
              <span>${esc(t('rem_repeats'))}: ${r.recurring_months ? `${r.recurring_months} ${esc(t('rem_months'))}` : ''}${r.recurring_months && r.recurring_km ? ' / ' : ''}${r.recurring_km ? `${r.recurring_km.toLocaleString(loc)} km` : ''}</span>
            ` : ''}
          </div>
          ${r.notes ? `<p class="record-notes">${esc(r.notes)}</p>` : ''}
        </div>
        ${vehicle.permission !== 'viewer' ? `
          <div style="display:flex; gap:6px; flex-shrink:0; flex-wrap:wrap;">
            ${r.status === 'active' ? `
              <button class="btn btn-primary btn-sm" data-complete="${r.id}">${ICONS.check} ${esc(t('rem_done'))}</button>
              <button class="btn btn-secondary btn-sm" data-edit="${r.id}">${ICONS.edit}</button>
            ` : ''}
            <button class="btn btn-ghost btn-sm" data-del="${r.id}" title="${esc(t('delete'))}">${ICONS.trash}</button>
          </div>
        ` : ''}
      </div>
    `;
  };

  container.innerHTML = `
    <div class="section-head">
      <div>
        <h2>${esc(t('rem_title'))}</h2>
        <p class="section-sub">${esc(t('rem_sub'))}<strong class="mono">${fmtKm(vehicle.current_odometer)}</strong></p>
      </div>
      ${vehicle.permission !== 'viewer' ? `
        <button id="rem-new-btn" class="btn btn-primary">${ICONS.plus} ${esc(t('rem_new'))}</button>
      ` : ''}
    </div>

    ${vehicle.permission !== 'viewer' ? `
      <div class="panel" style="margin-bottom:18px; padding:14px 16px;">
        <div style="font-size:12px; font-weight:700; color:var(--text-muted); text-transform:uppercase; letter-spacing:0.05em; margin-bottom:9px;">
          ${esc(t('rem_presets_title'))}
        </div>
        <div class="preset-row" style="margin-bottom:0">
          ${presets.map((p, idx) => `
            <button class="btn btn-secondary btn-sm" data-preset="${idx}">+ ${esc(p.label)}</button>
          `).join('')}
        </div>
      </div>
    ` : ''}

    ${active.length === 0 ? `
      <div class="empty-state">
        <h3>${esc(t('rem_empty_title'))}</h3>
        <p>${esc(t('rem_empty_desc'))}</p>
      </div>
    ` : `
      <div class="record-list" style="margin-bottom:24px;">
        ${active.map(renderCard).join('')}
      </div>
    `}

    ${completed.length > 0 ? `
      <h3 style="font-size:14px; color:var(--text-muted); margin: 22px 0 10px;">${esc(t('rem_completed_title', { count: completed.length }))}</h3>
      <div class="record-list">
        ${completed.map(renderCard).join('')}
      </div>
    ` : ''}
  `;

  container.querySelector('#rem-new-btn')?.addEventListener('click', () => {
    openReminderModal(ctx, null, false, refreshAll);
  });

  container.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = presets[Number(btn.dataset.preset)];
      openReminderModal(ctx, preset, false, refreshAll);
    });
  });

  container.querySelectorAll('[data-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = all.find((x) => x.id === Number(btn.dataset.edit));
      if (r) openReminderModal(ctx, r, true, refreshAll);
    });
  });

  container.querySelectorAll('[data-complete]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const res = await api.completeReminder(vehicle.id, Number(btn.dataset.complete), {
        odometer: vehicle.current_odometer
      });
      toast(res.nextReminder ? t('rem_toast_done_next') : t('rem_toast_done'));
      await refreshAll();
    });
  });

  container.querySelectorAll('[data-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm(t('rem_confirm_del'))) return;
      await api.deleteReminder(vehicle.id, Number(btn.dataset.del));
      toast(t('rem_toast_deleted'));
      await refreshAll();
    });
  });
}
