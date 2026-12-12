import { api } from '../api.js';
import { t, getLang, toggleLang } from '../i18n.js';
import { esc } from '../utils.js';

export function renderAuthScreen(root, authStatus, onAuthenticated) {
  let mode = authStatus.initialized ? 'login' : 'register';
  let errorMsg = '';
  let submitting = false;

  function draw() {
    const isFirst = !authStatus.initialized;
    const langBtn = getLang() === 'hu' ? 'EN' : 'HU';
    root.innerHTML = `
      <div class="auth-page">
        <div class="auth-card">
          <div style="display:flex; justify-content:flex-end; margin-bottom:4px;">
            <button type="button" id="auth-lang-btn" class="btn btn-ghost btn-sm mono" style="font-weight:700" title="${esc(t('lang_switch_title'))}">${langBtn}</button>
          </div>
          <div class="auth-header">
            <img src="/icon.svg" alt="SzervizNapló">
            <div>
              <h1>SzervizNapló</h1>
              <p>${esc(isFirst ? t('auth_sub_first') : t('auth_sub'))}</p>
            </div>
          </div>

          ${!isFirst && authStatus.allowRegistration ? `
            <div class="auth-tabs" role="tablist">
              <button type="button" class="auth-tab ${mode === 'login' ? 'active' : ''}" data-mode="login">${esc(t('auth_login'))}</button>
              <button type="button" class="auth-tab ${mode === 'register' ? 'active' : ''}" data-mode="register">${esc(t('auth_register'))}</button>
            </div>
          ` : ''}

          ${errorMsg ? `<div class="auth-error" role="alert">${esc(errorMsg)}</div>` : ''}

          <form id="auth-form" class="auth-form">
            ${mode === 'register' ? `
              <div class="field">
                <label for="auth-name">${esc(t('auth_name'))}</label>
                <input id="auth-name" name="name" class="input" type="text" required minlength="2" placeholder="${esc(t('auth_name_ph'))}" autocomplete="name">
              </div>
            ` : ''}

            <div class="field">
              <label for="auth-email">${esc(t('auth_email'))}</label>
              <input id="auth-email" name="email" class="input" type="email" required placeholder="name@example.com" autocomplete="email">
            </div>

            <div class="field">
              <label for="auth-password">${esc(t('auth_password'))}</label>
              <input id="auth-password" name="password" class="input" type="password" required minlength="6" placeholder="${esc(t('auth_password_ph'))}" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}">
            </div>

            ${mode === 'register' ? `
              <label class="checkbox-row">
                <input type="checkbox" name="loadDemo" checked>
                <span>${esc(t('auth_demo'))}</span>
              </label>
            ` : ''}

            <button type="submit" class="btn btn-primary" style="width:100%; padding: 11px;" ${submitting ? 'disabled' : ''}>
              ${esc(submitting ? t('auth_submitting') : (mode === 'login' ? t('auth_submit_login') : (isFirst ? t('auth_submit_first') : t('auth_submit_register'))))}
            </button>
          </form>

          <p style="margin: 18px 0 0; font-size: 12px; color: var(--text-muted); text-align: center;">
            ${esc(t('auth_footer'))}
          </p>
        </div>
      </div>
    `;

    root.querySelector('#auth-lang-btn')?.addEventListener('click', () => {
      toggleLang();
      draw();
    });

    root.querySelectorAll('.auth-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.mode;
        errorMsg = '';
        draw();
      });
    });

    root.querySelector('#auth-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      errorMsg = '';
      submitting = true;
      draw();
      try {
        const res = mode === 'login'
          ? await api.login({ email: fd.get('email'), password: fd.get('password') })
          : await api.register({
              name: fd.get('name'),
              email: fd.get('email'),
              password: fd.get('password'),
              loadDemo: fd.get('loadDemo') === 'on'
            });
        onAuthenticated(res.user);
      } catch (err) {
        errorMsg = err.message;
        submitting = false;
        draw();
      }
    });
  }

  draw();
}
