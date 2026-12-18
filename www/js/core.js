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
  const KEYS = ['token', 'user', 'onboarded', 'theme', 'haptics', 'guest_profile', 'guest_orders', 'hide_balance', 'country', 'countries_cache', 'lock', 'pin', 'last_bg', 'last_number', 'lock_asked',
    // Saved copies shown at once on launch while fresh data loads (cleared on sign-out where they're personal).
    'cache_public', 'cache_services', 'cache_showcase', 'cache_wallet', 'cache_orders', 'cache_agent_wallet', 'cache_accounts'];
  const mem = {};
  App.store = {
    async init() {
      // All at once: on a phone each read is a trip to the native side, so reading them one by one adds up.
      await Promise.all(KEYS.map(async (k) => {
        try {
          mem[k] = P.Preferences ? (await P.Preferences.get({ key: 'tdz_' + k })).value : localStorage.getItem('tdz_' + k);
        } catch (_) { mem[k] = null; }
      }));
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


  /* ------------------------------------------------------------------
   * Loading spinners for every button, automatically.
   * When a tap on a button (or a form's submit) starts a server request, that button shows a spinner and
   * can't be tapped again until the request ends. It only appears when the wait is noticeable (over 0.2s),
   * so quick answers don't flicker. Buttons that already show their own spinner (setBtnLoading) are left
   * alone, as are cards, tabs and chips. Add data-no-spin to any element to opt out.
   * ------------------------------------------------------------------ */
  (function () {
    if (window.tdzAutoBusy) return;
    var last = null;
    var SKIP = '.tk,.ncard,.chip2,.nav button,.nav a,[role=tab],[data-quiet],[data-no-spin],.tk-shr,.share-opt,.pm-row,.sh-share,.back,[data-back],.eye,.pin-key,.key,.rotating';
    var css = document.createElement('style');
    css.textContent = '.tdz-busy{position:relative!important;color:transparent!important;pointer-events:none!important;cursor:progress!important}' +
      '.tdz-busy>*{visibility:hidden!important}' +
      '.tdz-busy::after{content:""!important;position:absolute!important;left:50%!important;top:50%!important;width:var(--busy-s,18px)!important;height:var(--busy-s,18px)!important;margin:calc(var(--busy-s,18px)/-2) 0 0 calc(var(--busy-s,18px)/-2)!important;border-radius:50%!important;border:2.5px solid var(--busy-c,currentColor)!important;border-right-color:transparent!important;background:none!important;opacity:1!important;transform:none!important;animation:tdz-busy-spin .7s linear infinite!important;visibility:visible!important;box-sizing:border-box!important}' +
      '@keyframes tdz-busy-spin{to{transform:rotate(360deg)}}' +
      '@media (prefers-reduced-motion:reduce){.tdz-busy::after{animation-duration:1.6s!important}}';
    (document.head || document.documentElement).appendChild(css);
  
    function pick(el) {
      if (!el || !el.closest) return null;
      var b = el.closest('button, a.btn, [role=button], input[type=submit], input[type=button], .btn');
      if (!b || b.matches(SKIP) || b.closest('[data-no-spin]')) return null;
      return b;
    }
    document.addEventListener('click', function (e) { var b = pick(e.target); last = b ? { el: b, t: Date.now() } : null; }, true);
    document.addEventListener('submit', function (e) {
      var b = pick(e.submitter || (e.target.querySelector && e.target.querySelector('[type=submit]')));
      if (b) last = { el: b, t: Date.now() };
    }, true);
  
    function start(el) {
      el._tdzBusy = (el._tdzBusy || 0) + 1;
      if (el._tdzBusy > 1) return;
      el._tdzBusyTimer = setTimeout(function () {
        if (!el._tdzBusy || !el.isConnected) return;
        var cs = getComputedStyle(el);
        el.style.setProperty('--busy-c', cs.color);
        el.style.setProperty('--busy-s', Math.max(12, Math.min(20, el.clientHeight - 14)) + 'px');
        el.classList.add('tdz-busy');
        el.setAttribute('aria-busy', 'true');
      }, 200);
    }
    function stop(el) {
      el._tdzBusy = Math.max(0, (el._tdzBusy || 1) - 1);
      if (el._tdzBusy) return;
      clearTimeout(el._tdzBusyTimer);
      el.classList.remove('tdz-busy');
      el.removeAttribute('aria-busy');
    }
  
    /** Wraps one request: shows the spinner on the button that started it (if any). */
    window.tdzAutoBusy = function (promise) {
      var el = last && Date.now() - last.t < 1500 ? last.el : null;
      if (!el || !el.isConnected || el.disabled || el.classList.contains('is-loading') || el.classList.contains('is-busy') || el.classList.contains('rotating') || el.getAttribute('aria-busy') === 'true' && !el._tdzBusy) return promise;
      var r = el.getBoundingClientRect();
      if (r.width * r.height > 48000) return promise;   // a big card, not a button
      start(el);
      var done = function () { stop(el); };
      Promise.resolve(promise).then(done, done);
      return promise;
    };
  })();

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
  // Every request shows a spinner on the button that started it (see the loading-spinner block above).
  { const raw = App.api; App.api = (path, opts) => window.tdzAutoBusy(raw(path, opts)); }

  /* ---------- session ---------- */
  App.session = {
    load() { App.state.token = App.store.get('token'); App.state.user = App.store.get('user'); },
    save(token, user) { App.state.token = token; App.state.user = user; App.store.set('token', token); App.store.set('user', user); },
    clear() { App.state.token = App.state.user = App.state.wallet = App.state.agentWallet = null; App.state.orders = null; App.store.remove('token'); App.store.remove('user'); App.store.remove('lock'); App.store.remove('pin'); ['cache_wallet', 'cache_orders', 'cache_agent_wallet', 'cache_services', 'cache_accounts'].forEach((k) => App.store.remove(k)); App.state.locked = false; },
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
  /** How long a plan lasts, in words: the server's label ("12 hours", "1 day", "30 days"), else worked out from the days. */
  App.validity = (b) => (b && b.validity_label) || (b && b.validity_days ? (Number(b.validity_days) === 1 ? '1 day' : b.validity_days + ' days') : '');

  /* ---------- sharing plans and stores (WhatsApp or copy link; links open the website's checkout) ---------- */
  App.share = {
    planLink: (b, slug) => ((window.TDZ && window.TDZ.SITE) || 'https://traydaz.com.ng') + '/network?n=' + encodeURIComponent(slug) + '&plan=' + encodeURIComponent(b.id),
    storeLink: (slug) => ((window.TDZ && window.TDZ.SITE) || 'https://traydaz.com.ng') + '/network?n=' + encodeURIComponent(slug),
    planText(b, slug) {
      const name = App.netMeta(slug).name, d = App.validity(b);
      const bits = [b.plan_type, d].filter(Boolean).join(', ');
      return `${name} ${App.ui.size ? App.ui.size(b.label || b.size_label) : (b.label || b.size_label)}${bits ? ' (' + bits + ')' : ''} for ₦${Number(b.price).toLocaleString('en-NG', { maximumFractionDigits: Number(b.price) % 1 ? 2 : 0 })} on Traydaz. Buy it here:`;
    },
    storeText: (slug) => `Cheap ${App.netMeta(slug).name} data plans and airtime on Traydaz, delivered in seconds:`,
    async copy(text) {
      try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; } } catch (_) {}
      const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;top:-100px;opacity:0';
      document.body.appendChild(t); t.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (_) {}
      t.remove(); return ok;
    },
    /* Opens WhatsApp (the app when installed) with the message ready to send. */
    whatsapp(text, url) {
      const wa = 'https://wa.me/?text=' + encodeURIComponent(text + ' ' + url);
      if (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) window.location.href = wa;   // Android hands wa.me to the WhatsApp app
      else window.open(wa, '_blank', 'noopener');
    },
    /* Bottom sheet: WhatsApp, Copy link, and the link itself. */
    open({ title, sub, text, url }) {
      const ui = App.ui, esc = App.esc, s = ui.sheet({});
      s.set(`<h3 class="sheet-title">${esc(title)}</h3>${sub ? `<p class="sheet-sub">${esc(sub)}</p>` : ''}
        <div class="share-grid">
          <button class="share-opt wa tap" data-sh="wa"><span class="share-ic">${ui.icon('whatsapp')}</span><b>WhatsApp</b></button>
          <button class="share-opt tap" data-sh="copy"><span class="share-ic">${ui.icon('link')}</span><b>Copy link</b></button>
        </div>
        <div class="share-url" aria-label="Link">${esc(url)}</div>`);
      s.el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-sh]'); if (!b) return;
        App.native.haptic('light');
        if (b.dataset.sh === 'wa') { App.share.whatsapp(text, url); s.close(); return; }
        const ok = await App.share.copy(url);
        ui.toast(ok ? 'Link copied. Paste it anywhere to share.' : 'Could not copy the link.', ok ? 'ok' : 'err');
        if (ok) s.close();
      });
    },
    plan(b, slug) { App.share.open({ title: 'Share this plan', sub: App.share.planText(b, slug).replace(/ Buy it here:$/, ''), text: App.share.planText(b, slug), url: App.share.planLink(b, slug) }); },
    store(slug) { const n = App.netMeta(slug).name; App.share.open({ title: `Share the ${n} store`, sub: `Every ${n} plan and airtime, with today's prices.`, text: App.share.storeText(slug), url: App.share.storeLink(slug) }); },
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
