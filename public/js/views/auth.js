import { api } from '../api.js';
import { esc } from '../utils.js';

export function renderAuthScreen(root, authStatus, onAuthenticated) {
  let mode = authStatus.initialized ? 'login' : 'register';
  let errorMsg = '';
  let submitting = false;

  function draw() {
    const isFirst = !authStatus.initialized;
    root.innerHTML = `
      <div class="auth-page">
        <div class="auth-card">
          <div class="auth-header">
            <img src="/icon.svg" alt="SzervizNapló">
            <div>
              <h1>SzervizNapló</h1>
              <p>${isFirst ? 'Első üzembe helyezés – Saját fiók létrehozása' : 'Saját digitális szerviz- és költségnapló'}</p>
            </div>
          </div>

          ${!isFirst && authStatus.allowRegistration ? `
            <div class="auth-tabs" role="tablist">
              <button type="button" class="auth-tab ${mode === 'login' ? 'active' : ''}" data-mode="login">Bejelentkezés</button>
              <button type="button" class="auth-tab ${mode === 'register' ? 'active' : ''}" data-mode="register">Regisztráció</button>
            </div>
          ` : ''}

          ${errorMsg ? `<div class="auth-error" role="alert">${esc(errorMsg)}</div>` : ''}

          <form id="auth-form" class="auth-form">
            ${mode === 'register' ? `
              <div class="field">
                <label for="auth-name">Neved</label>
                <input id="auth-name" name="name" class="input" type="text" required minlength="2" placeholder="pl. Bence" autocomplete="name">
              </div>
            ` : ''}

            <div class="field">
              <label for="auth-email">E-mail cím</label>
              <input id="auth-email" name="email" class="input" type="email" required placeholder="nev@example.com" autocomplete="email">
            </div>

            <div class="field">
              <label for="auth-password">Jelszó</label>
              <input id="auth-password" name="password" class="input" type="password" required minlength="6" placeholder="Legalább 6 karakter" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}">
            </div>

            ${mode === 'register' ? `
              <label class="checkbox-row">
                <input type="checkbox" name="loadDemo" checked>
                <span>Minta garázs betöltése (Škoda Octavia + Honda CB650R) kipróbáláshoz</span>
              </label>
            ` : ''}

            <button type="submit" class="btn btn-primary" style="width:100%; padding: 11px;" ${submitting ? 'disabled' : ''}>
              ${submitting ? 'Feldolgozás…' : (mode === 'login' ? 'Belépés a garázsba' : (isFirst ? 'Admin fiók létrehozása' : 'Fiók létrehozása'))}
            </button>
          </form>

          <p style="margin: 18px 0 0; font-size: 12px; color: var(--text-muted); text-align: center;">
            100% magyar · Önállóan futtatva · Adatok helyben tárolva (SQLite)
          </p>
        </div>
      </div>
    `;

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
