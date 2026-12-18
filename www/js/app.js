/* App shell: tabs, page stack, back button, theme, data refresh, boot sequence. */
(() => {
  'use strict';
  const { $, $$, sleep } = App;
  const ui = App.ui, cfg = App.cfg, S = App.state;
  const P = (window.Capacitor && window.Capacitor.Plugins) || {};
  const TABS = [['home', 'Home', 'nav-home'], ['shop', 'Buy', 'nav-buy'], ['orders', 'Orders', 'nav-orders'], ['support', 'Support', 'nav-support'], ['me', 'Me', 'nav-me']];
  const rendered = {}, stale = {};
  let cur = 'home';
  App.screens.support.once = true;

  /* ---------- tabs ---------- */
  App.markStale = (...n) => n.forEach((x) => { stale[x] = true; });
  App.refresh = (name, force) => {
    const sc = App.screens[name], root = $('#tab-' + name);
    if (!sc || (rendered[name] && sc.once && !force)) return;
    const top = root.scrollTop;
    root.innerHTML = sc.render();
    if (sc.mount) sc.mount(root);
    root.scrollTop = top;
    rendered[name] = true; stale[name] = false;
  };
  App.tab = (name) => {
    if (name === cur) { $('#tab-' + name).scrollTo({ top: 0, behavior: 'smooth' }); return; }
    cur = name;
    $$('.tab').forEach((t) => t.classList.toggle('on', t.id === 'tab-' + name));
    $$('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
    if (!rendered[name] || stale[name]) App.refresh(name);
  };

  /* ---------- pushed pages ---------- */
  App.nav = {
    stack: [],
    push(html) {
      const p = document.createElement('div');
      p.className = 'page'; p.innerHTML = html;
      $('#stack').appendChild(p);
      requestAnimationFrame(() => requestAnimationFrame(() => p.classList.add('in')));
      App.nav.stack.push(p);
      return p;
    },
    pop() {
      const p = App.nav.stack.pop(); if (!p) return;
      p.classList.remove('in'); setTimeout(() => p.remove(), 450);
    },
    closeAll() { while (App.nav.stack.length) App.nav.pop(); },
  };

  /* ---------- theme ---------- */
  App.setTheme = (mode) => {
    document.documentElement.dataset.theme = mode;
    App.store.set('theme', mode);
    App.native.statusBar(mode === 'dark');
    ['home', 'me'].forEach((n) => rendered[n] && App.refresh(n, true));
  };

  /* ---------- global tap routing ---------- */
  document.addEventListener('click', (e) => {
    const t = e.target; let el;
    if ((el = t.closest('[data-back]'))) { const page = el.closest('.page'); if (!(page && page._stepBack && page._stepBack())) App.nav.pop(); return; }
    if ((el = t.closest('[data-tab]'))) { App.tab(el.dataset.tab); return; }
    if (t.closest('[data-store]') || t.closest('.tk[data-plan]')) return; // network stores and plan tickets: store.js
    if ((el = t.closest('[data-svc-go]'))) { App.openShop(null, el.dataset.svcGo); return; }
    if ((el = t.closest('[data-shop]'))) { App.openShop(el.dataset.shop, 'data'); return; }
    if ((el = t.closest('[data-url]'))) { const u = el.dataset.url; App.native.open(u.startsWith('/') ? cfg.SITE + u : u); return; }
    if ((el = t.closest('[data-order]'))) { App.screens.orders.open(el.dataset.order); return; }
    if ((el = t.closest('[data-act]'))) { const fn = App.actions[el.dataset.act]; if (fn) fn(el, e); }
  });
  Object.assign(App.actions, {
    theme: () => App.setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'),
    agent: () => App.agent.open(),
    // Refresh only the balance: the icon spins while it loads, then the amount changes in place (no screen redraw).
    reload: async () => {
      const b = document.getElementById('reloadBal');
      if (!b || b.classList.contains('rotating')) return;
      b.classList.add('rotating');
      const [w] = await Promise.all([App.api('/wallet'), App.sleep(700)]);
      b.classList.remove('rotating');
      if (!w.ok) return ui.toast('Could not refresh. Check your connection.', 'err');
      S.wallet = w.data.data || w.data;
      if (App.isAgent()) App.api('/agent/wallet').then((aw) => { if (aw.ok) S.agentWallet = aw.data.data || aw.data; });
      const amt = document.getElementById('wcAmt');
      if (amt && !App.store.get('hide_balance', false)) {
        amt.textContent = App.fmt.money(S.wallet.balance, S.wallet.symbol);
        amt.classList.remove('bump'); void amt.offsetWidth; amt.classList.add('bump');
      }
      App.native.haptic('light');
    },
    reloadOrders: async () => {
      const b = document.getElementById('reloadOrd'); if (b) b.classList.add('rotating');
      try { await App.screens.orders.mount(); await App.refreshData(); ui.toast('Updated', 'ok'); } catch (_) { ui.toast('Could not refresh. Check your connection.', 'err'); }
      const n = document.getElementById('reloadOrd'); if (n) n.classList.remove('rotating');
    },
    eye: () => { App.store.set('hide_balance', !App.store.get('hide_balance', false)); App.refresh('home', true); },
  });

  /* ---------- Android back button ---------- */
  App.back = () => {
    if (S.locked) return true;                              // the lock screen can't be dismissed with Back
    const sh = ui.sheets[ui.sheets.length - 1];
    if (sh) { if (!sh.persistent) sh.close(); return true; }
    const page = App.nav.stack[App.nav.stack.length - 1];
    if (page) { if (!(page._stepBack && page._stepBack())) App.nav.pop(); return true; }
    if (!$('#onboard').hidden) return App.onboarding.back ? App.onboarding.back() : false;
    if (cur !== 'home') { App.tab('home'); return true; }
    return false;
  };
  let lastBack = 0;
  if (P.App) P.App.addListener('backButton', () => {
    if (App.back()) return;
    if (Date.now() - lastBack < 1800) App.native.exit(); else { lastBack = Date.now(); ui.toast('Press back again to exit'); }
  });

  /* ---------- data ---------- */
  // Payment methods and guest checkout for the selected country's currency.
  App.loadPublic = async () => {
    const r = await App.api('/settings/public', { auth: false });
    if (r.ok) {
      S.guestEnabled = !!r.data.guest_checkout_enabled; S.gateways = r.data.payment_gateways || [];
      App.store.set('cache_public', { guest: S.guestEnabled, gateways: S.gateways, links: r.data.app_links || {} });
      // Store links come from Admin > Settings (the same ones the website's badges use).
      const L = r.data.app_links || {};
      if (L.play_store && !cfg.PLAY_STORE_URL) cfg.PLAY_STORE_URL = L.play_store;
      if (L.app_store && !cfg.APP_STORE_URL) cfg.APP_STORE_URL = L.app_store;
    }
    return r.ok;
  };
  App.loadCatalog = async () => { await App.screens.shop.load(true); };

  App.refreshData = async () => {
    if (!App.session.loggedIn) return;
    // All at once (the agent wallet too, when we already know they're an agent), then kept on the phone so the
    // next launch shows the dashboard straight away while fresh numbers load.
    const wasAgent = App.isAgent();
    const [me, w, o, aw0] = await Promise.all([App.api('/me'), App.api('/wallet'), App.api('/orders', { query: { per_page: 30 } }), wasAgent ? App.api('/agent/wallet') : null]);
    if (me.ok) { S.user = me.data.data || me.data; App.store.set('user', S.user); }
    const aw = aw0 || (App.isAgent() ? await App.api('/agent/wallet') : null);
    if (aw && aw.ok) { S.agentWallet = aw.data.data || aw.data; App.store.set('cache_agent_wallet', S.agentWallet); }
    if (w.ok) { S.wallet = w.data.data || w.data; App.store.set('cache_wallet', S.wallet); }
    if (o.ok) { S.orders = o.data.data; App.store.set('cache_orders', (S.orders || []).slice(0, 30)); }
    App.markStale('home', 'orders', 'me');
    ['home', 'me'].forEach((n) => { if (rendered[n] && $('#tab-' + n).classList.contains('on')) App.refresh(n, true); });
  };
  App.onSessionLost = (code) => { ui.toast(code === 'idle_timeout' ? 'You were signed out after a while of not using the app. Please log in again.' : 'You were logged out. Please log in again.'); ['home', 'orders', 'me'].forEach((n) => rendered[n] && App.refresh(n, true)); };

  /* ---------- keep the field being typed in above the keyboard ---------- */
  document.addEventListener('focusin', (e) => {
    const el = e.target;
    if (!el.matches || !el.matches('input:not([type=checkbox]):not([type=radio]), textarea, select')) return;
    setTimeout(() => { if (document.activeElement === el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 350);
  });

  /* ---------- offline notice: a slim bar while there's no connection; everything refreshes once it's back ---------- */
  const netBar = document.createElement('div');
  netBar.id = 'netBar'; netBar.setAttribute('role', 'status'); netBar.setAttribute('aria-live', 'polite');
  netBar.innerHTML = `${ui.icon('wifi-off')}<span>You're offline. We'll reconnect automatically.</span>`;
  document.body.appendChild(netBar);
  let wasOffline = false;
  const setOnline = (on) => {
    document.documentElement.classList.toggle('is-offline', !on);
    if (!on) { wasOffline = true; return; }
    if (!wasOffline) return;
    wasOffline = false;
    ui.toast('Back online', 'ok');
    if (!(S.gateways || []).length) App.loadPublic();
    App.refreshData();
    App.markStale('home', 'orders', 'me');
    const active = ($('.tab.on') || {}).id; if (active) App.refresh(active.replace('tab-', ''), true);
  };
  window.addEventListener('offline', () => setOnline(false));
  window.addEventListener('online', () => setOnline(true));
  if (P.Network) {
    Promise.resolve(P.Network.addListener('networkStatusChange', (st) => setOnline(!!st.connected))).catch(() => {});
    Promise.resolve(P.Network.getStatus()).then((st) => st && !st.connected && setOnline(false)).catch(() => {});
  } else if (navigator.onLine === false) setOnline(false);

  /* ---------- pull to refresh on Home, Orders and Me ---------- */
  const PULL = { home: () => App.refreshData().then(() => App.refresh('home', true)), orders: () => App.actions.reloadOrders(), me: () => App.refreshData().then(() => App.refresh('me', true)) };
  Object.keys(PULL).forEach((name) => {
    const root = document.getElementById('tab-' + name); if (!root) return;
    const ind = document.createElement('div'); ind.className = 'ptr'; ind.innerHTML = ui.icon('refresh');
    root.parentNode.appendChild(ind);
    let y0 = null, dy = 0, busy = false;
    const reset = () => { ind.style.transform = ''; ind.style.opacity = ''; ind.classList.remove('ready'); };
    root.addEventListener('touchstart', (e) => { if (busy || root.scrollTop > 0 || !root.classList.contains('on') || App.nav.stack.length) { y0 = null; return; } y0 = e.touches[0].clientY; dy = 0; }, { passive: true });
    root.addEventListener('touchmove', (e) => {
      if (y0 === null) return;
      dy = Math.max(0, e.touches[0].clientY - y0);
      if (root.scrollTop > 0) { y0 = null; reset(); return; }
      const d = Math.min(90, dy * 0.5);
      ind.style.opacity = String(Math.min(1, d / 50));
      ind.style.transform = `translate(-50%, ${d}px) rotate(${d * 4}deg)`;
      const ready = d >= 60; if (ready !== ind.classList.contains('ready')) { ind.classList.toggle('ready', ready); if (ready) App.native.haptic('light'); }
    }, { passive: true });
    root.addEventListener('touchend', async () => {
      if (y0 === null) return; y0 = null;
      if (!ind.classList.contains('ready')) { reset(); return; }
      if (!App.session.loggedIn && name !== 'orders') { reset(); return; }
      busy = true; ind.classList.add('spin'); ind.style.transform = 'translate(-50%, 60px)';
      try { await PULL[name](); } catch (_) {}
      busy = false; ind.classList.remove('spin'); reset();
    });
  });

  const parts = (v) => String(v).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const newer = (a, b) => { const x = parts(a), y = parts(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
  App.checkUpdate = async () => {
    if (cfg.UPDATE_CHECK !== 'github' || !cfg.REPO || cfg.REPO.startsWith('__')) return null;   // store builds are updated by the stores
    try {
      const r = await fetch(`https://api.github.com/repos/${cfg.REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
      if (!r.ok) return null;
      const rel = await r.json(), v = String(rel.tag_name || '').replace(/^v/, '');
      if (!v || !newer(v, S.version) || !(rel.assets || []).some((a) => a.name === cfg.APK_NAME)) return null;
      S.update = { version: v, url: `${cfg.SITE || 'https://traydaz.com.ng'}/download` };   // our own address: the file's real location (GitHub) is never shown
      App.markStale('home');
      return S.update;
    } catch (_) { return null; }
  };

  /* ---------- boot ---------- */
  (async function boot() {
    await App.store.init();
    App.session.load();
    const saved = App.store.get('theme');
    const mode = saved === 'dark' ? 'dark' : 'light';   // light unless the person chose dark
    document.documentElement.dataset.theme = mode;
    App.native.statusBar(mode === 'dark');
    S.version = await App.native.version();

    $('#nav').innerHTML = TABS.map(([k, label, ic], i) => `<button class="tap${i ? '' : ' on'}" data-tab="${k}" data-quiet="1"><span class="pillbg">${ui.icon(ic)}</span><span>${label}</span></button>`).join('');
    setTimeout(() => App.native.hideSplash(), 120);

    // The country the person chose (kept on the phone). First launch has none yet: onboarding asks.
    S.country = 'NG'; App.store.set('country', 'NG'); // Traydaz is Nigeria-only
    const cached = App.store.get('countries_cache'); if (cached && cached.length) S.countries = cached;

    // Fast start: what the phone saved last time is shown at once; fresh data loads behind it.
    const warmFromCache = () => {
      const pub = App.store.get('cache_public');
      if (pub) { S.guestEnabled = !!pub.guest; S.gateways = pub.gateways || []; }
      const svc = App.store.get('cache_services');
      if (svc && svc.data && !S.services.loaded) S.services = Object.assign({}, svc.data, { loaded: null, info: svc.info });   // shown now, reloaded below
      const sc = App.store.get('cache_showcase'); if (sc && !S.showcase) S.showcase = { at: 0, data: sc };
      if (App.session.loggedIn) {
        S.wallet = S.wallet || App.store.get('cache_wallet') || null;
        S.orders = S.orders || App.store.get('cache_orders') || null;
        S.agentWallet = S.agentWallet || App.store.get('cache_agent_wallet') || null;
      }
      return !!(svc && svc.data && (!App.session.loggedIn || App.store.get('cache_wallet')));
    };
    const haveCache = warmFromCache();
    // One round of requests, all at the same time (no second round after it).
    const fresh = Promise.all([App.country.load(), App.loadPublic(), App.refreshData(), App.screens.shop.load(true)]).catch(() => null);
    // Returning people: just long enough for the logo to draw. First launch: wait for the data (at most 3.5s).
    await Promise.all([sleep(haveCache ? cfg.MIN_SPLASH_MS : 700), haveCache ? null : Promise.race([fresh, sleep(3500)])]);

    let after = 'home';
    if (!App.store.get('onboarded')) {
      $('#splash').classList.add('out');
      after = await App.onboarding.run();                       // intro slides (the data keeps loading meanwhile)
      await Promise.race([fresh, sleep(2500)]);
    }
    // Signed-in people with the app lock on must unlock before they see anything.
    if (App.lock.enabled) { await App.lock.show(); }
    $('#main').hidden = false;
    TABS.forEach(([k]) => { if (k === 'home') App.refresh('home'); });
    $('#splash').classList.add('out');
    setTimeout(() => ($('#splash').hidden = true), 700);
    if (after === 'login') setTimeout(() => App.screens.login.open(), 250);
    // When the fresh data lands, redraw what's on screen (only if the person is still looking at it).
    if (haveCache) {
      const spin = document.querySelector('#tab-home .wc-label button'); if (spin) spin.classList.add('rotating');
      fresh.then(() => {
        App.markStale('home', 'orders', 'me', 'shop');
        const active = ($('.tab.on') || {}).id;
        if (active && !App.nav.stack.length && !ui.sheets.length) App.refresh(active.replace('tab-', ''), true);
        const sp = document.querySelector('#tab-home .wc-label button'); if (sp) sp.classList.remove('rotating');
      });
    }
    App.checkUpdate().then((u) => { if (u && cur === 'home') App.refresh('home', true); });
  })();
})();
