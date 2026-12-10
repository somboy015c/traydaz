/* Optional account: login, 3-step register, 6-digit email code, forgot password. Nothing here is needed to buy. */
(() => {
  'use strict';
  const { $, $$, esc } = App;
  const ui = App.ui, S = App.state;

  const field = (id, label, attrs = '', end = '') => `<label class="field"><span>${esc(label)}</span><div class="inp"><input id="${id}" ${attrs} />${end}</div></label>`;
  const eye = `<button type="button" class="end" data-eye aria-label="Show password">${ui.icon('eye')}</button>`;
  const bindEye = (root) => $$('[data-eye]', root).forEach((b) => b.addEventListener('click', () => {
    const inp = b.parentElement.querySelector('input'), show = inp.type === 'password';
    inp.type = show ? 'text' : 'password'; b.innerHTML = ui.icon(show ? 'eye-off' : 'eye');
  }));

  async function afterAuth(token, user) {
    App.session.save(token, user);
    // An account lives in one country (its wallet is in that currency): start on it.
    if (user && user.country && App.state.countries.some((c) => c.code === user.country && !c.coming_soon) && user.country !== App.state.country) App.country.set(user.country);
    App.markStale('home', 'orders', 'me', 'shop');
    await App.refreshData();
    App.nav.closeAll();
    App.refresh('home', true);
    App.lock.offer();
    const cb = App.afterLogin; App.afterLogin = null;
    if (cb) setTimeout(cb, 380);
    ui.toast('Welcome' + (user && user.name ? ', ' + App.fmt.first(user.name) : ''), 'ok');
    App.native.haptic('success');
  }

  /* ---------- login ---------- */
  App.screens.login = {
    open() {
      // Already signed in: there is nothing to log in to, so go to the dashboard instead.
      if (App.session.loggedIn) { App.nav.closeAll(); App.tab('home'); return; }
      const page = App.nav.push(`
        <button class="back tap" data-back aria-label="Back">${ui.icon('arrow-left')}</button>
        <div class="page-body">
          <h1>Welcome back</h1><p class="lead">Log in to see your wallet and keep your orders on every device. You can always buy without an account.</p>
          ${field('l-id', 'Email or phone', 'autocomplete="username" autocapitalize="none" placeholder="you@example.com"')}
          ${field('l-pw', 'Password', 'type="password" autocomplete="current-password" placeholder="Enter password"', eye)}
          <div id="l-err"></div>
          <p style="margin-top:14px;text-align:right"><button class="link" id="forgot">Forgot password?</button></p>
        </div>
        <div class="btn-col" style="margin-top:0"><button class="btn btn-primary tap" id="l-go">Log in</button>
        <button class="btn btn-outline tap" id="l-reg">Create an account</button></div>`);
      bindEye(page);
      const err = $('#l-err', page), go = $('#l-go', page);
      const submit = async () => {
        err.innerHTML = '';
        const login = $('#l-id', page).value.trim(), password = $('#l-pw', page).value;
        if (!login || !password) { err.innerHTML = '<div class="err-msg">Enter your email or phone and your password.</div>'; return; }
        ui.busy(go, true, 'Logging in');
        const r = await App.api('/auth/login', { method: 'POST', auth: false, body: { login, password } });
        ui.busy(go, false);
        if (!r.ok) {
          if (r.code === 'unverified_email' || r.code === 'login_otp_required' || (r.data && r.data.otp_required)) return App.screens.otp.open({ login, masked: r.data && r.data.email_masked, resendIn: r.data && r.data.resend_in, expiresIn: r.data && r.data.expires_in, mode: r.code === 'login_otp_required' ? 'login' : 'signup' });
          err.innerHTML = `<div class="err-msg">${esc(r.error)}</div>`;
          return;
        }
        afterAuth(r.data.token, r.data.user);
      };
      go.addEventListener('click', submit);
      $('#l-pw', page).addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
      $('#l-reg', page).addEventListener('click', () => { App.nav.pop(); setTimeout(() => App.screens.register.open(), 300); });
      $('#forgot', page).addEventListener('click', () => App.screens.login.forgot($('#l-id', page).value));
    },
    forgot(prefill = '') {
      const s = ui.sheet({});
      s.set(`<h3 class="sheet-title">Reset password</h3><p class="sheet-sub">Enter your account email. We will send you a link to choose a new password.</p>
        ${field('f-email', 'Email', `type="email" autocomplete="email" value="${esc(String(prefill).includes('@') ? prefill : '')}" placeholder="you@example.com"`)}<div id="f-msg"></div>
        <div class="btn-col"><button class="btn btn-primary tap" id="f-go">Send reset link</button></div>`);
      $('#f-go', s.el).addEventListener('click', async () => {
        const b = $('#f-go', s.el), email = $('#f-email', s.el).value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { $('#f-msg', s.el).innerHTML = '<div class="err-msg">Enter a valid email address.</div>'; return; }
        ui.busy(b, true, 'Sending');
        const r = await App.api('/auth/password/forgot', { method: 'POST', auth: false, body: { email } });
        ui.busy(b, false);
        $('#f-msg', s.el).innerHTML = r.ok ? `<p class="note" style="color:var(--ok)">${esc((r.data && r.data.message) || 'If that email has an account, a reset link is on its way.')}</p>` : `<div class="err-msg">${esc(r.error)}</div>`;
      });
    },
  };

  /* ---------- register: 3 steps ---------- */
  App.screens.register = {
    open() {
      if (App.session.loggedIn) { App.nav.closeAll(); App.tab('home'); return; }
      const list = (S.countries || []).filter((c) => c.status !== 'hidden');
      const usable = (c) => c && !c.coming_soon;
      const first = list.find((c) => c.code === S.country && usable(c)) || list.find(usable) || list[0];
      const d = { name: '', email: '', phone: '', password: '', country: first ? first.code : S.country };
      const cc = () => list.find((c) => c.code === d.country) || App.country.get();
      let step = 1;
      const page = App.nav.push(`<button class="back tap" data-back aria-label="Back">${ui.icon('arrow-left')}</button>
        <div class="stepno" id="stepno">STEP 1 OF 3</div><div class="stepbar" id="stepbar"><i class="on"></i><i></i><i></i></div>
        <div class="page-body" id="stepBody"></div>
        <div class="btn-col" style="margin-top:0"><button class="btn btn-primary tap" id="r-next">Continue</button></div>`);
      const body = $('#stepBody', page), next = $('#r-next', page);
      const views = {
        1: () => `<div class="step"><h1>What's your name?</h1><p class="lead">Enter your first and last name, as on your ID.</p>${field('r-name', 'Full name', `autocomplete="name" placeholder="Amina Yusuf" value="${esc(d.name)}"`)}
          ${list.filter(usable).length < 2 ? '' : `<label class="field"><span>Country</span><div class="inp sel"><select id="r-cty">${list.map((c) => `<option value="${esc(c.code)}"${usable(c) ? '' : ' disabled'}${c.code === d.country ? ' selected' : ''}>${esc(c.name)} (${esc(c.currency)})${usable(c) ? '' : ' - coming soon'}</option>`).join('')}</select></div><small class="hint">Your account stays in this country for good, and so does any store you open.</small></label>`}
          <div id="r-err"></div></div>`,
        2: () => `<div class="step"><h1>How can we reach you?</h1><p class="lead">We send receipts and order updates here.</p>${field('r-email', 'Email', `type="email" autocomplete="email" placeholder="you@example.com" value="${esc(d.email)}"`)}${field('r-phone', 'Phone number', `type="tel" inputmode="numeric" maxlength="${cc().phone_digits}" autocomplete="tel" placeholder="${cc().dial_code === '234' ? '08031234567' : '0241234567'}" value="${esc(d.phone)}"`)}<div id="r-err"></div></div>`,
        3: () => `<div class="step"><h1>Set a password</h1><p class="lead">At least 8 characters. Mix letters, numbers and symbols for a stronger one.</p>${field('r-pw', 'Password', 'type="password" autocomplete="new-password" placeholder="Enter password"', eye)}
          <div class="strength" id="str"><i></i><i></i><i></i><i></i></div><div class="strength-l" id="strl"></div>${field('r-pw2', 'Confirm password', 'type="password" autocomplete="new-password" placeholder="Repeat password"')}<div id="r-err"></div></div>`,
      };
      const render = () => {
        body.innerHTML = views[step]();
        $('#stepno', page).textContent = `STEP ${step} OF 3`;
        $$('#stepbar i', page).forEach((i, n) => i.classList.toggle('on', n < step));
        next.textContent = step === 3 ? 'Create account' : 'Continue';
        bindEye(body); App.digits(body, '#r-phone', cc().phone_digits);
        const pw = $('#r-pw', body);
        if (pw) pw.addEventListener('input', () => {
          const s = ui.strength(pw.value), cols = ['#D1344A', '#E08A1E', '#C9B20A', '#17935A'];
          $$('#str i', body).forEach((i, n) => { i.style.background = n < s ? cols[Math.max(0, s - 1)] : ''; });
          $('#strl', body).textContent = pw.value ? ['Very weak', 'Weak', 'Okay', 'Good', 'Strong'][s] : '';
        });
        const f = body.querySelector('input'); setTimeout(() => f && f.focus(), 350);
      };
      const err = (t) => { $('#r-err', body).innerHTML = `<div class="err-msg">${esc(t)}</div>`; App.native.haptic('error'); };
      next.addEventListener('click', async () => {
        if (step === 1) { d.name = $('#r-name', body).value.trim(); const sel = $('#r-cty', body); if (sel && sel.value) d.country = sel.value; { const bad = window.tdzNameProblem ? tdzNameProblem(d.name) : (d.name.length < 2 ? 'Please enter your name.' : null); if (bad) return err(bad); } if (!usable(cc())) return err('Please choose a country that is open.'); step = 2; return render(); }
        if (step === 2) {
          d.email = $('#r-email', body).value.trim(); d.phone = $('#r-phone', body).value.trim();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return err('Enter a valid email address.');
          if (!new RegExp('^\\d{' + cc().phone_digits + '}$').test(d.phone)) return err('Your phone number must be exactly ' + cc().phone_digits + ' digits.');
          step = 3; return render();
        }
        d.password = $('#r-pw', body).value;
        if (d.password.length < 8) return err('Your password must be at least 8 characters.');
        if (d.password !== $('#r-pw2', body).value) return err('The two passwords do not match.');
        ui.busy(next, true, 'Creating account');
        const r = await App.api('/auth/register', { method: 'POST', auth: false, body: { name: d.name, email: d.email, phone: d.phone, password: d.password, password_confirmation: d.password, country: d.country } });
        ui.busy(next, false);
        if (!r.ok) {
          if (/email|phone/i.test(r.error)) { step = 2; render(); }
          return err(r.error);
        }
        // The server emails a 6-digit code first (no token yet): open the code screen.
        if (!r.data.token) { App.nav.pop(); return App.screens.otp.open({ login: d.email, masked: r.data.email_masked || d.email, resendIn: r.data.resend_in, expiresIn: r.data.expires_in, fresh: true }); }
        await afterAuth(r.data.token, r.data.user);
        ui.toast('Account created', 'ok');
      });
      page._stepBack = () => { if (step > 1) { step--; render(); return true; } return false; };
      render();
    },
  };

  /* ---------- the 6-digit email code ---------- */
  App.screens.otp = {
    open({ login, masked, resendIn = 60, expiresIn = 600, fresh = false, mode = 'signup' }) {
      const isLogin = mode === 'login', base = isLogin ? '/auth/login/otp' : '/auth/otp';
      const page = App.nav.push(`<button class="back tap" data-back aria-label="Back">${ui.icon('arrow-left')}</button>
        <div class="page-body"><div class="res" style="padding-top:8px"><div class="res-ic warn">${ui.icon('mail')}</div>
          <h1 style="font-size:24px;text-align:center">${isLogin ? 'Confirm it is you' : 'Enter your code'}</h1>
          <p class="lead" style="text-align:center">${fresh ? 'Your account is created. ' : ''}We sent a 6-digit code to <b>${esc(masked || login)}</b>. It works for ${Math.round(expiresIn / 60)} minutes. Check your spam folder if you can't find it.</p></div>
          <label class="field"><span>6-digit code</span><div class="inp"><input id="o-code" class="otp-in" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="••••••" /></div></label>
          <div id="o-err"></div>
          <p style="margin-top:14px;text-align:center"><button class="link" id="o-resend" disabled></button></p></div>
        <div class="btn-col" style="margin-top:0"><button class="btn btn-primary tap" id="o-go">Verify and continue</button></div>`);
      const code = $('#o-code', page), go = $('#o-go', page), rs = $('#o-resend', page), err = $('#o-err', page);
      App.digits(page, '#o-code', 6);
      let left = Math.max(0, Number(resendIn) || 0), timer = null, busy = false, done = false;
      const tick = () => { rs.disabled = left > 0; rs.textContent = left > 0 ? `Resend code in ${left}s` : 'Resend code'; if (left > 0) { left--; timer = setTimeout(tick, 1000); } };
      tick();
      const verify = async () => {
        if (busy || done) return;
        if (code.value.length !== 6) { err.innerHTML = '<div class="err-msg">Enter the 6-digit code from your email.</div>'; return; }
        busy = true; err.innerHTML = ''; ui.busy(go, true, 'Verifying');
        const r = await App.api(base + '/verify', { method: 'POST', auth: false, body: { login, code: code.value } });
        ui.busy(go, false); busy = false;
        if (!r.ok) { err.innerHTML = `<div class="err-msg">${esc(r.error)}</div>`; code.value = ''; if (r.code === 'already_verified' && !App.session.loggedIn) { App.nav.pop(); setTimeout(() => App.screens.login.open(), 300); } return; }
        done = true; clearTimeout(timer);
        await afterAuth(r.data.token, r.data.user);
        if (!isLogin) ui.toast('Email confirmed. Welcome!', 'ok');
      };
      go.addEventListener('click', verify);
      code.addEventListener('input', () => { if (code.value.length === 6) verify(); });
      rs.addEventListener('click', async () => {
        ui.busy(rs, true);
        const r = await App.api(base + '/resend', { method: 'POST', auth: false, body: { login } });
        ui.busy(rs, false);
        if (!r.ok) { ui.toast(r.error, 'err'); left = Number(r.data && r.data.resend_in) || 60; tick(); return; }
        ui.toast('A new code is on its way', 'ok'); left = Number(r.data && r.data.resend_in) || 60; tick();
      });
      setTimeout(() => code.focus(), 400);
    },
  };

  Object.assign(App.actions, {
    login: () => App.screens.login.open(),
    register: () => App.screens.register.open(),
  });
})();
