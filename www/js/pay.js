/* One payment tracker for everything: every order in the app.
   The secure payment page opens on top of the app (Chrome tab / Safari sheet); when the person comes back we
   confirm with the server and show the result.

   Rules this file follows (so the pieces can't fight each other):
   - ONE payment page open at a time. Every open gets a number; signals from an older open are ignored.
   - "The person came back" is only believed when the app really went to the background after the page opened,
     or the page was open for a few seconds. A signal in the first moments is noise and is ignored.
   - Only the server decides paid / not paid. We never show "cancelled" unless the server still says unpaid
     several checks in a row AFTER the person came back.
   - Every screen binds its own buttons once; nothing is added to the sheet twice. */
(() => {
  'use strict';
  const { $, esc, sleep } = App;
  const ui = App.ui;
  const P = (window.Capacitor && window.Capacitor.Plugins) || {};
  const NOISE_MS = 2500;      // a "closed" signal this soon after opening is ignored unless the app really left
  const OPEN_DELAY_MS = 350;  // let the waiting screen settle before the payment page is launched

  /* opts: { url, check(): {state:'ok'|'err'|'pending'|'proc'}|null, gateways, resume(gatewayKey): url|null, onNotPaid(),
             waitTitle, waitText, summary (html), results:{ok,err,warn,proc}, extra(), onReturnUrl(), onDone(state) } */
  App.pay = {
    track(sheet, o) {
      sheet.persistent = true; App.state.paying = true;
      const results = Object.assign({
        ok: ['Payment successful', 'Thank you. Your payment was received.'],
        err: ['Payment failed', 'Something went wrong. If you were charged, you will be refunded or can contact support.'],
        warn: ['Payment not completed', 'We have not received your payment yet. If you already paid, wait a minute and check again.'],
        proc: ['Still processing', 'Your payment was received and is being processed. This can take a few minutes.'],
        refund: ['Order not completed', 'We could not complete this order, so your money has been returned to your wallet.'],
      }, o.results || {});

      /* ----- state ----- */
      let done = false;          // a final screen is showing (or the person cancelled)
      let busy = false;          // a status check is running
      let busyAt = 0;            // when it started (a check that hangs must never block the next one)
      let checkSeq = 0;
      let win = null;            // handle of the open payment page
      let openSeq = 0;           // number of the current open; older ones are ignored
      let openedAt = 0;          // when the current page was opened
      let leftApp = false;       // the app went to the background since it was opened
      let closedAt = null;       // when the person came back from the payment page
      let notPaid = 0;           // consecutive "still unpaid" answers after coming back
      let runId = 0;             // the status loop that is allowed to run
      let notified = false;
      const startedAt = Date.now();
      let subs = [];

      /* ----- the waiting screen ----- */
      const waitView = (title, text, withPay) => {
        sheet.set(`<div class="res"><div class="wait-ring"></div><h3>${esc(title)}</h3><p>${esc(text)}</p></div>
          <div class="btn-col">${withPay && o.url ? '<button class="btn btn-primary tap" id="makepay">Make payment</button>' : ''}${o.url ? '<button class="btn btn-tonal tap" id="cancelpay">Cancel payment</button>' : '<button class="btn btn-tonal tap" id="checknow" hidden>Check status</button>'}</div>
          <p class="note" id="paydiag"></p>`);
        const mk = $('#makepay', sheet.el); if (mk) mk.addEventListener('click', () => openPage(true));
        const cx = $('#cancelpay', sheet.el); if (cx) cx.addEventListener('click', cancel);
        const cn = $('#checknow', sheet.el);
        if (cn) {
          cn.addEventListener('click', () => { cn.disabled = true; setTimeout(() => { cn.disabled = false; }, 2500); check(true); });
          setTimeout(() => { if (!done && cn.isConnected) cn.hidden = false; }, 6000);   // only if it is taking a while
        }
        if (withPay && o.url) {
          const seq = openSeq;
          setTimeout(() => {
            const n = $('#paydiag', sheet.el);
            if (n && !done && seq === openSeq && !closedAt && !leftApp) n.textContent = App.state.payErr ? `Could not open the payment page automatically (${App.state.payErr}). Tap Make payment.` : 'Tap Make payment to continue.';
          }, 3500);
        }
      };
      const waitingTitle = () => o.waitTitle || 'Complete your payment';
      /* Shown only for the moment it takes to ask the server: a spinner in the middle, nothing to tap. */
      const confirmView = () => {
        sheet.set(`<div class="res" style="min-height:60vh;display:flex;flex-direction:column;align-items:center;justify-content:center"><div class="wait-ring"></div><h3>Confirming transaction…</h3></div>`);
      };

      /* ----- opening the payment page (one at a time) ----- */
      const openPage = async (byPerson) => {
        if (done || !o.url) return;
        const now = Date.now();
        if (openedAt && now - openedAt < 1500) return;                 // a double tap or an echo: one page is enough
        const seq = ++openSeq;
        openedAt = now; leftApp = false; closedAt = null; notPaid = 0; App.state.payErr = null;
        if (win) { try { win.close(); } catch (_) {} win = null; }
        const h = await App.native.openPayment(o.url, { onClose: () => browserClosed(seq) });
        if (seq === openSeq) win = h; else { try { h.close(); } catch (_) {} }
      };
      const browserClosed = (seq) => {
        if (done || seq !== openSeq) return;                           // from an older open: ignore
        if (!leftApp && Date.now() - openedAt < NOISE_MS) return false; // noise right after opening: ignore (keep listening)
        returned();
      };
      /* The person is back from the payment page. */
      const returned = () => {
        if (done || closedAt) return;
        closedAt = Date.now(); notPaid = 0;
        confirmView();
        check();
      };

      /* ----- asking the server ----- */
      const check = async (force) => {
        if (done) return;
        // A check that never comes back (the phone went to sleep, the network stalled) must not block the next one.
        if (busy && !force && Date.now() - busyAt < 8000) return;
        busy = true; busyAt = Date.now(); const my = ++checkSeq;
        let r = null;
        try { r = await Promise.race([o.check(), new Promise((res) => setTimeout(() => res(null), 9000))]); } catch (_) {}
        if (my === checkSeq) busy = false;
        if (!r || done) return;
        if (r.state === 'ok') return finish('ok');
        if (r.state === 'refund') return finish('refund');
        if (r.state === 'err') return finish('err');
        if (!o.url && r.state === 'proc' && Date.now() - startedAt > 25000) return finish('proc');   // wallet order accepted, vendor still confirming
        if (!closedAt) return;                                          // still on the payment page: just wait
        // Back from the payment page and the server still says unpaid: a couple of quick re-checks (a just-made payment
        // can take a second to register), then the status screen shows it as not completed.
        if (r.state === 'pending') { notPaid++; if (notPaid >= 3) finish('warn'); }
        else if (r.state === 'proc' && Date.now() - closedAt > 6000) finish('proc');
      };
      const loop = async () => {
        const my = ++runId;
        for (let i = 0; i < 100 && !done && my === runId; i++) {
          check();                                                       // never waited on: a slow answer cannot hold the loop
          await sleep(!o.url ? (i < 8 ? 1000 : 1800) : closedAt ? 1500 : 3000);
          // A wallet order has no payment page to wait for: after half a minute say it is still being processed.
          if (!o.url && !done && my === runId && Date.now() - startedAt > 30000) { finish('proc'); break; }
        }
        if (!done && my === runId) finish('proc');
      };

      /* ----- ending ----- */
      const stopListening = () => { subs.forEach((x) => { try { x.remove(); } catch (_) {} }); subs = []; };
      const closePage = () => { openSeq++; if (win) { try { win.close(); } catch (_) {} win = null; } };

      const cancel = () => {
        if (done) return; done = true; runId++; closePage();
        sheet.persistent = false; App.state.paying = false;
        if (o.resume) return notPaidView();
        stopListening(); sheet.close(); o.onDone && o.onDone('cancel');
      };

      const finish = (state) => {
        if (done) return; done = true; runId++; closePage();
        sheet.persistent = false; App.state.paying = false;
        if (state === 'warn' && o.resume) return notPaidView();
        const [title, text] = typeof results[state] === 'function' ? results[state]() : results[state];
        const icon = { ok: 'check', err: 'x', warn: 'clock', proc: 'clock', refund: 'x' }[state];
        const tone = state === 'ok' ? 'ok' : state === 'err' || state === 'refund' ? 'err' : 'warn';
        App.native.haptic(state === 'ok' ? 'success' : 'error');
        sheet.set(`<div class="res"><div class="res-ic ${tone}">${ui.icon(icon)}</div><h3>${esc(title)}</h3><p>${esc(text)}</p>${o.summary || ''}${state === 'ok' && o.extra ? o.extra() : ''}</div>
          <div class="btn-col">${state === 'warn' ? '<button class="btn btn-primary tap" id="again">Check again</button>' : ''}<button class="btn ${state === 'warn' ? 'btn-outline' : 'btn-primary'} tap" id="done">Done</button></div>`);
        $('#done', sheet.el).addEventListener('click', () => sheet.close());
        const again = $('#again', sheet.el); if (again) again.addEventListener('click', checkAgain);
        if (state !== 'warn') stopListening();
        o.onDone && o.onDone(state);
      };

      /* "Check again": ask the server once more, without opening anything. */
      const checkAgain = () => {
        done = false; sheet.persistent = true; App.state.paying = true; closedAt = Date.now(); notPaid = 0;
        confirmView();
        loop();
      };

      /* Payment page closed (or cancelled) with nothing paid. The person can pay again from here. */
      const notPaidView = () => {
        App.native.haptic('error');
        const list = o.gateways || [];
        const gw = (list.length ? list : [{ key: null, label: '' }]).map((g) => `<button class="btn btn-primary tap" data-resume="${esc(g.key || '')}">${list.length > 1 ? 'Pay with ' + esc(g.label) : 'Complete payment'}</button>`).join('');
        sheet.set(`<div class="res"><div class="res-ic err">${ui.icon('x')}</div><h3>Payment cancelled</h3>
          <p>Your payment wasn't completed, so your order hasn't been placed yet. If you already paid, please don't pay again. We will confirm it and deliver your bundle automatically.</p>${o.summary || ''}<p class="note" id="cn"></p></div>
          <div class="btn-col">${gw}<button class="btn btn-tonal tap" id="again">Check again</button><button class="btn btn-outline tap" id="done">Done</button></div>`);
        $('#done', sheet.el).addEventListener('click', () => { stopListening(); sheet.close(); o.onDone && o.onDone('cancel'); });
        $('#again', sheet.el).addEventListener('click', checkAgain);
        // These buttons belong to THIS screen only (the screen is rebuilt every time, so nothing piles up).
        sheet.el.querySelectorAll('[data-resume]').forEach((b) => b.addEventListener('click', () => pickAgain(b)));
        if (!notified && o.onNotPaid) {
          notified = true;
          o.onNotPaid().then((r) => {
            if (!r) return;
            if (r.status && r.status !== 'pending_payment') { checkAgain(); return; }   // it actually went through
            const n = $('#cn', sheet.el); if (r.email && n) n.textContent = `We've emailed a link to ${r.email} so you can complete this payment later.`;
          }).catch(() => {});
        }
      };
      let restarting = false;
      const pickAgain = async (b) => {
        if (restarting) return; restarting = true;
        ui.busy(b, true, 'Opening payment');
        let url;
        try { url = await o.resume(b.dataset.resume || null); } catch (x) { ui.busy(b, false); restarting = false; return ui.toast((x && x.message) || 'Could not restart the payment.', 'err'); }
        ui.busy(b, false); restarting = false;
        if (!url) return checkAgain();                                     // it was already paid
        o.url = url; done = false; sheet.persistent = true; App.state.paying = true; closedAt = null; notPaid = 0; openedAt = 0;
        waitView(waitingTitle(), 'Opening the secure payment page…', true);
        setTimeout(() => openPage(false), OPEN_DELAY_MS);
        loop();
      };

      /* ----- start ----- */
      if (P.App) {
        Promise.resolve(P.App.addListener('appStateChange', (s) => {
          if (done) return;
          if (!s.isActive) { leftApp = true; return; }
          if (o.url && openedAt && leftApp && !closedAt) returned(); else check(true);   // came back (from the payment page, or from reading the email)
        })).then((x) => subs.push(x)).catch(() => {});
        // The payment page sends the person straight back (traydaz://payment?reference=...): close it and confirm.
        Promise.resolve(P.App.addListener('appUrlOpen', (e) => {
          const u = (e && e.url) || '';
          if (done || !/^traydaz:\/\/payment/i.test(u)) return;
          try { o.onReturnUrl && o.onReturnUrl(u); } catch (_) {}
          closePage();
          returned();
        })).then((x) => subs.push(x)).catch(() => {});
      }
      const onVisible = () => { if (!document.hidden && !done) check(true); };
      document.addEventListener('visibilitychange', onVisible);
      subs.push({ remove: () => document.removeEventListener('visibilitychange', onVisible) });
      waitView(waitingTitle(), o.waitText || (o.url ? 'Opening the secure payment page…' : 'Please wait…'), !!o.url);
      if (o.url) setTimeout(() => openPage(false), OPEN_DELAY_MS);
      loop();
    },
  };

  /* Let the person choose a gateway when the admin has switched on more than one (as on the website).
     Resolves with a gateway key, null (none listed: the server decides), or undefined (cancelled). */
  App.pickGateway = (amount) => new Promise((resolve) => {
    const list = App.gatewaysFor(amount);
    if (list.length < 2) return resolve(list[0] ? list[0].key : null);
    let chosen = false;
    const sh = ui.sheet({ onClose: () => { if (!chosen) resolve(undefined); } });
    sh.set(`<h3 class="sheet-title">Choose payment method</h3><p class="sheet-sub">Pay online through:</p>
      <div class="btn-col">${list.map((g) => `<button class="btn btn-primary tap" data-gw="${esc(g.key)}">${esc(g.label)}</button>`).join('')}<button class="btn btn-outline tap" data-gw="">Cancel</button></div>`);
    sh.el.querySelectorAll('[data-gw]').forEach((b) => b.addEventListener('click', () => {
      if (chosen) return; chosen = true;
      const k = b.dataset.gw; sh.close(); resolve(k || undefined);
    }));
  });
  /* "How do you want to pay?" for anything paid outside the checkout screen (agent plans, upgrades).
     The wallets come first and can be picked only when they cover the amount.
     Resolves with { wallet: 'wallet' | 'agent_wallet' } or { gateway: key | null }, or undefined (closed). */
  App.payChoice = ({ amount, wallets = ['wallet'], title = 'How do you want to pay?', names = {} } = {}) => new Promise((resolve) => {  // eslint-disable-line no-param-reassign
    if (App._payOpen) return resolve(undefined);                 // a quick double tap must not open two sheets
    App._payOpen = true;
    const _res = resolve; resolve = (v) => { App._payOpen = false; _res(v); };
    const S = App.state, sym = '₦', fmt = App.fmt;
    const price = Number(amount);
    const opts = [];
    const build = () => {
      opts.length = 0;
      wallets.forEach((w) => {
        const src = w === 'agent_wallet' ? S.agentWallet : S.wallet;
        const bal = src ? Number(src.balance) : 0;
        opts.push({ v: w, wallet: true, t: names[w] || (w === 'agent_wallet' ? 'Agent wallet' : 'Wallet'), sub: fmt.money(bal, sym), off: !(src && bal >= price) });
      });
      App.onlineOptions(price, sym).forEach((o) => opts.push(Object.assign(o, { v: 'gw:' + o.v })));
    };
    let pick = null, done = false;
    const sh = ui.sheet({ onClose: () => { if (!done) resolve(undefined); } });
    const draw = () => {
      if (!pick || (opts.find((o) => o.v === pick) || {}).off) pick = (opts.find((o) => !o.off) || {}).v || null;
      sh.set(`<h3 class="sheet-title">${esc(title)}</h3>
        <p class="pm-amt">Amount to pay <b>${fmt.money(price, sym)}</b></p>
        <div class="pm-list">${opts.map((x) => `<button class="pm-row tap${x.v === pick ? ' on' : ''}" data-pmv="${esc(x.v)}" ${x.off ? 'aria-disabled="true"' : ''}>
          <span class="pm-ic">${ui.art(x.wallet ? 'wallet' : 'bank')}</span>
          <span class="pm-tx"><b>${esc(x.t)}</b><small>${esc(x.sub)}</small>${x.wallet && x.off ? `<em>Balance is less than ${fmt.money(price, sym)}</em>` : x.off && x.why ? `<em>${esc(x.why)}</em>` : ''}</span>
          ${x.wallet && x.off ? `<span class="pm-add" data-pm-add="${esc(x.v)}">Add money</span>` : '<span class="pm-radio"><i></i></span>'}</button>`).join('')}</div>
        <div class="btn-col" style="margin-top:16px"><button class="btn btn-primary tap" id="pmGo" ${pick ? '' : 'disabled'}>Pay ${fmt.money(price, sym)}</button></div>`);
      sh.el.querySelector('#pmGo').addEventListener('click', () => {
        done = true; sh.close();
        resolve(pick.startsWith('gw:') ? { gateway: pick.slice(3) || null } : { wallet: pick });
      });
    };
    sh.el.addEventListener('click', (e) => {
      const add = e.target.closest('[data-pm-add]');
      if (add) { done = true; sh.close(); resolve(undefined); setTimeout(() => (add.dataset.pmAdd === 'agent_wallet' ? App.agent.dashboard() : App.actions.fund()), 300); return; }
      const r = e.target.closest('[data-pmv]');
      if (r && r.getAttribute('aria-disabled') !== 'true') { pick = r.dataset.pmv; App.native.haptic('light'); draw(); }
    });
    build(); draw();
    // fresh balances (and the payment methods, if they could not be loaded at start-up)
    Promise.all([App.api('/wallet'), App.ensureGateways(), wallets.includes('agent_wallet') ? App.api('/agent/wallet') : Promise.resolve({ ok: false })]).then(([w, , aw]) => {
      if (sh.closed) return;
      if (w.ok) S.wallet = w.data.data || w.data;
      if (aw.ok) S.agentWallet = aw.data.data || aw.data;
      build(); draw();
    });
  });

  // order status -> tracker state
  App.pay.orderState = (status) => (status === 'delivered' ? 'ok' : status === 'refunded' ? 'refund' : status === 'failed' ? 'err' : status === 'pending_payment' ? 'pending' : 'proc');
  // payment-confirm status -> tracker state
  App.pay.confirmState = (status) => (status === 'success' ? 'ok' : status === 'failed' ? 'err' : 'pending');
})();
