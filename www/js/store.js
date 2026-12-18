/* Network stores (MTN, Airtel, Glo, 9mobile): a branded page per network with its data plans,
   hot deals and airtime. Also the pieces the Home tab shows: the network cards and the deals strip.
   Every purchase still ends in the one checkout screen (checkout.js). */
(() => {
  'use strict';
  const { $, $$, esc } = App;
  const ui = App.ui, fmt = App.fmt, S = App.state;
  const ORDER = ['mtn', 'airtel', 'glo', '9mobile'];
  const PREFIX = {
    mtn: ['0703', '0706', '0803', '0806', '0810', '0813', '0814', '0816', '0903', '0906', '0913', '0916', '0704', '07025', '07026'],
    airtel: ['0701', '0708', '0802', '0808', '0812', '0901', '0902', '0904', '0907', '0912', '0911'],
    glo: ['0705', '0805', '0807', '0811', '0815', '0905', '0915'],
    '9mobile': ['0809', '0817', '0818', '0908', '0909'],
  };
  const naira = (n) => '₦' + Number(n || 0).toLocaleString('en-NG', { maximumFractionDigits: Number(n) % 1 ? 2 : 0 });
  const days = (d) => (d ? (d === 1 ? '1 day' : d + ' days') : '');
  const nets = () => ((S.services.data && S.services.data.networks) || []).slice().sort((a, b) => (ORDER.indexOf(a.slug) + 1 || 9) - (ORDER.indexOf(b.slug) + 1 || 9));
  const meta = (slug, tag) => App.netMeta(slug, tag);
  const guess = (num) => { for (const k of ORDER) if (PREFIX[k].some((p) => num.startsWith(p))) return k; return null; };

  /* A plan as a price ticket (notched like a torn-off stub). */
  const ticket = (b, slug, i) => {
    const m = meta(slug);
    const perGb = b.size_mb >= 1024 ? Math.round(b.price / (b.size_mb / 1024)) : null;
    const badge = b.badge || b.deal_label || (b.is_deal ? 'Hot' : '');
    return `<button class="tk tap" data-plan="${b.id}" data-net="${esc(slug)}" style="--i:${i || 0};--a:${m.bg};--af:${m.fg}">
      <span class="tk-top"><span class="tk-net"><img src="${esc(m.logo || '')}" alt="" />${esc(m.name)}</span><span class="tk-shr" role="button" tabindex="0" aria-label="Share this plan">${ui.icon('share')}</span>${badge ? `<span class="tk-badge">${esc(badge)}</span>` : ''}</span>
      <span class="tk-size">${esc(App.ui.size ? App.ui.size(b.label) : b.label)}</span>
      <span class="tk-meta">${esc([b.plan_type, App.validity(b)].filter(Boolean).join(', '))}</span>
      <span class="tk-stub"><b>${naira(b.price)}</b>${b.compare_at_price > b.price ? `<s>${naira(b.compare_at_price)}</s>` : perGb ? `<em>${naira(perGb)}/GB</em>` : ''}</span>
    </button>`;
  };

  const findPlan = (slug, id) => {
    const n = nets().find((x) => x.slug === slug);
    return n ? { net: n, plan: (n.bundles || []).find((b) => String(b.id) === String(id)) } : {};
  };

  /* ---------------- Home pieces ---------------- */
  App.netStore = {
    cardsHtml() {
      const list = nets();
      const slugs = list.length ? list.map((n) => n.slug) : ORDER;
      return `<div class="ncards">${slugs.map((slug, i) => {
        const n = list.find((x) => x.slug === slug), m = meta(slug);
        const from = n && n.bundles && n.bundles.length ? Math.min(...n.bundles.map((b) => b.price)) : null;
        const plans = n && n.bundles ? n.bundles.length : 0;
        return `<button class="ncard tap" data-store="${esc(slug)}" style="--c1:${m.bg};--c2:${m.bg2 || m.bg};--cf:${m.fg};--i:${i}">
          <img class="nc-water" src="${esc(m.logo || '')}" alt="" aria-hidden="true" />
          <span class="nc-logo"><img src="${esc(m.logo || '')}" alt="" /></span>
          <span class="nc-name">${esc(m.name)}</span>
          <span class="nc-from">${from ? 'from <b>' + naira(from) + '</b>' : 'Open store'}</span>
          <span class="nc-plans">${plans ? plans + ' plans' : ''}</span></button>`;
      }).join('')}</div>`;
    },

    async deals() {
      if (S.showcase && Date.now() - S.showcase.at < 60000) return S.showcase.data;
      if (S.showcase && S.showcase.at === 0 && !App.netStore._dealsLoading) {   // saved from last time: show it now, refresh behind it
        App.netStore._dealsLoading = true;
        App.api('/showcase', { auth: App.session.loggedIn }).then((r) => { App.netStore._dealsLoading = false; if (r.ok) { S.showcase = { at: Date.now(), data: r.data }; App.store.set('cache_showcase', r.data); } });
        return S.showcase.data;
      }
      const r = await App.api('/showcase', { auth: App.session.loggedIn });
      if (r.ok) { S.showcase = { at: Date.now(), data: r.data }; App.store.set('cache_showcase', r.data); }
      return r.ok ? r.data : { deals: [], banners: [] };
    },

    /* Fills #homeDeals once the showcase answers. */
    async paintDeals(root) {
      const el = $('#homeDeals', root); if (!el) return;
      const d = await App.netStore.deals();
      const list = d.deals || [];
      el.innerHTML = list.length ? list.map((b, i) => ticket(Object.assign({}, b, { label: b.label }), b.network, i)).join('')
        : '<p class="note" style="padding:6px 2px">Deals appear here once plans are on sale.</p>';
      S.dealsById = {}; list.forEach((b) => { S.dealsById[b.id] = b; });
    },

    /* The share icon on a ticket. */
    shareTicket(el) {
      if (!el) return;
      const slug = el.dataset.net, id = el.dataset.plan;
      let { plan } = findPlan(slug, id);
      if (!plan && S.dealsById && S.dealsById[id]) plan = S.dealsById[id];
      if (plan) App.share.plan(plan, slug); else ui.toast('That plan is no longer on sale.', 'err');
    },

    /* Tapping any ticket anywhere. */
    tapTicket(el) {
      const slug = el.dataset.net, id = el.dataset.plan;
      const go = () => {
        let { net, plan } = findPlan(slug, id);
        if (!plan && S.dealsById && S.dealsById[id]) { const d = S.dealsById[id]; plan = { id: d.id, label: d.label, plan_type: d.plan_type, validity_days: d.validity_days, validity_hours: d.validity_hours, validity_label: d.validity_label, price: d.price }; }
        if (!net) net = { slug, name: meta(slug).name, tag: meta(slug).tag };
        if (plan) App.screens.shop.buyData(net, plan); else ui.toast('That plan is no longer on sale. Pull to refresh.', 'err');
      };
      if (S.services.loaded) go(); else App.screens.shop.load().then(go);
    },

    /* ---------------- the store page ---------------- */
    async open(slug, tab) {
      await App.screens.shop.load();
      const m = meta(slug), net = nets().find((n) => n.slug === slug) || { slug, name: m.name, bundles: [] };
      const plans = net.bundles || [];
      const types = [...new Set(plans.map((b) => b.plan_type).filter(Boolean))];
      const from = plans.length ? Math.min(...plans.map((b) => b.price)) : null;
      const page = App.nav.push(`
        <div class="sh" style="--c1:${m.bg};--c2:${m.bg2 || m.bg};--cf:${m.fg}">
          <button class="back tap" data-back aria-label="Back">${ui.icon('arrow-left')}</button>
          <button class="sh-share tap" data-share-store="${esc(slug)}" aria-label="Share the ${esc(m.name)} store">${ui.icon('share')}<span>Share</span></button>
          <img class="sh-water" src="${esc(m.logo || '')}" alt="" aria-hidden="true" />
          <div class="sh-id"><span class="sh-logo"><img src="${esc(m.logo || '')}" alt="" /></span><div class="sh-name">${esc(m.name)}</div></div>
          <p class="sh-line">${esc(m.line || '')}</p>
          <div class="sh-stats"><div><b>${from ? naira(from) : '-'}</b><span>cheapest</span></div><div><b>${plans.length}</b><span>plans</span></div><div><b>${types.length || 1}</b><span>types</span></div></div>
        </div>
        <div class="page-body sh-body">
          <div class="sh-tabs" role="tablist">
            <button class="tap on" data-st="data" data-quiet="1">${ui.icon('data')}<span>Data</span></button>
            <button class="tap" data-st="deals" data-quiet="1">${ui.icon('zap')}<span>Deals</span></button>
            <button class="tap" data-st="airtime" data-quiet="1">${ui.icon('phone')}<span>Airtime</span></button>
          </div>
          <div id="stBody"></div>
        </div>`);
      page.classList.add('store-page');
      let type = '', sort = 'price';
      const body = $('#stBody', page);

      const drawData = () => {
        let list = plans.filter((b) => !type || b.plan_type === type).slice();
        list.sort((a, b) => sort === 'size' ? (b.size_mb - a.size_mb) || (a.price - b.price) : sort === 'value' ? (a.price / Math.max(1, a.size_mb)) - (b.price / Math.max(1, b.size_mb)) : a.price - b.price);
        body.innerHTML = `${types.length > 1 ? `<div class="fchips sh-chips">${['', ...types].map((t) => `<button class="chip2 tap${t === type ? ' on' : ''}" data-type="${esc(t)}" data-quiet="1">${esc(t || 'All')}</button>`).join('')}</div>` : ''}
          <div class="sh-sort">${[['price', 'Cheapest'], ['size', 'Biggest'], ['value', 'Best per GB']].map(([k, l]) => `<button class="tap${k === sort ? ' on' : ''}" data-sort="${k}" data-quiet="1">${l}</button>`).join('')}</div>
          ${list.length ? `<div class="tks">${list.map((b, i) => ticket(b, slug, i)).join('')}</div>` : ui.empty('data', 'No plans right now', 'Try another network, or check back in a few minutes.')}`;
      };
      const drawDeals = async () => {
        body.innerHTML = `<div class="tks">${Array.from({ length: 4 }, () => '<div class="tk sk"></div>').join('')}</div>`;
        const r = await App.api('/showcase', { auth: App.session.loggedIn, query: { network: slug } });
        const list = (r.ok && r.data.deals) || [];
        S.dealsById = S.dealsById || {}; list.forEach((b) => { S.dealsById[b.id] = b; });
        body.innerHTML = list.length ? `<p class="note" style="margin:0 2px 12px">Hand-picked and best-value ${esc(m.name)} plans. Prices are for today.</p><div class="tks">${list.map((b, i) => ticket(b, slug, i)).join('')}</div>`
          : ui.empty('zap', 'No deals today', 'Check the Data tab for every plan.');
      };
      const drawAirtime = () => {
        const a = S.services.airtime || {}, f = Number(a.price_factor) || 1, min = a.min_amount || 50;
        body.innerHTML = `<div class="amts">${[100, 200, 500, 1000, 2000, 5000].map((v) => {
          const pay = Math.round(v * f * 100) / 100;
          return `<button class="amt tap" data-amt="${v}" data-quiet="1"><b>${naira(v)}</b><small>${pay !== v ? 'pay ' + naira(pay) : 'no fee'}</small></button>`;
        }).join('')}</div>
        <label class="field"><span>Or type an amount (min ${naira(min)})</span><div class="inp"><input id="amtX" inputmode="numeric" placeholder="e.g. 750" /></div></label>`;
        App.digits(body, '#amtX', 6);
        $('#amtX', body).addEventListener('keydown', (e) => { if (e.key === 'Enter') App.netStore.airtime(net, Number(e.target.value)); });
        body.insertAdjacentHTML('beforeend', '<div class="btn-col"><button class="btn btn-primary tap" id="amtGo">Continue</button></div>');
        $('#amtGo', body).addEventListener('click', () => App.netStore.airtime(net, Number($('#amtX', body).value)));
      };
      const draw = (t) => {
        $$('[data-st]', page).forEach((b) => b.classList.toggle('on', b.dataset.st === t));
        if (t === 'deals') drawDeals(); else if (t === 'airtime') drawAirtime(); else drawData();
      };
      page.addEventListener('click', (e) => {
        let el;
        if ((el = e.target.closest('[data-st]'))) { App.native.haptic('light'); draw(el.dataset.st); return; }
        if ((el = e.target.closest('[data-type]'))) { type = el.dataset.type; drawData(); return; }
        if ((el = e.target.closest('[data-sort]'))) { sort = el.dataset.sort; drawData(); return; }
        if ((el = e.target.closest('[data-amt]'))) { App.netStore.airtime(net, Number(el.dataset.amt)); return; }
      });
      draw(tab || 'data');
    },

    /* Airtime for one network: just the number, then checkout. */
    airtime(net, amount) {
      const a = S.services.airtime || {}, min = a.min_amount || 50;
      if (!(amount >= min)) return ui.toast(`The smallest airtime is ${naira(min)}.`, 'err');
      const an = (a.networks || []).find((x) => x.slug === net.slug);
      if (!an) return ui.toast(`${net.name} airtime is not on sale right now.`, 'err');
      const m = meta(net.slug), pay = Math.round(amount * (Number(a.price_factor) || 1) * 100) / 100;
      const s = ui.sheet({});
      s.set(`<div style="display:flex;align-items:center;gap:14px">${ui.netBadge(m)}
        <div><h3 class="sheet-title">${naira(amount)} ${esc(net.name)} airtime</h3><p class="sheet-sub" style="margin-top:2px">You pay ${naira(pay)}</p></div></div>
        <label class="field"><span>Phone number to top up</span><div class="inp"><input id="num" inputmode="numeric" maxlength="11" placeholder="08031234567" autocomplete="off" value="${esc(App.store.get('last_number', ''))}" /></div></label>
        <p class="note" id="numHint"></p><div id="fErr"></div>
        <div class="btn-col" style="margin-top:12px"><button class="btn btn-primary tap" id="go">Continue · ${naira(pay)}</button></div>`);
      App.digits(s.el, '#num', 11);
      const hint = () => { const v = $('#num', s.el).value, g = guess(v); $('#numHint', s.el).textContent = v.length === 11 && g && g !== net.slug ? `This looks like a ${meta(g).name} number. Fine if it was ported to ${net.name}.` : ''; };
      $('#num', s.el).addEventListener('input', hint); hint();
      $('#go', s.el).addEventListener('click', () => {
        const number = fmt.local($('#num', s.el).value);
        if (!/^0\d{10}$/.test(number)) { $('#fErr', s.el).innerHTML = '<div class="err-msg">Enter the 11-digit number, e.g. 08031234567.</div>'; return; }
        App.store.set('last_number', number);
        s.close();
        App.checkout.open({ service: 'airtime', number, amount: pay, country: 'NG', symbol: '₦',
          title: `${naira(amount)} airtime`, sub: net.name, badge: { tag: m.tag, bg: m.bg, fg: m.fg, name: net.name },
          rows: [['Network', net.name], ['Airtime', naira(amount)], ['Phone number', number]],
          fields: { network_id: an.id, airtime_type: 'VTU', amount, recipient_number: number } });
      });
    },
  };

  // Tickets and network cards work from any screen.
  document.addEventListener('click', (e) => {
    const sh = e.target.closest('.tk-shr');
    if (sh) { e.preventDefault(); e.stopPropagation(); App.native.haptic('light'); App.netStore.shareTicket(sh.closest('.tk[data-plan]')); return; }
    const ss = e.target.closest('[data-share-store]'); if (ss) { App.native.haptic('light'); App.share.store(ss.dataset.shareStore); return; }
    const t = e.target.closest('.tk[data-plan]'); if (t) { App.native.haptic('light'); App.netStore.tapTicket(t); return; }
    const c = e.target.closest('[data-store]'); if (c) { App.native.haptic('light'); App.netStore.open(c.dataset.store); }
  });
})();
