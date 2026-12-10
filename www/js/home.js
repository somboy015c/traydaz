/* Home tab: greeting, wallet / welcome card, network stores, hot deals, bills, agent promo, recent orders. */
(() => {
  'use strict';
  const { esc } = App;
  const ui = App.ui, fmt = App.fmt;

  /* "Today's prices end in" clock: counts down to midnight, Lagos time. */
  let clockTimer = null;
  const clock = (el) => {
    clearInterval(clockTimer);
    const tick = () => {
      if (!document.body.contains(el)) return clearInterval(clockTimer);
      const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Africa/Lagos' }));
      const end = new Date(now); end.setHours(24, 0, 0, 0);
      const s = Math.max(0, Math.floor((end - now) / 1000));
      el.textContent = `ends in ${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    };
    tick(); clockTimer = setInterval(tick, 1000);
  };

  /* Banner rail: snaps one banner at a time, moves on by itself, dots follow. */
  let railTimer = null;
  const rail = (root) => {
    const el = root.querySelector('#bnRail'), dots = root.querySelectorAll('#bnDots i');
    if (!el) return;
    clearInterval(railTimer);
    const at = () => Math.round(el.scrollLeft / Math.max(1, el.firstElementChild.offsetWidth + 12));
    el.addEventListener('scroll', () => { const n = at(); dots.forEach((d, i) => d.classList.toggle('on', i === n)); }, { passive: true });
    let paused = 0;
    el.addEventListener('touchstart', () => { paused = Date.now(); }, { passive: true });
    railTimer = setInterval(() => {
      if (!document.body.contains(el)) return clearInterval(railTimer);
      if (Date.now() - paused < 6000 || !el.closest('.tab.on')) return;
      const n = (at() + 1) % el.children.length;
      el.scrollTo({ left: n * (el.firstElementChild.offsetWidth + 12), behavior: 'smooth' });
    }, 4800);
  };

  const greeting = () => {
    const h = Number(new Date().toLocaleString('en-US', { timeZone: 'Africa/Lagos', hour: 'numeric', hour12: false }));
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  };

  App.screens.home = {
    async mount(root) {
      App.netStore.paintDeals(root);
      const c = root.querySelector('#dealClock'); if (c) clock(c);
      rail(root);
      // The first banner names today's cheapest plan once the deals arrive.
      const d = await App.netStore.deals();
      const r = root.querySelector('#bnRail');
      if (r && d && (d.deals || []).length) { const first = r.firstElementChild; const tmp = document.createElement('div'); tmp.innerHTML = ui.banners(d.deals); r.replaceChild(tmp.firstElementChild, first); }
    },
    render() {
      const S = App.state, logged = App.session.loggedIn;
      const dark = document.documentElement.dataset.theme === 'dark';
      const name = logged ? fmt.first(S.user && S.user.name) || 'there' : '';
      const hide = App.store.get('hide_balance', false);
      const c = App.country.get(), isAgent = App.isAgent(), rejected = logged && S.user && S.user.agent_status === 'rejected';
      const recent = (logged ? S.orders || [] : App.guestOrders.list()).slice(0, 3);
      const P = App.cfg.PHOTOS || {};

      const wallet = logged ? `
        <div class="wc">
          <div class="wc-top">
            <span class="wc-label">Wallet balance
              <button data-act="eye" aria-label="Show or hide balance">${ui.icon(hide ? 'eye-off' : 'eye')}</button>
              <button data-act="reload" id="reloadBal" aria-label="Refresh balance">${ui.icon('refresh')}</button></span>
            <span class="wc-chip">NGN</span>
          </div>
          <div class="wc-amt" id="wcAmt">${hide ? '₦ ••••••' : S.wallet ? fmt.money(S.wallet.balance, S.wallet.symbol) : fmt.money(0, c.symbol)}</div>
          <div class="wc-row">
            <span class="wc-sub">Add money once, pay for anything</span>
            <button class="wc-add tap" data-act="fund">${ui.icon('plus')}Add money</button>
          </div>
        </div>` : `
        <div class="wc wc-guest">
          <div class="wc-top"><span class="wc-label">Welcome to Traydaz</span></div>
          <div class="wc-amt">Cheap data, instantly yours</div>
          <div class="wc-row">
            <span class="wc-sub">No account needed to buy</span>
            <button class="wc-add tap" data-act="login">Log in</button>
          </div>
        </div>`;

      const update = S.update ? `<div class="banner">${ui.icon('download')}<div><b>Update available</b>Version ${esc(S.update.version)} is ready.</div><button class="tap" data-url="${esc(S.update.url)}">Get it</button></div>` : '';

      const services = [['data', 'Data', 'data-tab="shop"'], ['airtime', 'Airtime', 'data-shop="" data-svc-go="airtime"'], ['cable', 'Cable TV', 'data-shop="" data-svc-go="cable"'],
        ['electricity', 'Electricity', 'data-shop="" data-svc-go="electricity"'], ['exam', 'Exam pins', 'data-shop="" data-svc-go="exam"']]
        .filter(([k]) => k === 'data' || App.country.has(k));

      return `<div class="home stag">
        <header class="hm-head">
          <div class="hm-top">
            <div class="hm-hello">
              <div class="av${logged ? '' : ' mark'}">${logged ? esc(fmt.initials(S.user && S.user.name)) : `<img src="assets/mark.png" alt="" />`}</div>
              <div><small>${greeting()}</small><b>${logged ? esc(name) : 'Welcome'}</b></div>
            </div>
            <div class="hm-acts">
              <button class="glass-btn tap" data-act="theme" aria-label="Switch theme">${ui.icon(dark ? 'sun' : 'moon')}</button>
              <button class="glass-btn tap" data-tab="support" aria-label="Help">${ui.icon('help')}</button>
            </div>
          </div>
          ${wallet}
          <div class="hm-quick">
            <button class="tap" data-tab="shop">${ui.icon('data')}<span>Buy data</span></button>
            <button class="tap" data-shop="" data-svc-go="airtime">${ui.icon('phone')}<span>Airtime</span></button>
            <button class="tap" data-tab="orders">${ui.icon('receipt')}<span>Orders</span></button>
            <button class="tap" data-act="agent">${ui.icon('briefcase')}<span>${isAgent ? 'My store' : 'Earn'}</span></button>
          </div>
        </header>
        ${update}
        <section class="bn-wrap">
          <div class="bn-rail" id="bnRail">${ui.banners([])}</div>
          <div class="bn-dots" id="bnDots">${[0, 1, 2, 3].map((i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>
        </section>
        <section class="home-sec"><div class="sec-head"><h3>Pick your network</h3><button data-tab="shop">All plans</button></div>${App.netStore.cardsHtml()}</section>
        <section class="home-sec"><div class="sec-head"><h3>Pay for anything</h3></div>
          <div class="svc-art">
            ${services.map(([k, l, go]) => `<button class="tap" ${go}>${ui.art(k)}<span>${l}</span></button>`).join('')}
            <button class="tap" data-act="agent">${ui.art('agent')}<span>${isAgent ? 'Dashboard' : 'Agents'}</span></button>
          </div>
        </section>
        <section class="flash"><div class="flash-head"><h3><span class="flash-ic">${ui.art('deals')}</span>Hot deals</h3><span id="dealClock"></span></div><div class="tks-row" id="homeDeals">${Array.from({ length: 3 }, () => '<div class="tk sk"></div>').join('')}</div></section>
        ${isAgent ? `<section class="photo-promo tap" data-act="agent">
            <img src="${esc(P.agent)}" alt="" loading="lazy" />
            <div><small>Agent</small><h3>Your dashboard</h3><p>Sales, wallet, store and withdrawals.</p><span class="pp-btn">Open ${ui.icon('arrow-right')}</span></div></section>`
          : `<section class="photo-promo tap" data-act="agent">
            <img src="${esc(P.agent)}" alt="" loading="lazy" />
            <div><small>${rejected ? 'Agent application' : 'Earn with Traydaz'}</small><h3>${rejected ? 'Update your application' : 'Start your own data business'}</h3>
            <p>${rejected ? 'A few details need changes before you can be approved.' : 'Buy at agent prices, sell to your customers and keep the profit.'}</p>
            <span class="pp-btn">${rejected ? 'Update' : 'Become an agent'} ${ui.icon('arrow-right')}</span></div></section>`}
        <section class="card">
          <div class="sec-head"><h3>Recent orders</h3><button data-tab="orders">View all</button></div>
          ${recent.length ? recent.map((o, i) => ui.orderRow(o, i)).join('')
            : `<div class="empty-art"><img src="${esc(P.network || P.kiosk)}" alt="" loading="lazy" /><div><h4>No orders yet</h4><p>Your purchases will show up here.</p><button class="btn btn-primary btn-sm tap" data-tab="shop">Buy data</button></div></div>`}
        </section>
      </div>`;
    },
  };
})();
