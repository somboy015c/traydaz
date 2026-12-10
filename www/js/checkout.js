/* One checkout screen for everything the app sells (data, airtime, cable TV, electricity, exam pins).
   cart = { service, title, sub, badge:{tag,bg,fg}, rows:[[label,value]], amount, symbol, number, country,
            data_bundle_id (data) | fields (other services: sent as-is to /service-orders) }
   The person reviews the order, picks how to pay, then the payment gateway opens INSIDE the app and the screen
   follows the order until it is delivered. */
(() => {
  'use strict';
  const { $, $$, esc } = App;
  const ui = App.ui, fmt = App.fmt, S = App.state;
  const LABEL = { data: 'Data bundle', airtime: 'Airtime', cable: 'Cable TV', electricity: 'Electricity', exam: 'Exam pin' };

  /* What was bought, shown after it is delivered (electricity token, exam pins, customer name...). */
  const resultRows = (res) => {
    if (!res || typeof res !== 'object') return '';
    return Object.entries(res).filter(([, v]) => v != null && v !== '').map(([k, v]) => {
      const val = Array.isArray(v) ? v.map((x) => (typeof x === 'object' ? Object.values(x).join(' / ') : x)).join('<br>') : typeof v === 'object' ? Object.values(v).join(' / ') : esc(v);
      return `<div><span>${esc(fmt.label(k))}</span><b style="user-select:text;-webkit-user-select:text">${val}</b></div>`;
    }).join('');
  };
  const resultHtml = (res) => { const r = resultRows(res); return r ? `<div class="sum" style="margin-top:12px">${r}</div>` : ''; };
  App.resultHtml = resultHtml; App.resultRows = resultRows;

  /* ---- "is this number really on that network?" (a warning, never a block: numbers can be moved between networks) ---- */
  const NET_PREFIX = {
    NG: {
      mtn: ['0703', '0704', '0706', '07025', '07026', '0803', '0806', '0810', '0813', '0814', '0816', '0903', '0906', '0913', '0916'],
      airtel: ['0701', '0708', '0802', '0808', '0812', '0901', '0902', '0904', '0907', '0912'],
      glo: ['0705', '0805', '0807', '0811', '0815', '0905', '0915'],
      '9mobile': ['0809', '0817', '0818', '0908', '0909'],
    },
    GH: { mtn: ['024', '025', '053', '054', '055', '059'], telecel: ['020', '050'], airtel: ['026', '027', '056', '057'] },
  };
  const NET_NAME = { mtn: 'MTN', airtel: 'Airtel', glo: 'Glo', '9mobile': '9mobile', telecel: 'Telecel' };
  const family = (name) => {
    const k = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (k.includes('mtn')) return 'mtn';
    if (k.includes('airtel')) return 'airtel';
    if (k.includes('glo')) return 'glo';
    if (k.includes('9mobile') || k.includes('etisalat')) return '9mobile';
    if (k.includes('telecel') || k.includes('vodafone')) return 'telecel';
    return null;
  };
  const detectNetwork = (number, country) => {
    const table = NET_PREFIX[country]; if (!table) return null;
    let d = String(number || '').replace(/\D/g, '');
    const c = (S.countries.find((x) => x.code === country) || {}); const dial = String(c.dial_code || '');
    if (dial && d.startsWith(dial) && d.length > dial.length + 8) d = '0' + d.slice(dial.length);
    for (const [net, list] of Object.entries(table)) if (list.some((p) => d.startsWith(p))) return net;
    return null;
  };
  /* The number clearly belongs to another network than the one chosen: { chosen, found } or null. */
  const mismatch = (cart) => {
    if (cart.service !== 'data' && cart.service !== 'airtime') return null;
    const chosen = family(cart.badge && cart.badge.name), found = detectNetwork(cart.number, cart.country || S.country);
    return chosen && found && chosen !== found ? { chosen: NET_NAME[chosen], found: NET_NAME[found] } : null;
  };
  const confirmMismatch = (m) => new Promise((resolve) => {
    let answered = false;
    const sh = ui.sheet({ onClose: () => { if (!answered) resolve(false); } });
    sh.set(`<div class="res" style="padding-top:4px"><div class="res-ic warn">${ui.icon('clock')}</div><h3>Check the network</h3>
      <p>This number looks like a <b>${esc(m.found)}</b> number, but you chose <b>${esc(m.chosen)}</b>. If it is not on ${esc(m.chosen)}, the order will be rejected and your money returned.</p>
      <p class="note">Numbers that moved to another network can look different. Only continue if you are sure.</p></div>
      <div class="btn-col"><button class="btn btn-primary tap" data-a="back">Go back and check</button><button class="btn btn-outline tap" data-a="go">Continue anyway</button></div>`);
    sh.el.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => { if (answered) return; answered = true; sh.close(); resolve(b.dataset.a === 'go'); }));
  });

  App.checkout = {
    open(cart) {
      const logged = App.session.loggedIn, gp = App.store.get('guest_profile', {});
      const agent = logged && App.agentMode(cart.country);        // an approved agent buying in their own country: agent prices, agent wallet
      cart.agent = agent;
      const sym = cart.symbol || App.country.get().symbol;
      const price = Number(cart.amount);
      const gws = App.gatewaysFor(price);
      let methods = [];
      const buildMethods = () => {
        methods = App.onlineOptions(price, sym);
        if (agent) {
          const aw = S.agentWallet ? S.agentWallet.balance : 0, cw = S.wallet ? S.wallet.balance : 0;
          methods.unshift({ v: 'customer_wallet', t: 'Customer wallet', sub: fmt.money(cw, sym), off: !(S.wallet && cw >= price) });
          methods.unshift({ v: 'agent_wallet', t: 'Agent wallet', sub: fmt.money(aw, sym), off: !(S.agentWallet && aw >= price) });
        } else if (logged) {
          const usable = App.walletUsable() && cart.country === (S.user && S.user.country);
          methods.unshift({ v: 'wallet', t: 'Wallet', sub: usable ? fmt.money(S.wallet.balance, S.wallet.symbol || sym) : 'Only for ' + ((S.countries.find((c) => c.code === (S.user && S.user.country)) || {}).name || 'your country') + ' orders', off: !(usable && S.wallet.balance >= price), fixed: !usable });
        }
      };
      buildMethods();
      const many = methods.filter((m) => m.online).length > 1;
      const first = ((methods.find((m) => !m.off) || methods[0]) || {}).v || null;
      const showPay = logged || many;

      const guestBlock = logged ? '' : S.guestEnabled ? `
        <div class="h-sec" style="margin-top:20px">Your details</div>
        <div class="field" style="margin-top:0"><div class="inp"><input id="g-first" placeholder="First name" autocomplete="given-name" value="${esc(gp.first || '')}" /></div></div>
        <div class="field" style="margin-top:10px"><div class="inp"><input id="g-last" placeholder="Last name" autocomplete="family-name" value="${esc(gp.last || '')}" /></div></div>
        <div class="field" style="margin-top:10px"><div class="inp"><input id="g-email" type="email" placeholder="Email address (for your receipt)" autocomplete="email" value="${esc(gp.email || '')}" /></div></div>
        <div class="field" style="margin-top:10px"><div class="inp"><input id="g-phone" type="tel" inputmode="numeric" maxlength="${App.country.get().phone_digits}" placeholder="Your ${App.country.get().phone_digits}-digit phone number" autocomplete="tel" value="${esc(gp.phone || '')}" /></div></div>
        <p class="note">Have an account? <button class="link" id="ck-login">Log in</button> to pay from your wallet and keep your orders on every device.</p>` : `
        <div class="err-msg" style="margin-top:18px">Guest checkout is switched off right now. Please log in or create an account to buy.</div>`;

      const page = App.nav.push(`
        <button class="back tap" data-back aria-label="Back">${ui.icon('arrow-left')}</button>
        <div class="page-body" id="ckBody">
          <h1>Checkout</h1>
          <div class="ck-item">${cart.badge.art ? `<span class="net net-art">${ui.art(cart.badge.art)}</span>` : ui.netBadge(cart.badge)}
            <div><b>${esc(cart.title)}</b><small>${esc(cart.sub || '')}</small></div></div>
          <div class="sum">${(cart.rows || []).map(([l, v]) => `<div><span>${esc(l)}</span><b>${esc(v)}</b></div>`).join('')}<div class="tot"><span>Total</span><b>${fmt.money(price, sym)}</b></div></div>
          ${guestBlock}
          ${showPay && !logged ? `<div class="h-sec" style="margin-top:20px">Pay with</div><div class="pay${methods.length >= 3 ? ' three' : ''}">${methods.map((x) => `<button class="${x.v === first ? 'on' : ''}" data-pm="${x.v}" ${x.off ? 'disabled' : ''}>${esc(x.t)}<small>${esc(x.off && x.why ? x.why : x.sub)}</small></button>`).join('')}</div>` : ''}
          ${!logged && !methods.some((m) => !m.off) ? `<div class="err-msg" style="margin-top:14px">${esc((methods[0] && methods[0].why) || 'Paying online is not available right now.')}. Log in to pay from your wallet.</div>` : ''}
          <p class="note" style="margin-top:14px"><b>Double-check the details.</b> Once your order is placed and paid for, it cannot be undone or refunded.</p>
          <div id="ckErr"></div>
        </div>
        ${logged || S.guestEnabled ? `<div class="btn-col" id="ckFoot" style="margin-top:0"><button class="btn btn-primary tap" id="ckPay" ${!logged && !methods.some((m) => !m.off) ? 'disabled' : ''}>${logged ? 'Continue to payment' : 'Pay ' + fmt.money(price, sym)}</button></div>` : `<div class="btn-col" style="margin-top:0"><button class="btn btn-primary tap" id="ck-login">Log in or sign up</button></div>`}`);

      let method = first;
      App.digits(page, '#g-phone', App.country.get().phone_digits);
      page.addEventListener('click', (e) => {
        const pm = e.target.closest('[data-pm]');
        if (pm && !pm.disabled) { method = pm.dataset.pm; $$('[data-pm]', page).forEach((x) => x.classList.toggle('on', x === pm)); }
        if (e.target.closest('#ck-login')) { App.nav.pop(); setTimeout(() => App.actions.login(), 300); }
      });
      const pay = $('#ckPay', page); if (!pay) return;
      const err = (t) => { $('#ckErr', page).innerHTML = `<div class="err-msg">${esc(t)}</div>`; App.native.haptic('error'); };

      /* Signed in: the payment methods come first, in a sheet. The wallet can be picked only when it covers the amount. */
      const chooseMethod = () => new Promise((resolve) => {
        if (App._payOpen) return resolve(null);                  // a quick double tap must not open two sheets
        App._payOpen = true;
        const _res = resolve; resolve = (v) => { App._payOpen = false; _res(v); };
        let pick = null, done = false;
        const sh = ui.sheet({ onClose: () => { if (!done) resolve(null); } });
        const rows = () => methods.map((x) => {
          const wal = /wallet/.test(x.v);
          const low = wal && x.off;
          if (x.off && !low) return `<button class="pm-row tap" data-pmv="${x.v}" aria-disabled="true"><span class="pm-ic">${ui.art('bank')}</span><span class="pm-tx"><b>${esc(x.t)}</b><small>${esc(x.sub)}</small><em>${esc(x.why || '')}</em></span><span class="pm-radio"><i></i></span></button>`;
          return `<button class="pm-row tap${x.v === pick ? ' on' : ''}" data-pmv="${x.v}" ${x.off ? 'aria-disabled="true"' : ''}>
            <span class="pm-ic">${ui.art(wal ? 'wallet' : 'bank')}</span>
            <span class="pm-tx"><b>${esc(x.t)}</b><small>${esc(x.sub)}</small>${low && !x.fixed ? `<em>Balance is less than ${fmt.money(price, sym)}</em>` : x.off && x.why ? `<em>${esc(x.why)}</em>` : ''}</span>
            ${low && !x.fixed ? `<span class="pm-add" data-pm-add="${x.v}">Add money</span>` : `<span class="pm-radio"><i></i></span>`}
          </button>`;
        }).join('');
        const draw = () => {
          sh.set(`<h3 class="sheet-title">How do you want to pay?</h3>
            <p class="pm-amt">Amount to pay <b>${fmt.money(price, sym)}</b></p>
            <div class="pm-list">${rows()}</div>
            <div class="btn-col" style="margin-top:16px"><button class="btn btn-primary tap" id="pmGo" ${pick ? '' : 'disabled'}>Pay ${fmt.money(price, sym)}</button></div>`);
          $('#pmGo', sh.el).addEventListener('click', () => { done = true; sh.close(); resolve(pick); });
        };
        const relabel = () => {
          methods.forEach((x) => {
            if (x.v === 'wallet' && !x.fixed) { const usable = App.walletUsable(); const bal = S.wallet ? Number(S.wallet.balance) : 0; x.sub = fmt.money(bal, (S.wallet && S.wallet.symbol) || sym); x.off = !(usable && bal >= price); }
            if (x.v === 'agent_wallet') { const bal = S.agentWallet ? Number(S.agentWallet.balance) : 0; x.sub = fmt.money(bal, sym); x.off = !(bal >= price); }
            if (x.v === 'customer_wallet') { const bal = S.wallet ? Number(S.wallet.balance) : 0; x.sub = fmt.money(bal, sym); x.off = !(bal >= price); }
          });
          if (!pick || (methods.find((m) => m.v === pick) || {}).off) pick = (methods.find((m) => !m.off) || {}).v || null;
        };
        relabel(); draw();
        sh.el.addEventListener('click', (e) => {
          const add = e.target.closest('[data-pm-add]');
          if (add) { e.stopPropagation(); done = true; sh.close(); resolve(null); setTimeout(() => (add.dataset.pmAdd === 'agent_wallet' ? App.agent.dashboard() : App.actions.fund()), 300); return; }
          const r = e.target.closest('[data-pmv]');
          if (r && r.getAttribute('aria-disabled') !== 'true') { pick = r.dataset.pmv; App.native.haptic('light'); draw(); }
        });
        // Fresh balances, so the wallet is offered only when it really covers the amount.
        Promise.all([App.api('/wallet'), agent ? App.api('/agent/wallet') : Promise.resolve({ ok: false })]).then(([w, aw]) => {
          if (sh.closed) return;
          if (w.ok) S.wallet = w.data.data || w.data;
          if (aw.ok) S.agentWallet = aw.data.data || aw.data;
          relabel(); draw();
        });
      });

      pay.addEventListener('click', async () => {
        $('#ckErr', page).innerHTML = '';
        if (logged) { if (!methods.some((m) => m.online)) { await App.ensureGateways(); buildMethods(); } const m = await chooseMethod(); if (!m) return; method = m; }
        else if (!method || (methods.find((m) => m.v === method) || {}).off) return err((methods[0] && methods[0].why ? methods[0].why + '.' : 'Paying online is not available right now.') + ' Log in to pay from your wallet.');
        let guest = null;
        if (!logged) {
          guest = { first: $('#g-first', page).value.trim(), last: $('#g-last', page).value.trim(), email: $('#g-email', page).value.trim(), phone: $('#g-phone', page).value.trim() };
          if (!guest.first || !guest.last || !guest.email || !guest.phone) return err('Please fill in your first name, last name, email and phone number.');
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guest.email)) return err('Please enter a valid email address.');
          App.store.set('guest_profile', guest);
        }
        const mm = mismatch(cart);
        if (mm && !(await confirmMismatch(mm))) return;
        ui.busy(pay, true, 'Processing');
        const r = await submit(cart, method, guest);
        ui.busy(pay, false);
        if (!r.ok) {
          if (r.code === 'pin_required') { if (await App.agentPin()) pay.click(); return; }      // agents set a transaction PIN once
          if (r.code === 'guest_checkout_disabled') S.guestEnabled = false;
          if (r.code === 'idle_timeout') return err('You were signed out. Please log in again.');
          return err(r.error);
        }
        track(page, cart, r.data, !logged, method, gws, sym);
      });
    },
  };

  /* Finish paying for an order that was left waiting for payment: same tracking, gateway opens again. */
  App.checkout.reopen = ({ url, ref, order }) => {
    const sym = order.symbol || App.country.get().symbol, logged = App.session.loggedIn;
    const m = App.netMeta(order.network);
    const cart = { service: order.service || 'data', title: order.size || order.bundle_size || order.item || 'Order', number: order.number || order.recipient_number, amount: order.amount, country: order.country || S.country, symbol: sym, badge: { tag: m.tag, bg: m.bg, fg: m.fg, name: order.network } };
    const page = App.nav.push(`<button class="back tap" data-back aria-label="Back">${ui.icon('arrow-left')}</button><div class="page-body" id="ckBody"><h1>Payment</h1></div>`);
    track(page, cart, { order: { id: order.id, status: order.status }, authorization_url: url, reference: ref }, !logged, null, App.gatewaysFor(order.amount), sym);
  };

  /* Follow an order that another screen created (e.g. the agent Sell tab paying online): same payment page and tracking. */
  App.checkout.follow = (cart, data) => {
    const sym = cart.symbol || App.country.get().symbol;
    const page = App.nav.push(`<button class="back tap" data-back aria-label="Back">${ui.icon('arrow-left')}</button><div class="page-body" id="ckBody"><h1>Payment</h1></div>`);
    track(page, cart, data, false, null, App.gatewaysFor(cart.amount), sym);
  };

  /* Creates the order. Returns the API result: { order, authorization_url, reference }. */
  function submit(cart, method, guest) {
    const logged = !guest;
    const who = guest ? { first_name: guest.first, last_name: guest.last, email: guest.email, phone: guest.phone } : {};
    if (cart.service === 'data') {
      const body = { data_bundle_id: Number(cart.data_bundle_id), recipient_number: cart.number, payment_method: method, ...who };
      return App.api(cart.agent ? '/agent/orders' : logged ? '/orders' : '/orders/guest', { method: 'POST', auth: logged, body });
    }
    const body = { service: cart.service, ...cart.fields, payment_method: method, ...who };
    return App.api(cart.agent ? '/agent/service-orders' : logged ? '/service-orders' : '/service-orders/guest', { method: 'POST', auth: logged, body });
  }

  /* After the order exists: open the gateway inside the app and follow the order to its result. */
  function track(page, cart, data, guest, method, gws, sym) {
    const order = data.order || {};
    const id = order.id;
    let ref = data.reference || order.payment_reference || null;
    const url = data.authorization_url || null;
    if (!ref && url) { try { ref = new URL(url).searchParams.get('transaction_reference'); } catch (_) {} }
    const verifyPath = guest ? `/orders/guest/verify/${encodeURIComponent(ref)}` : url ? `/orders/verify/${encodeURIComponent(ref || id)}` : `/orders/${id}`;
    const rec = { ref: ref || id, id, service: cart.service, network: cart.badge.name || LABEL[cart.service], size: cart.title, number: cart.number, amount: price(cart), symbol: sym, country: cart.country, status: order.status || 'pending_payment', at: new Date().toISOString() };
    if (guest) App.guestOrders.upsert(rec);
    App.markStale('home', 'orders');

    // Make the page look like a sheet to the payment tracker, but keep the back button working.
    const body = $('#ckBody', page), foot = $('#ckFoot', page); if (foot) foot.remove();
    page.querySelector('.back').hidden = true;
    const host = { el: body, persistent: true, set(h) { body.innerHTML = h; body.scrollTop = 0; }, close() { App.nav.pop(); } };
    S.paying = true;
    page._stepBack = () => { if (S.paying) { ui.toast('Finishing your payment…'); return true; } return false; };
    const summary = `<div class="sum"><div><span>${esc(cart.badge.name || LABEL[cart.service])}</span><b>${esc(cart.title)}</b></div><div><span>For</span><b>${esc(cart.number)}</b></div><div class="tot"><span>Amount</span><b>${fmt.money(price(cart), sym)}</b></div></div>`;
    let lastOrder = null;
    App.pay.track(host, {
      url, gateways: gws, summary,
      waitTitle: url ? 'Complete your payment' : 'Placing your order',
      waitText: url ? '' : 'Paying from your wallet…',
      results: {
        ok: [cart.service === 'data' ? 'Order delivered' : 'Order complete', cart.service === 'data' ? `Your ${cart.title} bundle is on its way to ${cart.number}.` : `Your ${(LABEL[cart.service] || 'order').toLowerCase()} order for ${cart.number} is done.`],
        err: () => ['Order failed', `${lastOrder && lastOrder.note ? lastOrder.note + '. ' : ''}Something went wrong. If you were charged, you will be refunded. Contact support with your order.`],
        refund: () => ['Order not completed', `${lastOrder && lastOrder.note ? lastOrder.note + '. ' : 'The provider could not complete this order. '}${guest ? 'You will be refunded shortly.' : 'Your money has been returned to your wallet.'}`],
        warn: ['Payment not completed', 'We have not received your payment yet. If you already paid, wait a minute and check again.'],
        proc: ['Still processing', 'Your payment was received and your order is being delivered. This can take a few minutes. You will get an email when it is done.'],
      },
      extra: () => resultHtml(lastOrder && lastOrder.result),
      resume: url ? async (gatewayKey) => {
        const r = await App.api(`/orders/payment/${encodeURIComponent(ref)}/resume`, { method: 'POST', auth: false, body: gatewayKey ? { payment_method: gatewayKey } : {} });
        if (!r.ok) throw new Error(r.error);
        return r.data.authorization_url || null;
      } : null,
      onNotPaid: url ? async () => {
        const r = await App.api(`/orders/payment/${encodeURIComponent(ref)}/cancelled`, { method: 'POST', auth: false });
        return r.ok ? r.data : null;
      } : null,
      async check() {
        const r = await App.api(verifyPath, { auth: !guest });
        if (!r.ok) return null;
        const o = r.data.order || r.data.data || r.data;
        if (!o || !o.status) return null;
        lastOrder = o; rec.status = o.status;
        if (guest) App.guestOrders.upsert(rec);
        return { state: App.pay.orderState(o.status) };
      },
      onDone() { S.paying = false; if (App.session.loggedIn) App.refreshData(); App.markStale('home', 'orders', 'me'); },
    });
  }
  const price = (cart) => Number(cart.amount);
})();
