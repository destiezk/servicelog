import { api } from '../api.js';
import { t, getLang } from '../i18n.js';
import { esc, fmtKm, getFuelTypes, getVehicleTypes, ICONS, renderLicensePlate } from '../utils.js';

export async function renderSettingsPage(container, ctx) {
  const { vehicle, vehicles, openVehicleModal, refreshAll, toast, toggleTheme, getTheme, toggleLang } = ctx;
  const fuelTypes = getFuelTypes();
  const vehicleTypes = getVehicleTypes();
  container.innerHTML = `<div class="boot-loader" style="min-height:240px"><div class="boot-spinner"></div></div>`;

  const [settingsData, sharesData] = await Promise.all([
    api.getSettings(),
    vehicle && vehicle.permission === 'owner'
      ? api.getVehicleShares(vehicle.id).catch(() => ({ shares: [] }))
      : Promise.resolve({ shares: [] })
  ]);

  const settings = settingsData.settings || {};
  const isAdmin = Boolean(settingsData.isAdmin);
  const shares = sharesData.shares || [];

  container.innerHTML = `
    <div class="section-head">
      <div>
        <h2>${esc(t('set_title'))}</h2>
        <p class="section-sub">${esc(t('set_sub'))}</p>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button id="set-lang-btn" class="btn btn-secondary">
          ${ICONS.globe} ${getLang() === 'hu' ? 'English' : 'Magyar'}
        </button>
        <button id="set-theme-btn" class="btn btn-secondary">
          ${getTheme() === 'dark' ? `${ICONS.sun} ${esc(t('light_mode'))}` : `${ICONS.moon} ${esc(t('dark_mode'))}`}
        </button>
        <a href="/api/settings/export" class="btn btn-secondary">${esc(t('set_export'))}</a>
      </div>
    </div>

    <div class="panel" style="margin-bottom:20px;">
      <div class="panel-head">
        <div>
          <h3 class="panel-title">${esc(t('set_garage', { count: vehicles.length }))}</h3>
          <span class="panel-subtitle">${esc(t('set_garage_sub'))}</span>
        </div>
        <button id="set-add-vehicle" class="btn btn-primary btn-sm">${ICONS.plus} ${esc(t('set_add_v'))}</button>
      </div>

      ${vehicles.length === 0 ? `
        <div class="empty-state" style="padding:26px">
          <p>${esc(t('set_empty_garage'))}</p>
          <button id="set-demo-btn" class="btn btn-secondary">${esc(t('welcome_demo'))}</button>
        </div>
      ` : `
        <div class="record-list">
          ${vehicles.map((v) => `
            <div class="record-item" style="padding:14px 16px;">
              <div class="record-main">
                <div class="record-top">
                  ${renderLicensePlate(v.license_plate)}
                  <span class="record-title">${esc(v.name)}</span>
                  <span class="badge badge-neutral">${esc(vehicleTypes[v.vehicle_type] || v.vehicle_type)}</span>
                  ${v.permission !== 'owner' ? `<span class="badge badge-info">${esc(t('set_shared_with_you', { role: v.permission === 'editor' ? t('set_role_editor') : t('set_role_viewer') }))}</span>` : ''}
                </div>
                <div class="record-meta">
                  <span>${esc(v.make)} ${esc(v.model)}${v.year ? ` (${v.year})` : ''}</span>
                  <span>${esc(fuelTypes[v.fuel_type] || v.fuel_type)}</span>
                  <span class="mono">${fmtKm(v.current_odometer)}</span>
                  ${v.vin ? `<span class="mono" style="font-size:11.5px">VIN: ${esc(v.vin)}</span>` : ''}
                </div>
              </div>
              <div style="display:flex; gap:6px; align-items:center; flex-shrink:0;">
                ${v.permission !== 'viewer' ? `<button class="btn btn-secondary btn-sm" data-edit-v="${v.id}">${ICONS.edit} ${esc(t('edit'))}</button>` : ''}
                ${v.permission === 'owner' ? `<button class="btn btn-ghost btn-sm" data-del-v="${v.id}" title="${esc(t('delete'))}">${ICONS.trash}</button>` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      `}
    </div>

    <div class="panel" style="margin-bottom:20px;">
      <div class="panel-head" style="margin-bottom:8px;">
        <div>
          <h3 class="panel-title">${esc(t('set_ha_title'))}</h3>
          <span class="panel-subtitle">${esc(t('set_ha_sub'))}</span>
        </div>
        <span class="badge badge-ok">2-way Sync</span>
      </div>
      <div style="font-size:12.5px; color:var(--text-secondary); display:flex; flex-direction:column; gap:6px;">
        <div><strong>HA → SzervizNapló:</strong> <code class="mono">POST /api/integrations/ha/telemetry</code></div>
        <div><strong>SzervizNapló → HA:</strong> <code class="mono">GET /api/integrations/ha/summary?vin=…</code></div>
      </div>
    </div>

    ${vehicle && vehicle.permission === 'owner' ? `
      <div class="panel" style="margin-bottom:20px;">
        <div class="panel-head">
          <div>
            <h3 class="panel-title">${esc(t('set_share_title', { name: vehicle.name }))}</h3>
            <span class="panel-subtitle">${esc(t('set_share_sub'))}</span>
          </div>
        </div>

        <form id="share-user-form" style="display:flex; gap:10px; flex-wrap:wrap; margin-bottom:14px;">
          <input name="email" type="email" required class="input" style="flex:1; min-width:220px" placeholder="partner@example.com">
          <select name="permission" class="select" style="width:200px">
            <option value="editor">${esc(t('set_share_editor_opt'))}</option>
            <option value="viewer">${esc(t('set_share_viewer_opt'))}</option>
          </select>
          <button type="submit" class="btn btn-primary">${esc(t('add'))}</button>
        </form>

        ${shares.length === 0 ? `
          <p style="margin:0; font-size:13px; color:var(--text-muted)">${esc(t('set_share_none'))}</p>
        ` : `
          <div class="record-list">
            ${shares.map((s) => `
              <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 12px; border-radius:var(--radius-sm); background:var(--bg)">
                <div>
                  <strong>${esc(s.name)}</strong> <span style="color:var(--text-muted); font-size:13px">(${esc(s.email)})</span>
                  <span class="badge badge-neutral" style="margin-left:8px">${esc(s.permission === 'editor' ? t('set_role_editor') : t('set_role_viewer'))}</span>
                </div>
                <button class="btn btn-ghost btn-sm" data-del-share="${s.id}">${ICONS.trash} ${esc(t('set_remove'))}</button>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    ` : ''}

    ${isAdmin ? `
      <div class="panel">
        <div class="panel-head">
          <div>
            <h3 class="panel-title">${esc(t('set_sys_title'))}</h3>
            <span class="panel-subtitle">${esc(t('set_sys_sub'))}</span>
          </div>
        </div>

        <form id="sys-settings-form" class="field-grid">
          <div class="field">
            <label for="s-url">${esc(t('set_app_url'))}</label>
            <input id="s-url" name="app_url" class="input mono" value="${esc(settings.app_url || 'https://szerviz.example.com')}">
          </div>

          <div class="field" style="justify-content:flex-end;">
            <label class="checkbox-row" style="padding:9px 0;">
              <input type="checkbox" name="allow_registration" ${settings.allow_registration === 'true' ? 'checked' : ''}>
              <span>${esc(t('set_allow_reg'))}</span>
            </label>
          </div>

          <div class="field field-full">
            <label class="checkbox-row">
              <input type="checkbox" name="notifications_enabled" ${settings.notifications_enabled === 'true' ? 'checked' : ''}>
              <strong>${esc(t('set_notif_en'))}</strong>
            </label>
          </div>

          <div class="field field-full" style="margin-top:8px; padding-top:14px; border-top:1px solid var(--border);">
            <strong style="font-size:14px;">${esc(t('set_smtp_title'))}</strong>
            <span style="font-size:12px; color:var(--text-muted);">${esc(t('set_smtp_hint'))}</span>
          </div>

          <div class="field">
            <label for="s-smtp-host">${esc(t('set_smtp_host'))}</label>
            <input id="s-smtp-host" name="smtp_host" class="input mono" value="${esc(settings.smtp_host || '')}">
          </div>

          <div class="field" style="display:grid; grid-template-columns:110px 1fr; gap:10px;">
            <div class="field">
              <label for="s-smtp-port">${esc(t('set_smtp_port'))}</label>
              <input id="s-smtp-port" name="smtp_port" type="number" min="1" max="65535" class="input mono" value="${esc(settings.smtp_port || '587')}">
            </div>
            <div class="field">
              <label for="s-smtp-secure">${esc(t('set_smtp_sec'))}</label>
              <select id="s-smtp-secure" name="smtp_secure" class="select">
                <option value="starttls" ${(settings.smtp_secure || 'starttls') === 'starttls' ? 'selected' : ''}>STARTTLS (587)</option>
                <option value="ssl" ${settings.smtp_secure === 'ssl' ? 'selected' : ''}>SSL/TLS (465)</option>
                <option value="none" ${settings.smtp_secure === 'none' ? 'selected' : ''}>None (25)</option>
              </select>
            </div>
          </div>

          <div class="field">
            <label for="s-smtp-user">${esc(t('set_smtp_user'))}</label>
            <input id="s-smtp-user" name="smtp_user" class="input mono" autocomplete="off" value="${esc(settings.smtp_user || '')}">
          </div>

          <div class="field">
            <label for="s-smtp-pass">${esc(t('set_smtp_pass'))}</label>
            <input id="s-smtp-pass" name="smtp_pass" type="password" class="input mono" autocomplete="new-password" placeholder="${esc(settings.smtp_pass_set ? t('set_smtp_pass_saved') : t('set_smtp_pass_ph'))}" value="">
          </div>

          <div class="field">
            <label for="s-smtp-from">${esc(t('set_smtp_from'))}</label>
            <input id="s-smtp-from" name="smtp_from" type="email" class="input mono" value="${esc(settings.smtp_from || '')}">
          </div>

          <div class="field">
            <label for="s-smtp-to">${esc(t('set_smtp_to'))}</label>
            <input id="s-smtp-to" name="smtp_to" class="input mono" value="${esc(settings.smtp_to || '')}">
          </div>

          <div class="field field-full" style="margin-top:8px; padding-top:14px; border-top:1px solid var(--border);">
            <strong style="font-size:14px;">${esc(t('set_dc_tg'))}</strong>
          </div>

          <div class="field field-full">
            <label for="s-discord">Discord Webhook URL</label>
            <input id="s-discord" name="discord_webhook_url" class="input mono" value="${esc(settings.discord_webhook_url || '')}">
          </div>

          <div class="field">
            <label for="s-tg-token">Telegram Bot Token</label>
            <input id="s-tg-token" name="telegram_bot_token" class="input mono" value="${esc(settings.telegram_bot_token || '')}">
          </div>

          <div class="field">
            <label for="s-tg-chat">Telegram Chat ID</label>
            <input id="s-tg-chat" name="telegram_chat_id" class="input mono" value="${esc(settings.telegram_chat_id || '')}">
          </div>

          <div class="field field-full" style="flex-direction:row; gap:10px; justify-content:flex-end; margin-top:6px;">
            <button type="button" id="test-webhook-btn" class="btn btn-secondary">${esc(t('set_test_notif'))}</button>
            <button type="submit" class="btn btn-primary">${esc(t('set_save'))}</button>
          </div>
        </form>
      </div>
    ` : ''}
  `;

  container.querySelector('#set-lang-btn')?.addEventListener('click', () => toggleLang());

  container.querySelector('#set-theme-btn')?.addEventListener('click', () => {
    toggleTheme();
    renderSettingsPage(container, ctx);
  });

  container.querySelector('#set-add-vehicle')?.addEventListener('click', () => openVehicleModal(null));

  container.querySelector('#set-demo-btn')?.addEventListener('click', async () => {
    await api.seedDemo();
    toast(t('toast_demo_loaded'));
    await refreshAll();
  });

  container.querySelectorAll('[data-edit-v]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = vehicles.find((v) => v.id === Number(btn.dataset.editV));
      if (target) openVehicleModal(target);
    });
  });

  container.querySelectorAll('[data-del-v]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm(t('set_confirm_del_v'))) return;
      await api.deleteVehicle(Number(btn.dataset.delV));
      toast(t('set_toast_del_v'));
      await refreshAll();
    });
  });

  container.querySelector('#share-user-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try {
      await api.addVehicleShare(vehicle.id, {
        email: fd.get('email'),
        permission: fd.get('permission')
      });
      toast(t('set_toast_share_add'));
      await renderSettingsPage(container, ctx);
    } catch (err) {
      toast(err.message, true);
    }
  });

  container.querySelectorAll('[data-del-share]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api.removeVehicleShare(vehicle.id, Number(btn.dataset.delShare));
      toast(t('set_toast_share_rem'));
      await renderSettingsPage(container, ctx);
    });
  });

  container.querySelector('#s-smtp-secure')?.addEventListener('change', (e) => {
    const portInput = container.querySelector('#s-smtp-port');
    if (!portInput) return;
    const defaults = { starttls: '587', ssl: '465', none: '25' };
    if (['25', '465', '587', ''].includes(portInput.value.trim())) {
      portInput.value = defaults[e.target.value] || '587';
    }
  });

  container.querySelector('#sys-settings-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const payload = {
      app_url: fd.get('app_url'),
      allow_registration: fd.get('allow_registration') === 'on' ? 'true' : 'false',
      notifications_enabled: fd.get('notifications_enabled') === 'on' ? 'true' : 'false',
      smtp_host: fd.get('smtp_host'),
      smtp_port: fd.get('smtp_port') || '587',
      smtp_secure: fd.get('smtp_secure') || 'starttls',
      smtp_user: fd.get('smtp_user'),
      smtp_from: fd.get('smtp_from'),
      smtp_to: fd.get('smtp_to'),
      discord_webhook_url: fd.get('discord_webhook_url'),
      telegram_bot_token: fd.get('telegram_bot_token'),
      telegram_chat_id: fd.get('telegram_chat_id')
    };
    const newPass = String(fd.get('smtp_pass') || '');
    if (newPass.length > 0) payload.smtp_pass = newPass;
    await api.updateSettings(payload);
    toast(t('set_toast_saved'));
    await refreshAll();
  });

  container.querySelector('#test-webhook-btn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const res = await api.testNotification();
      const results = res.results || [];
      const okChannels = results.filter((r) => r.ok).map((r) => r.channel);
      const failed = results.filter((r) => !r.ok);
      if (okChannels.length > 0 && failed.length === 0) {
        toast(`OK (${okChannels.join(', ')})`);
      } else {
        toast(failed.map((f) => `${f.channel}: ${f.error || f.status}`).join('; ') || 'Error', true);
      }
    } catch (err) {
      toast(err.message, true);
    } finally {
      btn.disabled = false;
    }
  });
}
