import { api } from '../api.js';
import {
  esc,
  fmtKm,
  fmtDate,
  REMINDER_CATEGORIES,
  ICONS
} from '../utils.js';

const HU_PRESETS = [
  { label: 'Műszaki vizsga (2 év)', title: 'Műszaki vizsga megújítása', category: 'muszaki', recurring_months: 24, notify_days_before: 30 },
  { label: 'Éves e-matrica', title: 'Éves autópálya e-matrica (D1)', category: 'matrica', recurring_months: 12, notify_days_before: 14 },
  { label: 'Kötelező (KGFB)', title: 'Kötelező biztosítás (KGFB) fordulónap', category: 'biztositas', recurring_months: 12, notify_days_before: 45 },
  { label: 'CASCO biztosítás', title: 'CASCO biztosítás megújítás', category: 'casco', recurring_months: 12, notify_days_before: 30 },
  { label: 'Olajcsere (15e km / 1 év)', title: 'Motorolaj és szűrők cseréje', category: 'olajcsere', recurring_months: 12, recurring_km: 15000, notify_days_before: 21, notify_km_before: 1000 }
];

function openReminderModal(ctx, presetOrExisting = null, isEdit = false, onSaved = null) {
  const { vehicle, openModal, closeModal, toast } = ctx;
  const item = presetOrExisting || {};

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

  const catOpts = Object.entries(REMINDER_CATEGORIES)
    .map(([k, v]) => `<option value="${k}" ${(item.category || 'olajcsere') === k ? 'selected' : ''}>${esc(v)}</option>`)
    .join('');

  const html = `
    <form id="rem-form" class="field-grid">
      <div class="field field-full">
        <label for="rem-title">Emlékeztető megnevezése *</label>
        <input id="rem-title" name="title" class="input" required placeholder="pl. Műszaki vizsga vagy Olajcsere" value="${esc(item.title || '')}">
      </div>

      <div class="field">
        <label for="rem-cat">Kategória</label>
        <select id="rem-cat" name="category" class="select">${catOpts}</select>
      </div>

      <div class="field">
        <label for="rem-date">Határidő dátuma</label>
        <input id="rem-date" name="due_date" type="date" class="input" value="${esc(defaultDate)}">
      </div>

      <div class="field">
        <label for="rem-odo">Határidő km-óra állás</label>
        <input id="rem-odo" name="due_odometer" type="number" min="0" class="input mono" placeholder="pl. ${vehicle.current_odometer + 15000}" value="${esc(defaultOdo)}">
      </div>

      <div class="field">
        <label for="rem-rec-m">Ismétlődés (hónap)</label>
        <input id="rem-rec-m" name="recurring_months" type="number" min="0" class="input mono" placeholder="pl. 12 vagy 24" value="${esc(item.recurring_months ?? '')}">
      </div>

      <div class="field">
        <label for="rem-rec-km">Ismétlődés (km)</label>
        <input id="rem-rec-km" name="recurring_km" type="number" min="0" class="input mono" placeholder="pl. 15000" value="${esc(item.recurring_km ?? '')}">
      </div>

      <div class="field">
        <label for="rem-nd">Értesítés előtte (nap)</label>
        <input id="rem-nd" name="notify_days_before" type="number" min="0" class="input mono" value="${esc(item.notify_days_before ?? 14)}">
      </div>

      <div class="field">
        <label for="rem-nk">Értesítés előtte (km)</label>
        <input id="rem-nk" name="notify_km_before" type="number" min="0" class="input mono" value="${esc(item.notify_km_before ?? 1000)}">
      </div>

      <div class="field field-full">
        <label for="rem-notes">Megjegyzés</label>
        <textarea id="rem-notes" name="notes" class="textarea" placeholder="pl. Szükséges okmányok, olaj specifikáció…">${esc(item.notes || '')}</textarea>
      </div>
    </form>
  `;

  openModal({
    title: isEdit ? 'Emlékeztető szerkesztése' : 'Új emlékeztető létrehozása',
    bodyHtml: html,
    submitLabel: isEdit ? 'Mentés' : 'Emlékeztető hozzáadása',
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
        toast('Emlékeztető frissítve.');
      } else {
        await api.createReminder(vehicle.id, body);
        toast('Új emlékeztető mentve.');
      }
      closeModal();
      if (onSaved) await onSaved();
      return true;
    }
  });
}

export async function renderRemindersPage(container, ctx) {
  const { vehicle, refreshAll, toast } = ctx;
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
      statusBits.push('Elvégezve');
    } else {
      if (r.days_left !== null) {
        statusBits.push(r.days_left < 0 ? `${Math.abs(r.days_left)} napja lejárt` : r.days_left === 0 ? 'Ma esedékes' : `${r.days_left} nap múlva`);
      }
      if (r.km_left !== null) {
        statusBits.push(r.km_left <= 0 ? `${Math.abs(r.km_left).toLocaleString('hu-HU')} km túllépés` : `${r.km_left.toLocaleString('hu-HU')} km múlva`);
      }
    }

    return `
      <div class="reminder-card ${cls}">
        <div style="min-width:0; flex:1">
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:4px;">
            <span class="badge badge-neutral">${esc(REMINDER_CATEGORIES[r.category] || r.category)}</span>
            <strong style="font-size:15px">${esc(r.title)}</strong>
            <span class="badge ${badgeCls} mono">${esc(statusBits.join(' · '))}</span>
          </div>
          <div class="record-meta">
            ${r.due_date ? `<span>Dátum: <strong>${fmtDate(r.due_date)}</strong></span>` : ''}
            ${r.due_odometer ? `<span>Km határ: <strong class="mono">${fmtKm(r.due_odometer)}</strong></span>` : ''}
            ${(r.recurring_months || r.recurring_km) ? `
              <span>Ismétlődik: ${r.recurring_months ? `${r.recurring_months} hó` : ''}${r.recurring_months && r.recurring_km ? ' / ' : ''}${r.recurring_km ? `${r.recurring_km.toLocaleString('hu-HU')} km` : ''}</span>
            ` : ''}
          </div>
          ${r.notes ? `<p class="record-notes">${esc(r.notes)}</p>` : ''}
        </div>
        ${vehicle.permission !== 'viewer' ? `
          <div style="display:flex; gap:6px; flex-shrink:0; flex-wrap:wrap;">
            ${r.status === 'active' ? `
              <button class="btn btn-primary btn-sm" data-complete="${r.id}">${ICONS.check} Elvégezve</button>
              <button class="btn btn-secondary btn-sm" data-edit="${r.id}">${ICONS.edit}</button>
            ` : ''}
            <button class="btn btn-ghost btn-sm" data-del="${r.id}" title="Törlés">${ICONS.trash}</button>
          </div>
        ` : ''}
      </div>
    `;
  };

  container.innerHTML = `
    <div class="section-head">
      <div>
        <h2>Emlékeztetők és határidők</h2>
        <p class="section-sub">Műszaki vizsga, e-matrica, biztosítások és km-alapú karbantartások. Aktuális óraállás: <strong class="mono">${fmtKm(vehicle.current_odometer)}</strong></p>
      </div>
      ${vehicle.permission !== 'viewer' ? `
        <button id="rem-new-btn" class="btn btn-primary">${ICONS.plus} Új emlékeztető</button>
      ` : ''}
    </div>

    ${vehicle.permission !== 'viewer' ? `
      <div class="panel" style="margin-bottom:18px; padding:14px 16px;">
        <div style="font-size:12px; font-weight:700; color:var(--text-muted); text-transform:uppercase; letter-spacing:0.05em; margin-bottom:9px;">
          Gyors magyar sablonok (1 kattintás)
        </div>
        <div class="preset-row" style="margin-bottom:0">
          ${HU_PRESETS.map((p, idx) => `
            <button class="btn btn-secondary btn-sm" data-preset="${idx}">+ ${esc(p.label)}</button>
          `).join('')}
        </div>
      </div>
    ` : ''}

    ${active.length === 0 ? `
      <div class="empty-state">
        <h3>Nincs aktív emlékeztető</h3>
        <p>Válassz a fenti magyar sablonok közül (pl. Műszaki vizsga, e-matrica, olajcsere), hogy soha ne maradj le egyetlen határidőről sem.</p>
      </div>
    ` : `
      <div class="record-list" style="margin-bottom:24px;">
        ${active.map(renderCard).join('')}
      </div>
    `}

    ${completed.length > 0 ? `
      <h3 style="font-size:14px; color:var(--text-muted); margin: 22px 0 10px;">Elvégzett emlékeztetők (${completed.length})</h3>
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
      const preset = HU_PRESETS[Number(btn.dataset.preset)];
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
      toast(res.nextReminder ? 'Elvégezve! A következő ismétlődő határidő automatikusan létrejött.' : 'Emlékeztető elvégzettként megjelölve.');
      await refreshAll();
    });
  });

  container.querySelectorAll('[data-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Biztosan törlöd ezt az emlékeztetőt?')) return;
      await api.deleteReminder(vehicle.id, Number(btn.dataset.del));
      toast('Emlékeztető törölve.');
      await refreshAll();
    });
  });
}
