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
        <div id="fw-acct"></div>
        <div id="fw-online-cta"></div>
        <div id="fw-online">
        <div class="h-sec" style="margin-top:22px" id="fw-amt-h">How much do you want to add?</div>
        <label class="inp pre"><span class="pre-sym">${esc(sym)}</span><input id="fw-amt" type="text" inputmode="decimal" autocomplete="off" placeholder="0.00" aria-label="Amount" /></label>
        <p class="note" style="margin-top:8px">From ${money(min)} to ${money(max)} at a time.</p>
        <div class="amts">${quick.map((n) => `<button class="amt tap" data-amt="${n}">${money(n)}</button>`).join('')}</div>
        <div class="sum" id="fw-sum"></div>
        <div id="fw-pay"></div>
        <p class="note" style="margin-top:14px">Your money is added right after the payment is confirmed. Use it for anything in the app and on the website, with the same account.</p>
        </div>
        <div id="fw-err"></div>
      </div>
      <div class="btn-col" style="margin-top:0"><button class="btn btn-primary tap" id="fw-go" disabled>Enter an amount</button></div>`);

    /* Their own permanent account numbers (Asbify): send money any time from any bank app and the wallet is
       topped up. Missing ones are opened quietly; the banks may first need a BVN or NIN. */
    const acctBox = $('#fw-acct', page);
    /* With account numbers, those come first and paying online sits behind one button ("Or pay online").
       Without them, the amount box shows straight away. */
    const onlineBox = $('#fw-online', page), ctaBox = $('#fw-online-cta', page), bar = page.querySelector('.btn-col');
    let userOpened = false;
    // 'collapsed' = account numbers shown, paying online behind the button; 'open' = amount box shown.
    const showOnline = (mode) => {
      const on = mode === 'open' || userOpened;
      onlineBox.hidden = !on; if (bar) bar.hidden = !on;
      ctaBox.innerHTML = on ? '' : `<div class="fw-or"><span>or</span></div>
        <button class="btn btn-outline tap fw-online-btn" id="fw-online-go">${ui.icon('zap')}<span>Pay online now</span><small>Instant bank transfer, from ${money(min)}</small></button>`;
      const btn = $('#fw-online-go', page);
      if (btn) btn.addEventListener('click', () => {
        App.native.haptic('light'); userOpened = true; showOnline('open');
        $('#fw-amt-h', page).scrollIntoView({ behavior: 'smooth', block: 'start' });
        setTimeout(() => $('#fw-amt', page).focus(), 350);
      });
    };
    showOnline(App.store.get('cache_accounts') ? 'collapsed' : 'open');   // nothing saved to show first yet: the amount box shows until the numbers arrive
    const BANK = { safehaven: '#1f6feb', palmpay: '#7b2ff7', paga: '#ff6b00' };
    const drawAccounts = (d) => {
      const list = d.accounts || [];
      if (list.length) {
        const anyFee = list.some((a) => a.fee_note);
        acctBox.innerHTML = `<div class="h-sec" style="margin-top:22px">Your account number${list.length > 1 ? 's' : ''}</div>
          <p class="note" style="margin:0 0 10px">Send any amount from any bank app. It's added to your wallet within minutes, any time of day.</p>
          <div class="ra-list">${list.map((a) => `<div class="ra-row" style="--bank:${BANK[a.bank] || '#E7B41A'}">
            <div class="ra-tx"><span class="ra-bank">${esc(a.bank_name || a.bank)}</span><b class="ra-no">${esc(a.account_number)}</b><small>${esc(a.account_name || '')}${a.fee_note ? ` · ${esc(a.fee_note)}` : ''}</small></div>
            <button class="btn btn-outline tap ra-copy" data-copy-acct="${esc(a.account_number)}" aria-label="Copy ${esc(a.bank_name || '')} account number">${ui.icon('copy')}<span>Copy</span></button></div>`).join('')}</div>
          <p class="note" style="margin-top:8px">${anyFee ? "Each bank's transfer fee is shown under its number and taken from what you send." : 'No charges. Every naira you send is added.'}</p>`;
        $('#fw-amt-h', page).textContent = 'How much do you want to pay online?';
        showOnline('collapsed');
        return;
      }
      if (d.available && d.needs_bvn && (d.missing || []).length) {
        acctBox.innerHTML = `<div class="h-sec" style="margin-top:22px">Get your own account numbers</div>
          <p class="note" style="margin:0 0 10px">Permanent accounts just for you. Send money to them any time and your wallet is topped up automatically. The banks need your BVN or NIN once.</p>
          <label class="inp"><input id="fw-bvn" type="text" inputmode="numeric" maxlength="11" autocomplete="off" placeholder="BVN or NIN (11 digits)" aria-label="BVN or NIN" /></label>
          <div id="fw-bvn-err"></div>
          <button class="btn btn-outline tap" id="fw-bvn-go" style="margin-top:10px;width:100%">Get my account numbers</button>`;
        App.digits(acctBox, '#fw-bvn', 11);
        showOnline('open');
        $('#fw-bvn-go', page).addEventListener('click', async (e) => {
          const b = e.currentTarget, bvn = $('#fw-bvn', page).value.replace(/\D/g, '');
          if (!/^\d{11}$/.test(bvn)) { $('#fw-bvn-err', page).innerHTML = `<div class="err-msg">Enter the 11 digits of your BVN or NIN.</div>`; return; }
          ui.busy(b, true, 'Opening your accounts');
          const r = await App.api('/wallet/account', { method: 'POST', body: { bvn } });
          ui.busy(b, false);
          if (r.ok && (r.data.accounts || []).length) { App.native.haptic('success'); drawAccounts(Object.assign(d, r.data)); return; }
          $('#fw-bvn-err', page).innerHTML = `<div class="err-msg">${esc(r.error || 'The banks could not open your accounts. Please try again.')}</div>`;
        });
        return;
      }
      acctBox.innerHTML = '';
      showOnline('open');
    };
    (async () => {
      const cached = App.store.get('cache_accounts'); if (cached) drawAccounts(cached);
      const r = await App.api('/wallet/account');
      if (!r.ok || !page.isConnected) return;
      let d = r.data || {};
      drawAccounts(d);
      if (d.available && (d.missing || []).length && !(d.needs_bvn && !(d.accounts || []).length)) {
        const c = await App.api('/wallet/account', { method: 'POST', body: {} });
        if (c.ok) { d = Object.assign(d, c.data); if (page.isConnected) drawAccounts(d); }
      }
      if ((d.accounts || []).length) App.store.set('cache_accounts', { accounts: d.accounts });
    })();
    page.addEventListener('click', async (e) => {
      const c = e.target.closest('[data-copy-acct]'); if (!c) return;
      const ok = await App.share.copy(c.dataset.copyAcct);
      App.native.haptic('light');
      ui.toast(ok ? 'Account number copied' : 'Could not copy', ok ? 'ok' : 'err');
    });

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
