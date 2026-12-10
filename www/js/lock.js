/* App lock: open the app with a fingerprint / face (when the phone has one) or a 4-digit PIN.
   - Only for signed-in people, so they don't have to sign in again every time.
   - The PIN never leaves the phone and is stored as a salted SHA-256 hash.
   - Locks on launch and when the app has been in the background for LOCK_GRACE_SECONDS.
   - While it is switched on, the app tells the server (X-App-Lock) so the sign-in stays open between visits. */
(() => {
  'use strict';
  const { $, $$, esc } = App;
  const ui = App.ui, S = App.state, cfg = App.cfg;
  const P = (window.Capacitor && window.Capacitor.Plugins) || {};
  const MAX_TRIES = 5;

  /* ---------- PIN hashing ---------- */
  const rand = () => Array.from(crypto.getRandomValues ? crypto.getRandomValues(new Uint8Array(12)) : [], (b) => b.toString(16).padStart(2, '0')).join('') || String(Date.now());
  async function hash(pin, salt) {
    const text = salt + ':' + pin;
    try {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
    } catch (_) { return btoa(unescape(encodeURIComponent(text))); }   // very old WebView: still not stored in plain text
  }

  /* ---------- biometrics (native only) ---------- */
  const bio = {
    async available() {
      const B = P.NativeBiometric; if (!B) return false;
      try { const r = await B.isAvailable(); return !!(r && r.isAvailable); } catch (_) { return false; }
    },
    async verify(reason) {
      const B = P.NativeBiometric; if (!B) return false;
      try { await B.verifyIdentity({ reason: reason || 'Unlock Traydaz', title: 'Traydaz', subtitle: 'Confirm it is you', description: '', useFallback: false, maxAttempts: 3 }); return true; } catch (_) { return false; }
    },
  };

  const cfgOf = () => App.store.get('lock'); // { bio: bool } when on
  App.lock = {
    get enabled() { return !!(cfgOf() && App.store.get('pin') && App.session.loggedIn); },
    get bioOn() { const c = cfgOf(); return !!(c && c.bio); },
    bioAvailable: () => bio.available(),
    async setPin(pin) { const salt = rand(); App.store.set('pin', { salt, hash: await hash(pin, salt) }); },
    async checkPin(pin) { const p = App.store.get('pin'); return !!p && (await hash(pin, p.salt)) === p.hash; },
    enable(useBio) { App.store.set('lock', { bio: !!useBio }); },
    disable() { App.store.remove('lock'); App.store.remove('pin'); },
    setBio(on) { App.store.set('lock', { bio: !!on }); },
    verifyBio: bio.verify,
  };

  /* ---------- the lock screen ---------- */
  let showing = false, entry = '', tries = 0, resolveFn = null;
  const dots = () => $$('#lockDots i').forEach((d, n) => d.classList.toggle('on', n < entry.length));
  const pad = () => ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'bio', '0', 'del'].map((k) => k === 'bio'
    ? `<button class="tap" data-k="bio" ${App.lock.bioOn ? '' : 'disabled style="visibility:hidden"'} aria-label="Use fingerprint">${ui.icon('fingerprint')}</button>`
    : k === 'del' ? `<button class="tap" data-k="del" aria-label="Delete">${ui.icon('backspace')}</button>`
      : `<button class="tap" data-k="${k}" data-quiet="1">${k}</button>`).join('');

  function paint() {
    const u = S.user || {};
    $('#lock').innerHTML = `<div class="lk-card">
      <img class="lk-logo" src="assets/mark.png" alt="" />
      <h2>Welcome back${u.name ? ', ' + esc(App.fmt.first(u.name)) : ''}</h2>
      <p id="lockMsg">Enter your PIN${App.lock.bioOn ? ' or use your fingerprint' : ''}</p>
      <div class="lk-dots" id="lockDots"><i></i><i></i><i></i><i></i></div>
      <div class="lk-pad">${pad()}</div>
      <button class="link lk-forgot" id="lockForgot">Forgot PIN? Sign in again</button>
    </div>`;
    entry = ''; dots();
  }
  const msg = (t, bad) => { const m = $('#lockMsg'); if (m) { m.textContent = t; m.classList.toggle('bad', !!bad); } };

  function unlock() {
    showing = false; S.locked = false; entry = ''; tries = 0;
    const el = $('#lock'); el.classList.add('out');
    setTimeout(() => { el.hidden = true; el.classList.remove('out'); el.innerHTML = ''; }, 260);
    App.native.haptic('success');
    const r = resolveFn; resolveFn = null; r && r(true);
  }
  async function tryBio() {
    if (!App.lock.bioOn) return;
    if (await bio.verify()) unlock();
  }
  async function submit() {
    if (await App.lock.checkPin(entry)) return unlock();
    tries++; entry = ''; dots();
    const box = $('#lockDots'); if (box) { box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); }
    App.native.haptic('error');
    if (tries >= MAX_TRIES) return forgot(true);
    msg(`Wrong PIN. ${MAX_TRIES - tries} ${MAX_TRIES - tries === 1 ? 'try' : 'tries'} left.`, true);
  }
  /* Forgot the PIN (or too many wrong tries): the only way back in is to sign in again with the password. */
  async function forgot(forced) {
    if (!forced && !(await ui.confirm({ title: 'Sign in again?', message: 'This turns the app lock off and logs you out of this phone. You can sign back in with your password.', ok: 'Sign out', danger: true }))) return;
    try { await Promise.race([App.api('/auth/logout', { method: 'POST' }), App.sleep(2000)]); } catch (_) {}
    App.session.clear(); S.locked = false; showing = false;
    $('#lock').hidden = true; $('#lock').innerHTML = '';
    App.markStale('home', 'orders', 'me');
    App.onLockReset && App.onLockReset();
    ui.toast(forced ? 'Too many wrong tries. Please sign in again.' : 'Signed out', forced ? 'err' : 'info');
    const r = resolveFn; resolveFn = null; r && r(false);
  }

  /* Shows the lock screen. Resolves true once unlocked, false if the person signed out instead. */
  App.lock.show = () => {
    if (!App.lock.enabled) return Promise.resolve(true);
    if (showing) return new Promise((r) => { const old = resolveFn; resolveFn = (v) => { old && old(v); r(v); }; });
    showing = true; S.locked = true; tries = 0;
    const el = $('#lock'); el.hidden = false; paint();
    el.onclick = (e) => {
      const k = e.target.closest('[data-k]');
      if (k && !k.disabled) {
        const v = k.dataset.k;
        if (v === 'bio') return tryBio();
        if (v === 'del') entry = entry.slice(0, -1);
        else if (entry.length < 4) entry += v;
        dots(); msg(`Enter your PIN${App.lock.bioOn ? ' or use your fingerprint' : ''}`);
        if (entry.length === 4) setTimeout(submit, 120);
        return;
      }
      if (e.target.closest('#lockForgot')) forgot(false);
    };
    if (App.lock.bioOn) setTimeout(tryBio, 350);
    return new Promise((r) => { resolveFn = r; });
  };

  /* ---------- lock again after the app has been away ---------- */
  let leftAt = 0;
  if (P.App) P.App.addListener('appStateChange', (st) => {
    if (!st.isActive) { leftAt = Date.now(); return; }
    if (!App.lock.enabled || S.paying || !leftAt) return;
    if (Date.now() - leftAt > (cfg.LOCK_GRACE_SECONDS || 30) * 1000) App.lock.show();
  });

  /* ---------- set up / change the PIN (a sheet with its own keypad) ---------- */
  function pinSetup({ title }) {
    return new Promise((resolve) => {
      const s = ui.sheet({ onClose: () => resolve(null) });
      let first = '', cur = '';
      const draw = (heading, sub) => {
        s.set(`<h3 class="sheet-title">${esc(heading)}</h3><p class="sheet-sub">${esc(sub)}</p>
          <div class="lk-dots lks" id="spDots"><i></i><i></i><i></i><i></i></div><div id="spMsg"></div>
          <div class="lk-pad lks">${pad().replace(/data-k="bio"[^>]*>/, 'data-k="bio" disabled style="visibility:hidden">')}</div>`);
        cur = '';
      };
      draw(title, 'Choose a 4-digit PIN.');
      s.el.addEventListener('click', async (e) => {
        const k = e.target.closest('[data-k]'); if (!k || k.disabled) return;
        const v = k.dataset.k;
        if (v === 'del') cur = cur.slice(0, -1); else if (v !== 'bio' && cur.length < 4) cur += v;
        $$('#spDots i', s.el).forEach((d, n) => d.classList.toggle('on', n < cur.length));
        if (cur.length < 4) return;
        if (!first) { first = cur; setTimeout(() => draw('Confirm your PIN', 'Enter the same 4 digits again.'), 150); return; }
        if (cur !== first) { first = ''; setTimeout(() => { draw(title, "The PINs didn't match. Try again."); $('#spMsg', s.el).innerHTML = ''; }, 150); App.native.haptic('error'); return; }
        const pin = cur; resolve(pin); s.close();
      });
    });
  }

  /* ---------- turning it on / off (used by Me and by the "open the app faster?" prompt) ---------- */
  App.lock.turnOn = async () => {
    const pin = await pinSetup({ title: 'Create a PIN' });
    if (!pin) return false;
    await App.lock.setPin(pin);
    let useBio = false;
    if (await bio.available()) useBio = await bio.verify('Use your fingerprint to unlock Traydaz');   // proves it works before we rely on it
    App.lock.enable(useBio);
    ui.toast(useBio ? 'App lock is on (fingerprint + PIN)' : 'App lock is on (PIN)', 'ok');
    App.markStale('me'); App.refresh('me', true);
    return true;
  };
  App.lock.changePin = async () => {
    const pin = await pinSetup({ title: 'New PIN' });
    if (!pin) return;
    await App.lock.setPin(pin); ui.toast('PIN changed', 'ok');
  };

  /* After sign-in: offer the app lock once (never nags if they say no). */
  App.lock.offer = () => {
    if (App.lock.enabled || App.store.get('lock_asked')) return;
    App.store.set('lock_asked', true);
    setTimeout(async () => {
      const bioOk = await bio.available();
      const s = ui.sheet({});
      s.set(`<div class="res"><div class="res-ic ok">${ui.icon(bioOk ? 'fingerprint' : 'lock')}</div><h3>Open the app faster?</h3>
        <p>${bioOk ? 'Use your fingerprint or a PIN to open the app, so you stay signed in and never have to type your password again on this phone.' : 'Use a 4-digit PIN to open the app, so you stay signed in and never have to type your password again on this phone.'}</p></div>
        <div class="btn-col"><button class="btn btn-primary tap" id="lk-yes">Turn on app lock</button><button class="btn btn-outline tap" id="lk-no">Not now</button></div>`);
      $('#lk-no', s.el).addEventListener('click', () => s.close());
      $('#lk-yes', s.el).addEventListener('click', () => { s.close(); App.lock.turnOn(); });
    }, 900);
  };

  /* The Me-screen sheet. */
  App.actions.applock = async () => {
    const on = App.lock.enabled, bioOk = await bio.available();
    const s = ui.sheet({});
    const sw = (id, v) => `<label class="sw"><input type="checkbox" id="${id}" ${v ? 'checked' : ''} /><span></span></label>`;
    s.set(`<h3 class="sheet-title">App lock</h3><p class="sheet-sub">Open the app with ${bioOk ? 'your fingerprint or ' : ''}a PIN. You stay signed in on this phone, so there is no need to type your password each time.</p>
      <div class="setrow"><div><b>Lock the app</b><small>${on ? 'On' : 'Off'}</small></div>${sw('al-on', on)}</div>
      ${on && bioOk ? `<div class="setrow"><div><b>Use fingerprint / face</b><small>Your PIN always works too</small></div>${sw('al-bio', App.lock.bioOn)}</div>` : ''}
      ${on ? '<div class="btn-col"><button class="btn btn-tonal tap" id="al-pin">Change PIN</button></div>' : ''}
      <p class="note">If you forget your PIN you can sign in again with your password.</p>`);
    $('#al-on', s.el).addEventListener('change', async (e) => {
      if (e.target.checked) { s.close(); const ok = await App.lock.turnOn(); if (!ok) App.refresh('me', true); }
      else if (await ui.confirm({ title: 'Turn off app lock?', message: 'The app will open without a PIN or fingerprint. You will be signed out after a short time of not using it.', ok: 'Turn off', danger: true })) { App.lock.disable(); s.close(); App.refresh('me', true); ui.toast('App lock is off'); }
      else e.target.checked = true;
    });
    const b = $('#al-bio', s.el);
    if (b) b.addEventListener('change', async (e) => {
      if (e.target.checked && !(await bio.verify('Confirm your fingerprint'))) { e.target.checked = false; return ui.toast('Could not verify your fingerprint', 'err'); }
      App.lock.setBio(e.target.checked);
    });
    const p = $('#al-pin', s.el); if (p) p.addEventListener('click', () => { s.close(); App.lock.changePin(); });
  };
})();
