/* Core: global App object, storage, native bridge, API client, formatting. */
(() => {
  'use strict';
  const cfg = window.TDZ;
  const App = (window.App = {
    cfg, screens: {}, ui: {}, actions: {},
    state: { token: null, user: null, wallet: null, guestEnabled: true, gateways: [], networks: {}, bundles: {}, orders: null, guestOrders: [], update: null, version: '1.0.0', country: null, countries: [], services: {}, locked: false },
  });
  const Cap = window.Capacitor || {};
  const P = Cap.Plugins || {};
  App.isNative = !!(Cap.isNativePlatform && Cap.isNativePlatform());
  App.platform = Cap.getPlatform ? Cap.getPlatform() : 'web';       // 'android' | 'ios' | 'web'
  App.$ = (s, r = document) => r.querySelector(s);
  App.$$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  App.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  App.esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- storage (Capacitor Preferences, falls back to localStorage) ---------- */
  const KEYS = ['token', 'user', 'onboarded', 'theme', 'haptics', 'guest_profile', 'guest_orders', 'hide_balance', 'country', 'countries_cache', 'lock', 'pin', 'last_bg', 'last_number'];
  const mem = {};
  App.store = {
    async init() {
      for (const k of KEYS) {
        try {
          mem[k] = P.Preferences ? (await P.Preferences.get({ key: 'tdz_' + k })).value : localStorage.getItem('tdz_' + k);
        } catch (_) { mem[k] = null; }
      }
    },
    get(k, def = null) { try { return mem[k] == null ? def : JSON.parse(mem[k]); } catch (_) { return def; } },
    set(k, v) {
      mem[k] = JSON.stringify(v);
      try { P.Preferences ? P.Preferences.set({ key: 'tdz_' + k, value: mem[k] }) : localStorage.setItem('tdz_' + k, mem[k]); } catch (_) {}
    },
    remove(k) {
      delete mem[k];
      try { P.Preferences ? P.Preferences.remove({ key: 'tdz_' + k }) : localStorage.removeItem('tdz_' + k); } catch (_) {}
    },
  };

  /* ---------- native bridge (every call is safe in a normal browser too) ---------- */
  App.native = {
    open(url) {
      if (P.Browser) return P.Browser.open({ url, presentationStyle: 'popover' }).catch(() => window.open(url, '_blank'));
      window.open(url, '_blank');
    },
    openExternal(url) { App.native.open(url); },
    link(url) { window.location.href = url; },          // tel: / mailto:
    haptic(kind = 'light') {
      if (App.store.get('haptics', false) !== true || !P.Haptics) return;   // off until the person turns it on
      try {
        if (kind === 'success' || kind === 'error') P.Haptics.notification({ type: kind === 'success' ? 'SUCCESS' : 'ERROR' });
        else P.Haptics.impact({ style: kind === 'medium' ? 'MEDIUM' : 'LIGHT' });
      } catch (_) {}
    },
    async statusBar(dark) {
      if (!P.StatusBar) return;
      try { await P.StatusBar.setStyle({ style: dark ? 'DARK' : 'LIGHT' }); } catch (_) {}
    },
    hideSplash() { if (P.SplashScreen) P.SplashScreen.hide({ fadeOutDuration: 250 }).catch(() => {}); },
    exit() { if (P.App) P.App.exitApp(); },
    /* Opens the secure payment page straight away (Android: a Chrome tab on top of the app, iOS: Safari sheet) and
       calls onClose() when the person comes back by closing it. Paying is confirmed by the status check in pay.js,
       which also runs whenever the app comes back to the front. */
    async openPayment(url, { onClose } = {}) {
      // Only one payment page at a time: forget the previous one (its "closed" signal must not reach the new payment).
      if (App.native._payEnd) { try { App.native._payEnd(); } catch (_) {} App.native._payEnd = null; }
      if (P.Browser) {
        let subs = [], ended = false;
        const cleanup = () => { ended = true; subs.forEach((x) => { try { x.remove(); } catch (_) {} }); subs = []; };
        App.native._payEnd = cleanup;
        // Open FIRST, with nothing awaited before it.
        try { Promise.resolve(P.Browser.open({ url, presentationStyle: 'fullscreen', toolbarColor: '#04203F' })).catch((x) => { App.state.payErr = String((x && x.message) || x); window.open(url, '_blank'); }); }
        catch (_) { window.open(url, '_blank'); }
        try {
          Promise.resolve(P.Browser.addListener('browserFinished', () => { if (ended) return; const r = onClose ? onClose() : undefined; if (r !== false) cleanup(); }))
            .then((x) => { if (ended) { try { x.remove(); } catch (_) {} } else subs.push(x); }).catch(() => {});
        } catch (_) {}
        return { close: () => { cleanup(); try { Promise.resolve(P.Browser.close()).catch(() => {}); } catch (_) {} } };
      }
      window.open(url, '_blank');
      return { close: () => {} };
    },
    async version() {
      try { if (P.App) return (await P.App.getInfo()).version; } catch (_) {}
      return App.state.version;
    },
  };

  /* ---------- API client ---------- */
  App.api = async (path, { method = 'GET', body, query, auth = true, form } = {}) => {
    let url = cfg.API_BASE + path;
    if (query) {
      const qs = new URLSearchParams();
      Object.entries(query).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') qs.set(k, v); });
      if ([...qs].length) url += '?' + qs.toString();
    }
    const headers = { Accept: 'application/json' };
    if (form) body = form;                                  // multipart upload: let the browser set the boundary
    else if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (auth && App.state.token) headers.Authorization = 'Bearer ' + App.state.token;
    // Agent endpoints always speak for the agent's own country; everything else follows the country the person picked.
    const acct = App.state.user && App.state.user.country;
    if (path.startsWith('/agent') && acct) headers['X-Country'] = acct;
    else if (App.state.country) headers['X-Country'] = App.state.country;
    headers['X-App-Client'] = 'mobile';
    if (App.store.get('lock')) headers['X-App-Lock'] = '1';       // the phone is protected by fingerprint / PIN: the server keeps the session open longer

    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 30000);
    let res;
    try {
      const payload = body === undefined ? undefined : form ? body : JSON.stringify(body);
      try {
        res = await fetch(url, { method, headers, body: payload, signal: ctl.signal });
      } catch (e) {
        // File uploads: if the native HTTP layer can't send it, retry through the WebView's own fetch.
        if (form && window.CapacitorWebFetch) res = await window.CapacitorWebFetch(url, { method, headers, body: payload, signal: ctl.signal });
        else throw e;
      }
    } catch (_) {
      return { ok: false, status: 0, data: null, code: 'offline', error: "Can't reach the server. Check your internet connection." };
    } finally { clearTimeout(timer); }

    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (res.status === 401 && auth && App.state.token) { App.session.clear(); App.onSessionLost && App.onSessionLost(data && data.code); }
    if (!res.ok) {
      let msg = (data && data.message) || 'Something went wrong. Please try again.';
      if (data && data.errors) { const f = Object.values(data.errors)[0]; if (f && f[0]) msg = f[0]; }
      return { ok: false, status: res.status, data, code: data && data.code, error: msg };
    }
    return { ok: true, status: res.status, data, error: null };
  };

  /* ---------- session ---------- */
  App.session = {
    load() { App.state.token = App.store.get('token'); App.state.user = App.store.get('user'); },
    save(token, user) { App.state.token = token; App.state.user = user; App.store.set('token', token); App.store.set('user', user); },
    clear() { App.state.token = App.state.user = App.state.wallet = App.state.agentWallet = null; App.state.orders = null; App.store.remove('token'); App.store.remove('user'); App.store.remove('lock'); App.store.remove('pin'); App.state.locked = false; },
    get loggedIn() { return !!App.state.token; },
  };

  /* ---------- formatting ---------- */
  App.fmt = {
    // money(12) uses the selected country's symbol; money(12, '₦') or money(12, order) for another country's amount.
    money: (n, sym) => ((sym && typeof sym === 'object' ? sym.symbol : sym) || App.country.get().symbol) + Number(n || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    date: (iso) => iso ? new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).replace(/ /g, '\u00A0') : '',
    first: (name) => String(name || '').trim().split(/\s+/)[0] || '',
    initials: (name) => String(name || '?').trim().split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase(),
    label: (s) => { const t = String(s || '').replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); },
    // +233 24 123 4567 / 233241234567 -> 0241234567 (the same for any country: +234 803 123 4567 -> 08031234567)
    local: (v, c) => {
      const d = String(v || '').replace(/\D/g, ''), k = c || App.country.get(), dial = String(k.dial_code || ''), n = Number(k.phone_digits || 10);
      return dial && d.startsWith(dial) && d.length === dial.length + n - 1 ? '0' + d.slice(dial.length) : d;
    },
  };
  App.cfg_naira = (n) => (App.country.get().symbol || '₦') + Number(n || 0).toLocaleString('en-GB', { maximumFractionDigits: 0 });
  // Badge colours for a network. Pass the slug or the name; unknown networks get a neutral badge.
  App.netMeta = (name, tag) => {
    const k = String(name || '').toLowerCase().replace(/[\s_-]+/g, '');
    return cfg.NETWORKS[k] || { name: name || '?', tag: tag || String(name || '?').slice(0, 3).toUpperCase(), bg: '#04203F', fg: '#fff' };
  };

  /* ---------- country: the one the person picked (onboarding / Me), sent to the server on every call ---------- */
  App.country = {
    get() {
      const list = App.state.countries.length ? App.state.countries : cfg.FALLBACK_COUNTRIES;
      return list.find((c) => c.code === App.state.country) || list.find((c) => c.code === 'NG') || list[0];
    },
    has: (service) => { const c = App.country.get(); return !c.services || c.services.includes(service); },
    /* Loads the country list (cached on the phone so it still works offline). detect=true also asks where the phone is. */
    async load(detect) {
      const r = await App.api('/countries', { auth: false, query: detect ? { detect: 1 } : undefined });
      if (r.ok && r.data && r.data.data) {
        App.state.countries = r.data.data;
        App.store.set('countries_cache', r.data.data);
        return { ok: true, detected: r.data.detected || null, def: 'NG' };
      }
      const cached = App.store.get('countries_cache');
      if (cached && cached.length) App.state.countries = cached;
      return { ok: false, detected: null, def: 'NG' };
    },
    /* Switches country: clears what belongs to the old one and redraws the screens. */
    set(code) {
      if (App.state.country === code) return;
      App.state.country = code; App.store.set('country', code);
      App.state.networks = {}; App.state.bundles = {}; App.state.services = {}; App.state.bundlesFor = null;
      App.onCountryChanged && App.onCountryChanged(code);
    },
  };

  /* ---------- images: shrink a picked photo so uploads are small and always under the server limit ---------- */
  App.img = {
    prepare(file, maxPx = 1280, quality = 0.82) {
      return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file), img = new Image();
        img.onload = () => {
          const r = Math.min(1, maxPx / Math.max(img.width, img.height));
          const c = document.createElement('canvas'); c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          c.toBlob((b) => { URL.revokeObjectURL(url); b ? resolve(b) : reject(new Error('Could not read that image.')); }, 'image/jpeg', quality);
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image.')); };
        img.src = url;
      });
    },
  };
  // Whether the wallet can pay: a wallet is in the account's own country's currency and only pays for that country.
  App.walletUsable = () => !!(App.session.loggedIn && App.state.wallet && (!App.state.user || !App.state.user.country || App.state.user.country === App.state.country));
  App.isAgent = () => !!(App.state.user && App.state.user.agent_status === 'approved');
  // An approved agent buys at agent prices in their OWN country only (the server enforces it).
  App.agentMode = (country) => App.isAgent() && (!country || country === App.state.user.country);
  App.gatewaysFor = (price) => (App.state.gateways || []).filter((g) => !(g.min_amount > 0) || Number(price) + 0.001 >= g.min_amount);
  /* "Pay online" rows for every payment screen: one per switched-on gateway (Asbify = bank transfer to a
     one-time account). A gateway the amount is too small for stays listed but greyed out, with its minimum,
     so paying online never silently disappears. Each row: { v: key, t, sub, off, why }. */
  App.onlineOptions = (price, sym) => {
    const all = App.state.gateways || [], many = all.length > 1, amt = Number(price) || 0;
    return all.map((g) => {
      const low = g.min_amount > 0 && amt + 0.001 < g.min_amount;
      return {
        v: g.key, online: true, t: 'Pay online',
        sub: g.key === 'asbify' ? 'Bank transfer via Asbify' : (g.method || 'Card, transfer or USSD') + (g.label ? ' via ' + g.label : ''),
        off: low, why: low ? 'Pay online starts from ' + App.fmt.money(g.min_amount, sym || '₦') : '',
      };
    });
  };
  /* The gateway list is fetched at start-up; if that failed (offline), try again before showing a payment choice. */
  /* The smallest amount that can be paid online right now (the lowest gateway minimum), or 0 when none is listed. */
  App.onlineMin = () => { const m = (App.state.gateways || []).map((g) => Number(g.min_amount) || 0); return m.length ? Math.min(...m) : 0; };
  App.ensureGateways = async () => { if (!(App.state.gateways || []).length && App.loadPublic) { try { await App.loadPublic(); } catch (_) {} } };
  /* Keep a field to digits only, capped in length (phone numbers are 11 digits, bank account numbers 10). */
  App.digits = (root, sel, max = 10) => { App.$$(sel, root).forEach((el) => el.addEventListener('input', () => { const v = el.value.replace(/\D/g, '').slice(0, max); if (v !== el.value) el.value = v; })); };

  /* ---------- guest order history (kept on the device) ---------- */
  App.guestOrders = {
    list: () => App.store.get('guest_orders', []),
    upsert(o) {
      const list = App.guestOrders.list().filter((x) => x.ref !== o.ref);
      list.unshift(o);
      App.store.set('guest_orders', list.slice(0, 50));
    },
  };
})();
