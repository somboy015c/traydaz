/* Me tab: profile, preferences, security, app lock, about, log out. */
(() => {
  'use strict';
  const { $, $$, esc } = App;
  const ui = App.ui, fmt = App.fmt, S = App.state;
  const row = (icon, title, sub, attr, cls = '') => `<button class="row tap ${cls}" ${attr}><span class="ci">${ui.icon(icon)}</span><span class="tx2"><b>${esc(title)}</b><small>${esc(sub)}</small></span><span class="chev">${ui.icon('chev-right')}</span></button>`;

  App.screens.me = {
    render() {
      const logged = App.session.loggedIn, u = S.user || {};
      const head = logged
        ? `<div class="prof"><div class="av">${esc(fmt.initials(u.name))}</div><div><b>${esc(u.name || 'Account')}</b><small>${esc(u.email || u.phone || '')}</small></div></div>`
        : `<div class="prof"><div class="av">${ui.icon('user')}</div><div><b>Guest</b><small>Buying without an account</small></div></div>
           <div class="btn-col" style="margin:0 0 14px"><button class="btn btn-primary tap" data-act="login">Log in</button><button class="btn btn-outline tap" data-act="register">Create an account</button></div>`;
      return `<div class="stag"><h1 class="page-title">Settings</h1><div style="height:8px"></div>${head}
        ${App.isAgent()
          ? `<div class="banner">${ui.icon('briefcase')}<div><b>Agent Dashboard</b>Your store, wallet and withdrawals.</div><button class="tap" data-act="agent">Open</button></div>`
          : `<div class="banner">${ui.icon('briefcase')}<div><b>Earn with Traydaz</b>${logged && u.agent_status === 'rejected' ? 'Update your agent application.' : 'Become an agent and get your own store.'}</div><button class="tap" data-act="agent">${logged && u.agent_status === 'rejected' ? 'Update' : 'Open'}</button></div>`}
        <div class="list">
          ${logged ? row('wallet', 'Add money', 'Fund your wallet once, pay anywhere.', 'data-act="fund"') : ''}
          ${logged ? row('user', 'Profile Details', 'See your account details.', 'data-act="profile"') : ''}
          ${row('sliders', 'Preference', 'Dark mode and vibration.', 'data-act="prefs"')}
          ${logged ? row('lock', 'Security', 'Change your password.', 'data-act="security"') : ''}
          ${logged ? row('fingerprint', 'App lock', App.lock.enabled ? (App.lock.bioOn ? 'On · fingerprint and PIN' : 'On · PIN') : 'Open the app with a fingerprint or PIN.', 'data-act="applock"') : ''}
          ${row('help', 'Get Help', 'Reach out for support anytime.', 'data-tab="support"')}
          ${row('file', 'Privacy & Policy', 'How we handle your data.', 'data-act="policy"')}
          ${row('info', 'About', 'Version and updates.', 'data-act="about"')}
          ${logged ? row('logout', 'Log Out', 'Sign out of this device.', 'data-act="logout"', 'danger') : ''}
          ${logged ? row('trash', 'Delete Account', 'Permanently delete your account.', 'data-act="delete-account"', 'danger') : ''}
        </div></div>`;
    },
  };

  const sw = (id, on) => `<label class="sw"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} /><span></span></label>`;

  /* Add money to the wallet: one wallet per account, used for every purchase in the app and on the website.
     A full page like Checkout (not a cramped sheet): amount, quick amounts, payment method, summary, one button. */
  const fundPage = () => {
    const w = S.wallet || {}, sym = w.symbol || App.country.get().symbol;
    const min = Math.max(Number(w.topup_min) || 1, App.onlineMin()), max = Number(w.topup_max) || 1000000;
    const money = (n) => fmt.money(n, sym);
    const quick = [min, min * 2, min * 5, min * 10].filter((v, i, a) => v <= max && a.indexOf(v) === i);
    let amt = 0, method = null;

    const page = App.nav.push(`
      <button class="back tap" data-back aria-label="Back">${ui.icon('arrow-left')}</button>
      <div class="page-body" id="fwBody">
        <h1>Add money</h1>
        <div class="fw-bal"><span class="fw-ic">${ui.icon('wallet')}</span><div><small>Current balance</small><b>${money(w.balance || 0)}</b></div></div>
        <div class="h-sec" style="margin-top:22px">How much do you want to add?</div>
        <label class="inp pre"><span class="pre-sym">${esc(sym)}</span><input id="fw-amt" type="text" inputmode="decimal" autocomplete="off" placeholder="0.00" aria-label="Amount" /></label>
        <p class="note" style="margin-top:8px">From ${money(min)} to ${money(max)} at a time.</p>
        <div class="amts">${quick.map((n) => `<button class="amt tap" data-amt="${n}">${money(n)}</button>`).join('')}</div>
        <div class="sum" id="fw-sum"></div>
        <div id="fw-pay"></div>
        <p class="note" style="margin-top:14px">Your money is added right after the payment is confirmed. Use it for anything in the app and on the website, with the same account.</p>
        <div id="fw-err"></div>
      </div>
      <div class="btn-col" style="margin-top:0"><button class="btn btn-primary tap" id="fw-go" disabled>Enter an amount</button></div>`);

    const input = $('#fw-amt', page), go = $('#fw-go', page);
    const draw = () => {
      const ok = amt >= min && amt <= max;
      $('#fw-sum', page).innerHTML = `<div><span>You add</span><b>${amt ? money(amt) : '-'}</b></div><div><span>Fee</span><b>None</b></div><div class="tot"><span>New balance</span><b>${amt && ok ? money((w.balance || 0) + amt) : '-'}</b></div>`;
      const gws = App.gatewaysFor(amt || min);
      if (!gws.some((g) => g.key === method)) method = gws[0] ? gws[0].key : null;
      $('#fw-pay', page).innerHTML = gws.length > 1 ? `<div class="h-sec" style="margin-top:20px">Pay with</div><div class="pay">${gws.map((g) => `<button class="${g.key === method ? 'on' : ''}" data-pm="${esc(g.key)}">Bank transfer<small>Pay with ${esc(g.label)}</small></button>`).join('')}</div>` : '';
      go.disabled = !ok;
      go.textContent = !amt ? 'Enter an amount' : ok ? `Add ${money(amt)}` : amt < min ? `Minimum is ${money(min)}` : `Maximum is ${money(max)}`;
    };
    input.addEventListener('input', () => {
      let v = input.value.replace(/[^0-9.]/g, ''); const i = v.indexOf('.'); if (i >= 0) v = v.slice(0, i + 1) + v.slice(i + 1).replace(/\./g, '').slice(0, 2);
      if (v !== input.value) input.value = v;
      amt = Number(v) || 0; draw();
    });
    page.addEventListener('click', (e) => {
      const q = e.target.closest('[data-amt]');
      if (q) { input.value = q.dataset.amt; amt = Number(q.dataset.amt); draw(); $$('[data-amt]', page).forEach((x) => x.classList.toggle('on', x === q)); }
      const pm = e.target.closest('[data-pm]');
      if (pm) { method = pm.dataset.pm; draw(); }
    });
    draw();

    go.addEventListener('click', async () => {
      const err = (t) => { $('#fw-err', page).innerHTML = `<div class="err-msg">${esc(t)}</div>`; };
      $('#fw-err', page).innerHTML = '';
      ui.busy(go, true, 'Starting payment');
      const r = await App.api('/wallet/fund', { method: 'POST', body: Object.assign({ amount: amt }, method ? { gateway: method } : {}) });
      ui.busy(go, false);
      if (!r.ok) { err(r.error); return; }
      let ref = r.data.reference;
      const sheet = ui.sheet({ onClose: () => { App.refreshData(); App.nav.pop(); } });
      App.pay.track(sheet, {
        url: r.data.authorization_url, waitTitle: 'Add money to your wallet',
        summary: `<div class="sum"><div class="tot"><span>Amount</span><b>${money(amt)}</b></div></div>`,
        results: { ok: ['Wallet funded', `${money(amt)} is now in your wallet. Use it to pay for anything.`], err: ['Payment failed', 'You were not charged. You can try again.'] },
        onReturnUrl(u) { try { const x = new URL(u).searchParams.get('reference'); if (x) ref = x; } catch (_) {} },
        async check() {
          const c = await App.api(`/payments/confirm/${encodeURIComponent(ref)}`);
          return c.ok ? { state: App.pay.confirmState(c.data.status) } : null;
        },
      });
    });
  };

  Object.assign(App.actions, {
    fund: () => { if (!App.session.loggedIn) return App.actions.login(); fundPage(); },
    'delete-account': () => App.actions.deleteAccount(),
    profile() {
      const u = S.user || {}, s = ui.sheet({});
      s.set(`<h3 class="sheet-title">Profile details</h3><div style="margin-top:8px">
        <div class="kv"><span>Name</span><b>${esc(u.name || '-')}</b></div><div class="kv"><span>Email</span><b>${esc(u.email || '-')}</b></div>
        <div class="kv"><span>Phone</span><b>${esc(u.phone || '-')}</b></div><div class="kv"><span>Country</span><b>${esc((S.countries.find((c) => c.code === u.country) || {}).name || u.country || '-')}</b></div><div class="kv"><span>Email status</span><b>${u.email_verified ? 'Verified' : 'Not verified'}</b></div></div>`);
    },
    prefs() {
      const s = ui.sheet({}), dark = document.documentElement.dataset.theme === 'dark';
      s.set(`<h3 class="sheet-title">Preference</h3><div style="margin-top:6px">
        <div class="setrow"><div><b>Dark mode</b><small>Easier on the eyes at night</small></div>${sw('p-dark', dark)}</div>
        <div class="setrow"><div><b>Haptic feedback</b><small>Gentle vibration on taps</small></div>${sw('p-hap', App.store.get('haptics', false) === true)}</div></div>`);
      $('#p-dark', s.el).addEventListener('change', (e) => App.setTheme(e.target.checked ? 'dark' : 'light'));
      $('#p-hap', s.el).addEventListener('change', (e) => App.store.set('haptics', e.target.checked));
    },
    security() {
      const s = ui.sheet({});
      const f = (id, l, ac) => `<label class="field"><span>${l}</span><div class="inp"><input id="${id}" type="password" autocomplete="${ac}" /></div></label>`;
      s.set(`<h3 class="sheet-title">Change password</h3>${f('s-cur', 'Current password', 'current-password')}${f('s-new', 'New password', 'new-password')}${f('s-new2', 'Confirm new password', 'new-password')}<div id="s-msg"></div>
        <div class="btn-col"><button class="btn btn-primary tap" id="s-go">Update password</button></div>`);
      $('#s-go', s.el).addEventListener('click', async () => {
        const b = $('#s-go', s.el), cur = $('#s-cur', s.el).value, pw = $('#s-new', s.el).value, pw2 = $('#s-new2', s.el).value, m = $('#s-msg', s.el);
        if (!cur || pw.length < 8) { m.innerHTML = '<div class="err-msg">Enter your current password and a new one of at least 8 characters.</div>'; return; }
        if (pw !== pw2) { m.innerHTML = '<div class="err-msg">The new passwords do not match.</div>'; return; }
        ui.busy(b, true, 'Updating');
        const r = await App.api('/account/change-password', { method: 'POST', body: { current_password: cur, password: pw, password_confirmation: pw2 } });
        ui.busy(b, false);
        if (!r.ok) { m.innerHTML = `<div class="err-msg">${esc(r.error)}</div>`; return; }
        s.close(); ui.toast('Password updated', 'ok'); App.native.haptic('success');
      });
    },
    about() {
      const s = ui.sheet({});
      s.set(`<h3 class="sheet-title">About</h3><div style="margin-top:8px">
        <div class="kv"><span>App version</span><b>${esc(S.version)}</b></div><div class="kv"><span>Website</span><b>${esc(App.cfg.SITE.replace('https://', ''))}</b></div><div class="kv"><span>Support</span><b>${esc(App.cfg.EMAIL)}</b></div></div>
        ${App.cfg.UPDATE_CHECK === 'github' ? `<div class="btn-col"><button class="btn btn-tonal tap" id="a-up">${ui.icon('refresh')}Check for updates</button></div><div id="a-msg"></div>` : ''}`);
      const upBtn = $('#a-up', s.el);
      if (upBtn) upBtn.addEventListener('click', async () => {
        const b = $('#a-up', s.el); ui.busy(b, true, 'Checking');
        const u = await App.checkUpdate();
        ui.busy(b, false);
        $('#a-msg', s.el).innerHTML = u
          ? `<p class="note">Version ${esc(u.version)} is available.</p><div class="btn-col" style="margin-top:8px"><button class="btn btn-primary tap" data-url="${esc(u.url)}">Download update</button></div>`
          : '<p class="note" style="color:var(--ok)">You are on the latest version.</p>';
      });
    },
    /* In-app account deletion, required by Google Play and the App Store for apps that let people sign up. */
    deleteAccount() {
      const s = ui.sheet({});
      s.set(`<h3 class="sheet-title">Delete your account?</h3>
        <p class="sheet-sub">This permanently removes your sign-in and personal details. Your order records are kept for accounting, but they will no longer be linked to you. This can't be undone.</p>
        <label class="field"><span>Enter your password to confirm</span><div class="inp"><input id="del-pw" type="password" autocomplete="current-password" /></div></label>
        <div id="del-msg"></div><div class="btn-col"><button class="btn btn-danger tap" id="del-go">Delete my account</button><button class="btn btn-outline tap" id="del-x">Keep my account</button></div>`);
      $('#del-x', s.el).addEventListener('click', () => s.close());
      $('#del-go', s.el).addEventListener('click', async () => {
        const b = $('#del-go', s.el), m = $('#del-msg', s.el), pw = $('#del-pw', s.el).value;
        if (!pw) { m.innerHTML = '<div class="err-msg">Enter your password to continue.</div>'; return; }
        ui.busy(b, true, 'Deleting');
        const r = await App.api('/account/delete', { method: 'POST', body: { password: pw } });
        ui.busy(b, false);
        if (!r.ok) {
          const old = r.status === 404 || r.status === 405;       // server not updated yet: send a request by email instead
          m.innerHTML = `<div class="err-msg">${esc(old ? 'Please email us to delete your account.' : r.error)}</div>` + (old || r.code === 'contact_support' ? `<div class="btn-col" style="margin-top:10px"><button class="btn btn-tonal tap" id="del-mail">Email support</button></div>` : '');
          const mb = $('#del-mail', s.el);
          if (mb) mb.addEventListener('click', () => App.native.link(`mailto:${App.cfg.EMAIL}?subject=${encodeURIComponent('Delete my account')}&body=${encodeURIComponent('Please delete my Traydaz account: ' + ((S.user && S.user.email) || ''))}`));
          return;
        }
        s.close(); App.session.clear(); App.markStale('home', 'orders', 'me');
        App.refresh('me', true); App.refresh('home', true); ui.toast('Your account has been deleted', 'ok');
      });
    },
    async logout() {
      if (!(await ui.confirm({ title: 'Log out?', message: 'You can still buy as a guest after logging out.', ok: 'Log out', danger: true }))) return;
      try { await Promise.race([App.api('/auth/logout', { method: 'POST' }), App.sleep(2500)]); } catch (_) {}
      App.session.clear();
      App.markStale('home', 'orders', 'me');
      App.refresh('me', true); App.refresh('home', true);
      ui.toast('Logged out', 'ok');
    },
  });
})();
