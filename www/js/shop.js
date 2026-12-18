/* Buy tab: everything the selected country sells (data, airtime, cable TV, electricity, exam pins).
   Each choice ends in the same checkout screen (checkout.js). */
(() => {
  'use strict';
  const { $, $$, esc } = App;
  const ui = App.ui, fmt = App.fmt, S = App.state;

  const SERVICES = [
    ['data', 'Data', 'data'], ['airtime', 'Airtime', 'phone'], ['cable', 'Cable TV', 'tv'],
    ['electricity', 'Electricity', 'zap'], ['exam', 'Exam pins', 'cap'],
  ];
  const enabled = () => SERVICES.filter(([k]) => App.country.has(k));
  const digitsOf = () => App.country.get().phone_digits || 10;
  const phoneOk = (v) => new RegExp('^\\d{' + digitsOf() + '}$').test(v);
  const phoneHint = () => (App.country.get().dial_code === '233' ? '0241234567' : App.country.get().dial_code === '234' ? '08031234567' : '0'.repeat(digitsOf()));
  const field = (id, label, attrs = '', end = '') => `<label class="field"><span>${esc(label)}</span><div class="inp"><input id="${id}" ${attrs} />${end}</div></label>`;
  const phoneField = (id, label) => field(id, label, `inputmode="numeric" maxlength="${digitsOf()}" placeholder="${phoneHint()}" autocomplete="off"`);
  const list = (items, name, sel) => `<div class="opts">${items.map((it) => `<button class="opt tap${String(it.id) === String(sel) ? ' on' : ''}" data-${name}="${esc(it.id)}" data-quiet="1"><span>${esc(it.name)}</span>${it.price != null ? `<b>${fmt.money(it.price)}</b>` : ''}</button>`).join('')}</div>`;
  const chips = (items, name, sel) => `<div class="chips">${items.map((it) => `<button class="chip2 tap${String(it.id) === String(sel) ? ' on' : ''}" data-${name}="${esc(it.id)}" data-quiet="1">${esc(it.name)}</button>`).join('')}</div>`;
  const pick = (root, name, cb) => root.addEventListener('click', (e) => {
    const b = e.target.closest(`[data-${name}]`); if (!b) return;
    $$(`[data-${name}]`, root).forEach((x) => x.classList.toggle('on', x === b)); cb(b.dataset[name]);
  });
  const showErr = (el, t) => { $('#fErr', el).innerHTML = t ? `<div class="err-msg">${esc(t)}</div>` : ''; if (t) App.native.haptic('error'); };

  const shop = (App.screens.shop = {
    svc: 'data', net: null,

    render() {
      const svcs = enabled();
      if (!svcs.some(([k]) => k === shop.svc)) shop.svc = 'data';
      const c = App.country.get();
      return `<div class="stag">
        <div class="shop-head"><div><h1 class="page-title">Buy</h1><p class="page-sub">Every network, prices in naira</p></div>
</div>
        ${svcs.length > 1 ? `<div class="svcs svcs-art">${svcs.map(([k, l]) => `<button class="tap${k === shop.svc ? ' on' : ''}" data-svc="${k}" data-quiet="1">${ui.art(k)}<span>${l}</span></button>`).join('')}</div>` : ''}
        <div id="svcBody"></div></div>`;
    },
    mount(root) {
      if (!root._bound) root.addEventListener('click', (e) => {
        const sv = e.target.closest('[data-svc]'); if (sv) { App.native.haptic('light'); shop.svc = sv.dataset.svc; $$('.svcs button', root).forEach((b) => b.classList.toggle('on', b === sv)); shop.paint(); return; }
        const n = e.target.closest('[data-net]'); if (n) { App.native.haptic('light'); shop.net = n.dataset.net; shop.paint(); return; }
        const b = e.target.closest('[data-bundle]'); if (b) { const net = shop.currentNet(); shop.buyData(net, net.bundles.find((x) => String(x.id) === b.dataset.bundle)); return; }
        if (e.target.closest('[data-retry]')) shop.load(true).then(shop.paint);
        const f = e.target.closest('[data-form]'); if (f) shop.form(f.dataset.form);
      });
      root._bound = true;
      shop.load().then(shop.paint);
      shop.paint();
    },

    /* ---------- the country's catalogue (one call) ---------- */
    async load(force) {
      const key = S.country + '|' + (App.agentMode(S.country) ? 'agent' : 'customer');      // agents see agent prices in their own country
      if (S.services.loaded === key && !force) return true;
      const r = await App.api('/services', { auth: App.session.loggedIn });
      if (!r.ok) { shop.loadError = r.error; return false; }
      S.services = Object.assign({}, r.data.services, { loaded: key, info: r.data.country });
      App.store.set('cache_services', { data: r.data.services, info: r.data.country });   // shown at once on the next launch
      shop.loadError = null;
      return true;
    },
    currentNet() {
      const nets = (S.services.data && S.services.data.networks) || [];
      return nets.find((n) => n.slug === shop.net) || nets[0] || null;
    },

    paint() {
      const root = $('#tab-shop'), body = root && $('#svcBody', root); if (!body) return;
      const c = App.country.get();
      if (c.coming_soon) { body.innerHTML = ui.empty('info', c.name + ' is coming soon', 'We are not live there yet. Choose another country to keep buying.', '<button class="btn btn-primary btn-sm tap" data-act="country">Change country</button>'); return; }
      if (!S.services.loaded || S.services.loaded.split('|')[0] !== S.country) {
        body.innerHTML = shop.loadError ? ui.empty('wifi-off', 'Could not load', shop.loadError, '<button class="btn btn-tonal btn-sm tap" data-retry="1">Try again</button>') : `<div class="grid">${Array.from({ length: 6 }, () => '<div class="bun"><i class="sk-av" style="width:100%;height:96px;border-radius:14px"></i></div>').join('')}</div>`;
        return;
      }
      if (shop.svc === 'data') return shop.paintData(body);
      const tiles = {
        airtime: ['Top up airtime', 'Send airtime to any number in ' + c.name + '.', 'phone'],
        cable: ['Pay for cable TV', 'Renew a decoder / smartcard subscription.', 'tv'],
        electricity: ['Buy electricity', 'Prepaid tokens and postpaid bills.', 'zap'],
        exam: ['Buy exam pins', 'Results checkers and exam vouchers.', 'cap'],
      }[shop.svc];
      body.innerHTML = `<div class="card svc-card"><span class="ci ci-art">${ui.art(shop.svc)}</span><h3>${tiles[0]}</h3><p>${tiles[1]}</p><button class="btn btn-primary tap" data-form="${shop.svc}">Continue</button></div>`;
    },

    /* ---------- data ---------- */
    paintData(body) {
      const nets = (S.services.data && S.services.data.networks) || [];
      if (!nets.length) { body.innerHTML = ui.empty('data', 'No bundles right now', 'Please check again shortly.'); return; }
      const cur = shop.currentNet(); shop.net = cur.slug;
      const m = App.netMeta(cur.slug, cur.tag);
      body.innerHTML = `<div class="nets nets-logo">${nets.map((n) => { const nm = App.netMeta(n.slug, n.tag); return `<button class="tap${n.slug === cur.slug ? ' on' : ''}" data-net="${esc(n.slug)}" data-quiet="1">${nm.logo ? `<img src="${esc(nm.logo)}" alt="" />` : ''}<span>${esc(n.name)}</span></button>`; }).join('')}</div>
        <div class="grid">${cur.bundles.map((b, i) => `
          <button class="bun tap" data-bundle="${b.id}" style="--i:${i}">
            <div class="bun-top">${ui.netBadge(m)}${App.validity(b) ? `<span class="keep">${esc(App.validity(b))}</span>` : ''}</div>
            <div class="size">${esc(b.label)}</div>${b.plan_type ? `<div class="ptype">${esc(b.plan_type)}</div>` : ''}
            <div class="bun-bot"><span class="price">${b.price % 1 ? fmt.money(b.price) : App.cfg_naira(b.price)}</span><span class="go">${ui.icon('arrow-right')}</span></div>
          </button>`).join('')}</div>`;
    },
    buyData(net, b) {
      if (!b) return;
      const m = App.netMeta(net.slug, net.tag), s = ui.sheet({});
      s.set(`<div style="display:flex;align-items:center;gap:14px">${ui.netBadge(m)}
        <div><h3 class="sheet-title">${esc(b.label)} ${esc(net.name)}</h3><p class="sheet-sub" style="margin-top:2px">${esc([b.plan_type, App.validity(b)].filter(Boolean).join(' · '))}</p></div></div>
        ${phoneField('num', 'Recipient number')}<div id="fErr"></div>
        <div class="btn-col" style="margin-top:12px"><button class="btn btn-primary tap" id="go">Continue · ${fmt.money(b.price)}</button>
        <button class="btn btn-outline tap share-plan-btn" id="shr" type="button">${ui.icon('share')}<span>Share this plan</span></button></div>`);
      $('#shr', s.el).addEventListener('click', () => App.share.plan(b, net.slug));
      App.digits(s.el, '#num', digitsOf());
      $('#go', s.el).addEventListener('click', () => {
        const number = fmt.local($('#num', s.el).value);
        if (!phoneOk(number)) return showErr(s.el, `Enter the ${digitsOf()}-digit number that should receive the data.`);
        s.close();
        App.checkout.open({ service: 'data', data_bundle_id: b.id, number, amount: b.price, country: S.country, symbol: App.country.get().symbol,
          title: `${b.label} ${net.name}`, sub: [b.plan_type, App.validity(b)].filter(Boolean).join(' · '),
          badge: { tag: m.tag, bg: m.bg, fg: m.fg, name: net.name }, rows: [['Network', net.name], ['Bundle', b.label], ['Recipient', number]] });
      });
    },

    /* ---------- the other services: each is a small form, then the checkout ---------- */
    form(svc) {
      const d = S.services[svc]; if (!d) return ui.toast('Not available right now', 'err');
      ({ airtime, cable, electricity, exam }[svc])(d);
    },

    /* Finish paying for an order that is still waiting for payment (the same thing the website's email link does). */
    async resumeOrder(o) {
      const ref = o.payment_reference || o.ref;
      const gw = await App.pickGateway(o.amount);
      if (gw === undefined) return;
      const r = await App.api(`/orders/payment/${encodeURIComponent(ref)}/resume`, { method: 'POST', auth: false, body: gw ? { payment_method: gw } : {} });
      if (!r.ok) return ui.toast(r.error, 'err');
      if (!r.data.authorization_url) { ui.toast('This order is already paid. Checking its status…'); App.markStale('orders', 'home'); return App.refresh('orders', true); }
      App.checkout.reopen({ url: r.data.authorization_url, ref, order: o });
    },
  });

  /* Airtime: pick the network, the amount and the number. */
  function airtime(d) {
    const nets = d.networks || [], types = d.types || [{ key: 'VTU', min_amount: d.min_amount }];
    let net = nets[0] && nets[0].id, type = types[0].key;
    const s = ui.sheet({}), sym = App.country.get().symbol;
    s.set(`<h3 class="sheet-title">Buy airtime</h3>
      <div class="h-sec">Network</div>${chips(nets, 'an', net)}
      ${types.length > 1 ? `<div class="h-sec" style="margin-top:12px">Type</div>${chips(types.map((t) => ({ id: t.key, name: t.key })), 'at', type)}` : ''}
      ${field('amt', 'Amount (' + sym + ')', 'inputmode="decimal" placeholder="e.g. 100"')}
      <p class="note" id="pr" style="margin-top:6px"></p>
      ${phoneField('num', 'Phone number to top up')}<div id="fErr"></div>
      <div class="btn-col" style="margin-top:12px"><button class="btn btn-primary tap" id="go">Continue</button></div>`);
    pick(s.el, 'an', (v) => { net = Number(v); });
    pick(s.el, 'at', (v) => { type = v; calc(); });
    const min = () => (types.find((t) => t.key === type) || {}).min_amount || d.min_amount || 1;
    const amount = () => { const v = parseFloat($('#amt', s.el).value); return isFinite(v) ? v : 0; };
    const calc = () => { const a = amount(); $('#pr', s.el).textContent = a ? `You pay ${fmt.money(Math.round(a * (d.price_factor || 1) * 100) / 100)} · minimum ${fmt.money(min())}` : `Minimum ${fmt.money(min())}`; };
    $('#amt', s.el).addEventListener('input', calc); calc();
    App.digits(s.el, '#num', digitsOf());
    $('#go', s.el).addEventListener('click', () => {
      const a = amount(), number = fmt.local($('#num', s.el).value), n = nets.find((x) => x.id === net);
      if (!n) return showErr(s.el, 'Choose a network.');
      if (a < min()) return showErr(s.el, `The smallest airtime is ${fmt.money(min())}.`);
      if (!phoneOk(number)) return showErr(s.el, `Enter a valid ${digitsOf()}-digit phone number.`);
      const pay = Math.round(a * (d.price_factor || 1) * 100) / 100, m = App.netMeta(n.slug, n.tag);
      s.close();
      App.checkout.open({ service: 'airtime', number, amount: pay, country: S.country, symbol: sym,
        title: `${fmt.money(a)} airtime`, sub: `${n.name}${types.length > 1 ? ' · ' + type : ''}`, badge: { tag: m.tag, bg: m.bg, fg: m.fg, name: n.name },
        rows: [['Network', n.name], ['Airtime', fmt.money(a)], ['Phone number', number]], fields: { network_id: n.id, airtime_type: type, amount: a, recipient_number: number } });
    });
  }

  /* Checks a smartcard / meter before any money moves. */
  function verifier(s, path, getQuery, onOk) {
    const out = $('#vOut', s.el), btn = $('#vBtn', s.el);
    btn.addEventListener('click', async () => {
      const q = getQuery(); if (!q) return;
      ui.busy(btn, true, 'Checking');
      const r = await App.api(path, { auth: false, query: q });
      ui.busy(btn, false);
      if (!r.ok) { out.innerHTML = `<div class="err-msg">${esc(r.error)}</div>`; onOk(null); return; }
      if (!r.data.valid) { out.innerHTML = '<div class="err-msg">We could not find that number. Check it and try again.</div>'; onOk(null); return; }
      out.innerHTML = `<div class="ok-msg">${ui.icon('check')}<span>${esc(r.data.name || 'Number verified')}</span></div>`; onOk(r.data.name || 'Verified');
    });
  }

  function cable(d) {
    const provs = d.providers || [];
    if (!provs.length) return ui.toast('No cable packages right now', 'err');
    let pi = 0, pkg = null, verified = null;
    const s = ui.sheet({}), draw = () => {
      s.set(`<h3 class="sheet-title">Cable TV</h3>
        <div class="h-sec">Provider</div>${chips(provs.map((p, i) => ({ id: i, name: p.name })), 'cp', pi)}
        <div class="h-sec" style="margin-top:12px">Package</div>${list(provs[pi].packages, 'pk', pkg && pkg.id)}
        ${field('num', 'Smartcard / IUC number', 'inputmode="numeric" placeholder="Smartcard number" autocomplete="off"', '<button type="button" class="end linkbtn" id="vBtn">Verify</button>')}
        <div id="vOut"></div><div id="fErr"></div>
        <div class="btn-col" style="margin-top:12px"><button class="btn btn-primary tap" id="go">Continue</button></div>`);
      App.digits(s.el, '#num', 20);
      pick(s.el, 'pk', (v) => { pkg = provs[pi].packages.find((x) => String(x.id) === v); verified = null; $('#vOut', s.el).innerHTML = ''; });
      $('#num', s.el).addEventListener('input', () => { verified = null; $('#vOut', s.el).innerHTML = ''; });
      verifier(s, '/services/verify/smartcard', () => { if (!pkg) { showErr(s.el, 'Choose a package first.'); return null; } return { catalog_item_id: pkg.id, number: $('#num', s.el).value }; }, (n) => { verified = n; });
      s.el.querySelectorAll('[data-cp]').forEach((b) => b.addEventListener('click', () => { pi = Number(b.dataset.cp); pkg = null; verified = null; draw(); }));
      $('#go', s.el).addEventListener('click', () => {
        const num = $('#num', s.el).value.trim();
        if (!pkg) return showErr(s.el, 'Choose a package.');
        if (!/^\d{6,20}$/.test(num)) return showErr(s.el, 'Enter your smartcard / IUC number.');
        if (!verified) return showErr(s.el, 'Tap Verify to check the smartcard before paying.');
        s.close();
        App.checkout.open({ service: 'cable', number: num, amount: pkg.price, country: S.country, symbol: App.country.get().symbol,
          title: `${provs[pi].name} ${pkg.name}`, sub: verified, badge: { tag: 'TV', bg: '#04203F', fg: '#fff', name: provs[pi].name, art: 'cable' },
          rows: [['Provider', provs[pi].name], ['Package', pkg.name], ['Smartcard', num], ['Customer', verified]], fields: { catalog_item_id: pkg.id, recipient_number: num } });
      });
    };
    draw();
  }

  function electricity(d) {
    const cos = d.companies || [], types = d.meter_types || ['Prepaid', 'Postpaid'];
    if (!cos.length) return ui.toast('No electricity companies right now', 'err');
    let co = cos[0].id, mt = types[0], verified = null;
    const s = ui.sheet({}), sym = App.country.get().symbol;
    s.set(`<h3 class="sheet-title">Buy electricity</h3>
      <div class="h-sec">Company</div>${list(cos, 'co', co)}
      <div class="h-sec" style="margin-top:12px">Meter type</div>${chips(types.map((t) => ({ id: t, name: t })), 'mt', mt)}
      ${field('num', 'Meter number', 'inputmode="numeric" placeholder="Meter number" autocomplete="off"', '<button type="button" class="end linkbtn" id="vBtn">Verify</button>')}
      <div id="vOut"></div>
      ${field('amt', 'Amount (' + sym + ')', 'inputmode="decimal" placeholder="e.g. 1000"')}<p class="note" id="pr" style="margin-top:6px"></p>
      ${phoneField('ph', 'Your phone number (for the token)')}<div id="fErr"></div>
      <div class="btn-col" style="margin-top:12px"><button class="btn btn-primary tap" id="go">Continue</button></div>`);
    const reset = () => { verified = null; $('#vOut', s.el).innerHTML = ''; };
    pick(s.el, 'co', (v) => { co = Number(v); reset(); });
    pick(s.el, 'mt', (v) => { mt = v; reset(); });
    $('#num', s.el).addEventListener('input', reset);
    App.digits(s.el, '#num', 20); App.digits(s.el, '#ph', digitsOf());
    const amount = () => { const v = parseFloat($('#amt', s.el).value); return isFinite(v) ? v : 0; };
    const calc = () => { const a = amount(); $('#pr', s.el).textContent = a ? `You pay ${fmt.money(Math.round(a * (d.price_factor || 1) * 100) / 100)} · minimum ${fmt.money(d.min_amount)}` : `Minimum ${fmt.money(d.min_amount)}`; };
    $('#amt', s.el).addEventListener('input', calc); calc();
    verifier(s, '/services/verify/meter', () => ({ catalog_item_id: co, number: $('#num', s.el).value, meter_type: mt }), (n) => { verified = n; });
    $('#go', s.el).addEventListener('click', () => {
      const num = $('#num', s.el).value.trim(), a = amount(), ph = fmt.local($('#ph', s.el).value), c = cos.find((x) => x.id === co);
      if (!/^\d{6,20}$/.test(num)) return showErr(s.el, 'Enter your meter number.');
      if (!verified) return showErr(s.el, 'Tap Verify to check the meter before paying.');
      if (a < d.min_amount) return showErr(s.el, `The smallest amount is ${fmt.money(d.min_amount)}.`);
      if (!phoneOk(ph)) return showErr(s.el, `Enter a valid ${digitsOf()}-digit phone number.`);
      const pay = Math.round(a * (d.price_factor || 1) * 100) / 100;
      s.close();
      App.checkout.open({ service: 'electricity', number: num, amount: pay, country: S.country, symbol: sym,
        title: `${c.name} ${mt}`, sub: verified, badge: { tag: 'PWR', bg: '#E08A1E', fg: '#fff', name: c.name, art: 'electricity' },
        rows: [['Company', c.name], ['Meter', `${num} (${mt})`], ['Customer', verified], ['Units worth', fmt.money(a)]], fields: { catalog_item_id: co, meter_type: mt, recipient_number: num, amount: a, customer_phone: ph } });
    });
  }

  function exam(d) {
    const exams = d.exams || [];
    if (!exams.length) return ui.toast('No exam pins right now', 'err');
    let ex = exams[0], qty = 1;
    const s = ui.sheet({}), max = d.max_quantity || 10;
    s.set(`<h3 class="sheet-title">Exam pins</h3>
      <div class="h-sec">Exam</div>${list(exams, 'ex', ex.id)}
      <div class="setrow"><div><b>Quantity</b><small id="qt">${fmt.money(ex.price)} each</small></div>
        <div class="stepper"><button class="tap" id="qm" aria-label="Less">−</button><b id="qn">1</b><button class="tap" id="qp" aria-label="More">+</button></div></div>
      ${phoneField('num', 'Phone number (for the pins)')}<div id="fErr"></div>
      <div class="btn-col" style="margin-top:12px"><button class="btn btn-primary tap" id="go">Continue</button></div>`);
    const upd = () => { $('#qn', s.el).textContent = qty; $('#qt', s.el).textContent = `${fmt.money(ex.price)} each · ${fmt.money(ex.price * qty)}`; };
    pick(s.el, 'ex', (v) => { ex = exams.find((x) => String(x.id) === v); upd(); });
    $('#qm', s.el).addEventListener('click', () => { qty = Math.max(1, qty - 1); upd(); });
    $('#qp', s.el).addEventListener('click', () => { qty = Math.min(max, qty + 1); upd(); });
    App.digits(s.el, '#num', digitsOf());
    $('#go', s.el).addEventListener('click', () => {
      const number = fmt.local($('#num', s.el).value);
      if (!phoneOk(number)) return showErr(s.el, `Enter a valid ${digitsOf()}-digit phone number.`);
      s.close();
      App.checkout.open({ service: 'exam', number, amount: Math.round(ex.price * qty * 100) / 100, country: S.country, symbol: App.country.get().symbol,
        title: `${ex.name} ×${qty}`, sub: 'Delivered by email and in Orders', badge: { tag: 'EXAM', bg: '#17935A', fg: '#fff', name: ex.name, art: 'exam' },
        rows: [['Exam', ex.name], ['Quantity', String(qty)], ['Phone number', number]], fields: { catalog_item_id: ex.id, quantity: qty, recipient_number: number } });
    });
  }

  /* Home / other screens: jump to a service (and a network for data). */
  App.openShop = (slug, svc) => { if (svc) shop.svc = svc; if (slug) shop.net = slug; App.tab('shop'); App.refresh('shop', true); };
})();
