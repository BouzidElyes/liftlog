// Login / sign-up screen.
import { api } from '../api.js';
import { $, bind } from '../ui.js';

export function render(root, { onLogin }) {
  let mode = 'login';

  const draw = () => {
    root.innerHTML = `
      <div class="auth">
        <div class="auth-box">
          <div class="logo">Lift<span>Log</span></div>
          <p class="auth-tag">Log it. Lift it. Track it.</p>
          <div class="card">
            <div class="seg" role="tablist">
              <button type="button" class="${mode === 'login' ? 'active' : ''}" data-act="mode" data-mode="login">Log in</button>
              <button type="button" class="${mode === 'signup' ? 'active' : ''}" data-act="mode" data-mode="signup">Sign up</button>
            </div>
            <form data-submit="submit" novalidate>
              ${mode === 'signup' ? `<div class="field"><label for="a-name">First name</label>
                <input class="input" id="a-name" name="name" autocomplete="given-name" maxlength="60" placeholder="What should we call you?"></div>` : ''}
              <div class="field"><label for="a-email">Email</label>
                <input class="input" id="a-email" name="email" type="email" autocomplete="email" required placeholder="you@example.com"></div>
              <div class="field"><label for="a-pass">Password</label>
                <input class="input" id="a-pass" name="password" type="password" required minlength="8"
                  autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" placeholder="${mode === 'signup' ? 'At least 8 characters' : ''}"></div>
              <div class="form-error" id="a-err" role="alert"></div>
              <button class="btn primary block" type="submit">${mode === 'login' ? 'Log in' : 'Create account'}</button>
            </form>
          </div>
          <p class="small faint" style="text-align:center;margin-top:16px">Your training and nutrition, in one place. Works offline at the gym.</p>
        </div>
      </div>`;
    $('#a-email', root).focus();
  };

  bind(root, {
    mode(el) { mode = el.dataset.mode; draw(); },
    async submit(form) {
      const errEl = $('#a-err', root);
      const btn = $('button[type=submit]', form);
      const data = Object.fromEntries(new FormData(form));
      errEl.textContent = '';
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.email || '')) { errEl.textContent = 'Please enter a valid email address.'; return; }
      if (mode === 'signup' && (data.password || '').length < 8) { errEl.textContent = 'Password must be at least 8 characters.'; return; }
      if (!navigator.onLine) { errEl.textContent = 'You need an internet connection to log in the first time.'; return; }
      btn.disabled = true;
      try {
        const res = await api(mode === 'login' ? '/api/auth/login' : '/api/auth/register', { method: 'POST', body: data });
        await onLogin(res.token, res.user);
      } catch (e) {
        errEl.textContent = e.message;
        btn.disabled = false;
      }
    },
  });

  draw();
}
