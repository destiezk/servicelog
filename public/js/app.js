import { api } from './api.js';
import { t, getLang, toggleLang } from './i18n.js';
import {
  esc,
  fmtKm,
  getFuelTypes,
  getVehicleTypes,
  ICONS,
  renderLicensePlate
} from './utils.js';
import { renderAuthScreen } from './views/auth.js';
import { renderOverviewPage } from './views/overview.js';
import { renderTelemetryPage } from './views/telemetry.js';
import { renderServicesPage, openServiceModal } from './views/services.js';
import { renderFuelPage, openFuelModal } from './views/fuel.js';
import { renderRemindersPage } from './views/reminders.js';
import { renderSalesSheetPage, renderPublicSharePage } from './views/sales.js';
import { renderSettingsPage } from './views/settings.js';

const appRoot = document.getElementById('app');
const modalRoot = document.getElementById('modal-root');
const toastRoot = document.getElementById('toast-root');

const state = {
  user: null,
  appUrl: window.location.origin,
  vehicles: [],
  activeVehicleId: Number(localStorage.getItem('sz_vehicle_id')) || null,
  page: 'overview'
};

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('sz_theme', theme);
}
function getTheme() {
  return localStorage.getItem('sz_theme') || 'light';
}
function toggleTheme() {
  applyTheme(getTheme() === 'dark' ? 'light' : 'dark');
}
applyTheme(getTheme());

function toast(message, isError = false) {
  const el = document.createElement('div');
  el.className = `toast ${isError ? 'error' : ''}`;
  el.textContent = message;
  toastRoot.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, 3200);
}

function closeModal() {
  modalRoot.innerHTML = '';
}

function openModal({ title, bodyHtml, submitLabel = t('save'), onOpen = null, onSubmit = null }) {
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="active-modal-bg">
      <div class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="modal-title-h">
        <div class="modal-header">
          <h3 id="modal-title-h">${esc(title)}</h3>
          <button type="button" class="btn btn-ghost btn-icon" id="modal-close-x" aria-label="${esc(t('close'))}">✕</button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="modal-cancel-btn">${esc(t('cancel'))}</button>
          <button type="button" class="btn btn-primary" id="modal-submit-btn">${esc(submitLabel)}</button>
        </div>
      </div>
    </div>
  `;

  const dialog = modalRoot.querySelector('.modal-dialog');
  modalRoot.querySelector('#modal-close-x')?.addEventListener('click', closeModal);
  modalRoot.querySelector('#modal-cancel-btn')?.addEventListener('click', closeModal);
  modalRoot.querySelector('#active-modal-bg')?.addEventListener('click', (e) => {
    if (e.target.id === 'active-modal-bg') closeModal();
  });

  if (onOpen) onOpen(dialog);

  const submitBtn = modalRoot.querySelector('#modal-submit-btn');
  submitBtn?.addEventListener('click', async () => {
    if (!onSubmit) {
      closeModal();
      return;
    }
    submitBtn.disabled = true;
    try {
      const ok = await onSubmit(dialog);
      if (ok === false) submitBtn.disabled = false;
    } catch (err) {
      toast(err.message, true);
      submitBtn.disabled = false;
    }
  });
}

function getActiveVehicle() {
  if (!state.vehicles.length) return null;
  const found = state.vehicles.find((v) => v.id === state.activeVehicleId);
  if (found) return found;
  state.activeVehicleId = state.vehicles[0].id;
  localStorage.setItem('sz_vehicle_id', String(state.activeVehicleId));
  return state.vehicles[0];
}

function openVehicleModal(existing = null) {
  const isEdit = Boolean(existing);
  const fuelTypes = getFuelTypes();
  const vehicleTypes = getVehicleTypes();
  const fuelOpts = Object.entries(fuelTypes)
    .map(([k, v]) => `<option value="${k}" ${(existing?.fuel_type || 'benzin') === k ? 'selected' : ''}>${esc(v)}</option>`)
    .join('');
  const typeOpts = Object.entries(vehicleTypes)
    .map(([k, v]) => `<option value="${k}" ${(existing?.vehicle_type || 'auto') === k ? 'selected' : ''}>${esc(v)}</option>`)
    .join('');

  const html = `
    <form id="vehicle-form" class="field-grid">
      <div class="field">
        <label for="v-make">${esc(t('v_make'))}</label>
        <input id="v-make" name="make" class="input" required placeholder="Škoda / VW / Honda" value="${esc(existing?.make || '')}">
      </div>
      <div class="field">
        <label for="v-model">${esc(t('v_model'))}</label>
        <input id="v-model" name="model" class="input" required placeholder="Passat B8 GTE" value="${esc(existing?.model || '')}">
      </div>
      <div class="field">
        <label for="v-name">${esc(t('v_name'))}</label>
        <input id="v-name" name="name" class="input" value="${esc(existing?.name || '')}">
      </div>
      <div class="field">
        <label for="v-plate">${esc(t('v_plate'))}</label>
        <input id="v-plate" name="license_plate" class="input mono" value="${esc(existing?.license_plate || '')}">
      </div>
      <div class="field">
        <label for="v-year">${esc(t('v_year'))}</label>
        <input id="v-year" name="year" type="number" min="1950" max="2035" class="input mono" value="${esc(existing?.year || '')}">
      </div>
      <div class="field">
        <label for="v-odo">${esc(t('v_odo'))}</label>
        <input id="v-odo" name="current_odometer" type="number" min="0" class="input mono" value="${esc(existing?.current_odometer ?? 0)}">
      </div>
      <div class="field">
        <label for="v-fuel">${esc(t('v_fuel'))}</label>
        <select id="v-fuel" name="fuel_type" class="select">${fuelOpts}</select>
      </div>
      <div class="field">
        <label for="v-type">${esc(t('v_type'))}</label>
        <select id="v-type" name="vehicle_type" class="select">${typeOpts}</select>
      </div>
      <div class="field">
        <label for="v-engine">${esc(t('v_engine'))}</label>
        <input id="v-engine" name="engine_code" class="input" value="${esc(existing?.engine_code || '')}">
      </div>
      <div class="field">
        <label for="v-color">${esc(t('v_color'))}</label>
        <input id="v-color" name="color" class="input" value="${esc(existing?.color || '')}">
      </div>
      <div class="field field-full">
        <label for="v-vin">${esc(t('v_vin'))}</label>
        <input id="v-vin" name="vin" class="input mono" placeholder="${esc(t('v_vin_ph'))}" value="${esc(existing?.vin || '')}">
      </div>
      <div class="field field-full">
        <label for="v-notes">${esc(t('v_notes'))}</label>
        <textarea id="v-notes" name="notes" class="textarea">${esc(existing?.notes || '')}</textarea>
      </div>
    </form>
  `;

  openModal({
    title: isEdit ? t('v_modal_edit') : t('v_modal_new'),
    bodyHtml: html,
    submitLabel: isEdit ? t('save') : t('v_modal_create'),
    onSubmit: async (modalEl) => {
      const form = modalEl.querySelector('#vehicle-form');
      if (!form.reportValidity()) return false;
      const fd = new FormData(form);
      const body = {
        make: fd.get('make'),
        model: fd.get('model'),
        name: fd.get('name') || `${fd.get('make')} ${fd.get('model')}`,
        license_plate: fd.get('license_plate'),
        year: fd.get('year') ? Number(fd.get('year')) : null,
        current_odometer: Number(fd.get('current_odometer') || 0),
        fuel_type: fd.get('fuel_type'),
        vehicle_type: fd.get('vehicle_type'),
        engine_code: fd.get('engine_code'),
        color: fd.get('color'),
        vin: fd.get('vin'),
        notes: fd.get('notes')
      };
      if (isEdit) {
        await api.updateVehicle(existing.id, body);
        toast(t('v_toast_updated'));
      } else {
        const res = await api.createVehicle(body);
        state.activeVehicleId = res.vehicle.id;
        localStorage.setItem('sz_vehicle_id', String(res.vehicle.id));
        toast(t('v_toast_created'));
      }
      closeModal();
      await refreshAll();
      return true;
    }
  });
}

function openQuickOdometerModal(vehicle) {
  openModal({
    title: t('odo_modal_title'),
    bodyHtml: `
      <form id="odo-form" class="field">
        <label for="quick-odo">${esc(t('odo_modal_label', { name: vehicle.name }))}</label>
        <input id="quick-odo" name="current_odometer" type="number" min="0" required class="input mono" style="font-size:18px; padding:12px" value="${vehicle.current_odometer}">
      </form>
    `,
    submitLabel: t('odo_modal_submit'),
    onSubmit: async (modalEl) => {
      const form = modalEl.querySelector('#odo-form');
      if (!form.reportValidity()) return false;
      const val = Number(new FormData(form).get('current_odometer'));
      await api.updateOdometer(vehicle.id, val);
      toast(t('odo_toast_updated'));
      closeModal();
      await refreshAll();
      return true;
    }
  });
}

function getNavItems() {
  return [
    { id: 'overview', label: t('nav_overview'), short: t('nav_overview'), icon: ICONS.overview },
    { id: 'telemetry', label: t('nav_telemetry'), short: t('nav_telemetry_short'), icon: ICONS.activity },
    { id: 'services', label: t('nav_services'), short: t('nav_services_short'), icon: ICONS.wrench },
    { id: 'fuel', label: t('nav_fuel'), short: t('nav_fuel_short'), icon: ICONS.fuel },
    { id: 'reminders', label: t('nav_reminders'), short: t('nav_reminders_short'), icon: ICONS.bell },
    { id: 'sales', label: t('nav_sales'), short: t('nav_sales_short'), icon: ICONS.file },
    { id: 'settings', label: t('nav_settings'), short: t('nav_settings_short'), icon: ICONS.settings }
  ];
}

async function renderAppShell() {
  const vehicle = getActiveVehicle();
  const navItems = getNavItems();
  const fuelTypes = getFuelTypes();
  const langLabel = getLang() === 'hu' ? 'EN' : 'HU';

  const vehicleOptions = state.vehicles
    .map((v) => `<option value="${v.id}" ${vehicle && v.id === vehicle.id ? 'selected' : ''}>${esc(v.name)}${v.license_plate ? ` (${esc(v.license_plate)})` : ''}</option>`)
    .join('');

  appRoot.innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <div class="brand-bar">
          <div class="brand-mark"><img src="/icon.svg" alt="SzervizNapló"></div>
          <div>
            <div class="brand-title">SzervizNapló</div>
            <div class="brand-sub">${esc(window.location.host || 'szerviz.example.com')}</div>
          </div>
        </div>

        <div class="vehicle-switcher">
          <div class="vehicle-select-label">
            <span>${esc(t('active_vehicle'))}</span>
            <button id="side-add-vehicle" class="btn btn-ghost btn-sm" style="padding:2px 6px; font-size:11.5px">${esc(t('new_btn_short'))}</button>
          </div>
          ${state.vehicles.length > 0 ? `
            <select id="vehicle-select-desktop" class="vehicle-select">${vehicleOptions}</select>
          ` : `
            <button id="side-empty-add" class="btn btn-primary" style="width:100%">${esc(t('add_vehicle_btn'))}</button>
          `}
        </div>

        <nav class="nav-list" aria-label="Navigation">
          ${navItems.map((item) => {
            let badge = '';
            if (item.id === 'reminders' && vehicle?.urgent_reminders > 0) {
              badge = `<span class="nav-badge">${vehicle.urgent_reminders}</span>`;
            }
            return `
              <button class="nav-item ${state.page === item.id ? 'active' : ''}" data-nav="${item.id}">
                ${item.icon}
                <span>${esc(item.label)}</span>
                ${badge}
              </button>
            `;
          }).join('')}
        </nav>

        <div class="sidebar-footer">
          <div class="user-chip">
            <div class="user-chip-name">${esc(state.user.name)}</div>
            <div class="user-chip-email">${esc(state.user.email)}</div>
          </div>
          <div style="display:flex; gap:4px; align-items:center;">
            <button id="side-lang-btn" class="btn btn-ghost btn-sm mono" style="padding:4px 7px; font-weight:700; font-size:11.5px;" title="${esc(t('lang_switch_title'))}">
              ${langLabel}
            </button>
            <button id="side-theme-btn" class="btn btn-ghost btn-icon" title="${esc(t('theme_toggle_title'))}">
              ${getTheme() === 'dark' ? ICONS.sun : ICONS.moon}
            </button>
            <button id="side-logout-btn" class="btn btn-ghost btn-icon" title="${esc(t('logout_title'))}">
              ${ICONS.logout}
            </button>
          </div>
        </div>
      </aside>

      <div class="main-area">
        <div class="mobile-bar">
          <div style="display:flex; align-items:center; gap:8px; min-width:0;">
            <img src="/icon.svg" alt="" style="width:28px; height:28px; border-radius:7px;">
            ${state.vehicles.length > 0 ? `
              <select id="vehicle-select-mobile" class="vehicle-select">${vehicleOptions}</select>
            ` : `<strong>SzervizNapló</strong>`}
          </div>
          <div style="display:flex; gap:6px; align-items:center;">
            ${vehicle ? `<button id="mob-odo-btn" class="btn btn-secondary btn-sm mono">${fmtKm(vehicle.current_odometer)}</button>` : ''}
            <button id="mob-lang-btn" class="btn btn-ghost btn-sm mono" style="padding:4px 7px; font-weight:700; font-size:11.5px;" title="${esc(t('lang_switch_title'))}">${langLabel}</button>
            <button id="mob-settings-btn" class="btn btn-ghost btn-icon" aria-label="${esc(t('nav_settings'))}">${ICONS.settings}</button>
          </div>
        </div>

        ${vehicle ? `
          <header class="topbar">
            <div class="topbar-vehicle">
              ${renderLicensePlate(vehicle.license_plate)}
              <div class="topbar-title-wrap">
                <h1>${esc(vehicle.name)}</h1>
                <div class="topbar-meta">
                  <span>${esc(vehicle.make)} ${esc(vehicle.model)}${vehicle.year ? ` (${vehicle.year})` : ''}</span>
                  <span>·</span>
                  <span>${esc(fuelTypes[vehicle.fuel_type] || vehicle.fuel_type)}</span>
                  ${vehicle.engine_code ? `<span>·</span><span>${esc(vehicle.engine_code)}</span>` : ''}
                </div>
              </div>
            </div>
            <div class="topbar-actions">
              <button id="top-odo-pill" class="odo-pill" title="${esc(t('click_update_odo'))}">
                ${ICONS.speed}
                <span>${fmtKm(vehicle.current_odometer)}</span>
              </button>
            </div>
          </header>
        ` : ''}

        <main id="page-container" class="page-content"></main>
      </div>
    </div>

    <nav class="mobile-nav" aria-label="Mobile navigation">
      ${navItems.filter((item) => item.id !== 'settings' && item.id !== 'sales').map((item) => `
        <button class="mobile-nav-btn ${state.page === item.id ? 'active' : ''}" data-nav="${item.id}">
          ${item.icon}
          <span>${esc(item.short)}</span>
        </button>
      `).join('')}
    </nav>
  `;

  appRoot.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.page = btn.dataset.nav;
      renderAppShell();
    });
  });

  const handleVehicleSwitch = (e) => {
    state.activeVehicleId = Number(e.target.value);
    localStorage.setItem('sz_vehicle_id', String(state.activeVehicleId));
    renderAppShell();
  };
  appRoot.querySelector('#vehicle-select-desktop')?.addEventListener('change', handleVehicleSwitch);
  appRoot.querySelector('#vehicle-select-mobile')?.addEventListener('change', handleVehicleSwitch);

  appRoot.querySelector('#side-add-vehicle')?.addEventListener('click', () => openVehicleModal(null));
  appRoot.querySelector('#side-empty-add')?.addEventListener('click', () => openVehicleModal(null));
  appRoot.querySelector('#mob-settings-btn')?.addEventListener('click', () => {
    state.page = 'settings';
    renderAppShell();
  });

  if (vehicle && vehicle.permission !== 'viewer') {
    appRoot.querySelector('#top-odo-pill')?.addEventListener('click', () => openQuickOdometerModal(vehicle));
    appRoot.querySelector('#mob-odo-btn')?.addEventListener('click', () => openQuickOdometerModal(vehicle));
  }

  const handleLangSwitch = () => {
    toggleLang();
    renderAppShell();
  };
  appRoot.querySelector('#side-lang-btn')?.addEventListener('click', handleLangSwitch);
  appRoot.querySelector('#mob-lang-btn')?.addEventListener('click', handleLangSwitch);

  appRoot.querySelector('#side-theme-btn')?.addEventListener('click', () => {
    toggleTheme();
    renderAppShell();
  });

  appRoot.querySelector('#side-logout-btn')?.addEventListener('click', async () => {
    await api.logout();
    state.user = null;
    state.vehicles = [];
    await bootstrap();
  });

  const pageContainer = appRoot.querySelector('#page-container');

  if (!vehicle && state.page !== 'settings') {
    pageContainer.innerHTML = `
      <div class="empty-state" style="margin-top:32px; background:var(--surface)">
        <h3>${esc(t('welcome_title', { name: state.user.name }))}</h3>
        <p>${esc(t('welcome_desc'))}</p>
        <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
          <button id="welcome-add-v" class="btn btn-primary">${ICONS.plus} ${esc(t('welcome_add'))}</button>
          <button id="welcome-seed-btn" class="btn btn-secondary">${esc(t('welcome_demo'))}</button>
        </div>
      </div>
    `;
    pageContainer.querySelector('#welcome-add-v')?.addEventListener('click', () => openVehicleModal(null));
    pageContainer.querySelector('#welcome-seed-btn')?.addEventListener('click', async () => {
      await api.seedDemo();
      toast(t('toast_demo_loaded'));
      await refreshAll();
    });
    return;
  }

  const ctx = {
    vehicle,
    vehicles: state.vehicles,
    user: state.user,
    appUrl: state.appUrl,
    openModal,
    closeModal,
    toast,
    toggleTheme,
    getTheme,
    toggleLang: handleLangSwitch,
    getLang,
    openVehicleModal,
    refreshAll,
    navigate: (p) => {
      state.page = p;
      renderAppShell();
    },
    openQuickService: () => openServiceModal(ctx, null, refreshAll),
    openQuickFuel: () => openFuelModal(ctx, null, refreshAll)
  };

  try {
    switch (state.page) {
      case 'overview':
        await renderOverviewPage(pageContainer, ctx);
        break;
      case 'telemetry':
        await renderTelemetryPage(pageContainer, ctx);
        break;
      case 'services':
        await renderServicesPage(pageContainer, ctx);
        break;
      case 'fuel':
        await renderFuelPage(pageContainer, ctx);
        break;
      case 'reminders':
        await renderRemindersPage(pageContainer, ctx);
        break;
      case 'sales':
        await renderSalesSheetPage(pageContainer, ctx);
        break;
      case 'settings':
        await renderSettingsPage(pageContainer, ctx);
        break;
      default:
        await renderOverviewPage(pageContainer, ctx);
    }
  } catch (err) {
    pageContainer.innerHTML = `<div class="auth-error">${esc(err.message)}</div>`;
  }
}

async function refreshAll() {
  const vRes = await api.getVehicles();
  state.vehicles = vRes.vehicles || [];
  await renderAppShell();
}

async function bootstrap() {
  const pubMatch = window.location.pathname.match(/^\/megosztas\/([A-Za-z0-9_-]+)\/?$/);
  if (pubMatch) {
    await renderPublicSharePage(appRoot, pubMatch[1]);
    return;
  }

  try {
    const status = await api.authStatus();
    state.appUrl = status.appUrl || window.location.origin;

    if (!status.user) {
      renderAuthScreen(appRoot, status, async (user) => {
        state.user = user;
        await refreshAll();
      });
      return;
    }

    state.user = status.user;
    await refreshAll();
  } catch (err) {
    appRoot.innerHTML = `
      <div class="auth-page">
        <div class="auth-card">
          <h2>${esc(t('connection_error'))}</h2>
          <p>${esc(err.message)}</p>
          <button class="btn btn-primary" onclick="location.reload()">${esc(t('retry'))}</button>
        </div>
      </div>
    `;
  }
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

bootstrap();
