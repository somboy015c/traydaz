/* Traydaz Assistant: the same AI helper as the website's chat button (POST /assistant/chat).
   It suggests the best plans (tap one to buy it here) and helps with basic problems; WhatsApp is one tap away. */
(() => {
  'use strict';
  const { $, esc } = App;
  const ui = App.ui, cfg = App.cfg;
  const KEY = 'care_chat';
  const WA_LOCAL = () => '0' + String(cfg.WHATSAPP || '').replace(/^234/, '').replace(/(\d{3})(\d{3})(\d{4})$/, '$1 $2 $3');
  const naira = (n) => '₦' + Number(n || 0).toLocaleString('en-GB', { maximumFractionDigits: 2 });
  const STARTERS = ['Cheapest MTN 1GB', 'Best Airtel plan for a month', 'Glo data under ₦1,000', 'My data has not arrived'];

  const load = () => { const h = App.store.get(KEY, []); return Array.isArray(h) ? h.slice(-20) : []; };
  const save = (h) => App.store.set(KEY, h.slice(-20));

  const planCards = (plans) => !plans || !plans.length ? '' : `<div class="as-plans">${plans.map((p) => {
    const meta = [p.plan_type, p.validity_days ? p.validity_days + (p.validity_days === 1 ? ' day' : ' days') : ''].filter(Boolean).join(' · ');
    return `<button class="as-plan tap" data-as-plan="${esc(p.id)}" data-as-net="${esc(p.network)}">
      ${ui.netBadge(App.netMeta(p.network))}
      <span class="as-what"><b>${esc(p.label)} · ${naira(p.price)}</b><small>${esc(meta || p.network_name || '')}</small></span>
      <span class="as-buy">Buy</span></button>`;
  }).join('')}</div>`;

  const bubble = (m) => `<div class="as-msg ${m.role === 'user' ? 'me' : 'bot'}${m.typing ? ' typing' : ''}">${m.typing ? '<i></i><i></i><i></i>' : esc(m.content)}</div>${m.plans ? planCards(m.plans) : ''}`;

  /* Buy a plan the assistant suggested: the same steps as tapping it on the Buy tab. */
  const buy = async (id, slug) => {
    await App.screens.shop.load();
    const nets = (App.state.services && App.state.services.data && App.state.services.data.networks) || [];
    const net = nets.find((n) => n.slug === slug || (App.netMeta(n.slug).name || '').toLowerCase() === String(slug).toLowerCase());
    const b = net && (net.bundles || []).find((x) => String(x.id) === String(id));
    if (!b) return ui.toast('That plan is no longer on sale. Ask for another one.', 'err');
    App.screens.shop.buyData(net, b);
  };

  App.assistant = {
    open(first) {
      let history = load(), busy = false;
      const page = App.nav.push(`
        <div class="as-head">
          <button class="back tap" data-back aria-label="Back">${ui.icon('arrow-left')}</button>
          <span class="as-av"><img src="assets/mark.png" alt="" /><i></i></span>
          <div class="as-title"><b>Traydaz Assistant</b><small>Online now</small></div>
          <button class="as-wa tap" data-url="https://wa.me/${esc(cfg.WHATSAPP)}" aria-label="Chat on WhatsApp">${ui.icon('whatsapp')}</button>
        </div>
        <div class="as-log" id="asLog"></div>
        <div class="as-chips" id="asChips"></div>
        <form class="as-form" id="asForm" autocomplete="off">
          <input id="asIn" type="text" maxlength="600" placeholder="Ask about plans, orders, payments..." enterkeyhint="send" />
          <button class="tap" type="submit" aria-label="Send">${ui.icon('arrow-right')}</button>
        </form>
        <p class="as-note">Prefer a person? <button class="link tap" data-url="https://wa.me/${esc(cfg.WHATSAPP)}">Chat with us on WhatsApp</button></p>`);
      const log = $('#asLog', page), chips = $('#asChips', page), input = $('#asIn', page);

      const draw = (extra) => {
        log.innerHTML = bubble({ role: 'assistant', content: 'Hi! I am the Traydaz Assistant. Tell me your network and budget and I will find you the best data plan. I can also help if an order has not arrived.' })
          + history.map(bubble).join('') + (extra ? bubble(extra) : '');
        chips.innerHTML = history.length || busy ? '' : STARTERS.map((c) => `<button class="tap" type="button" data-chip>${esc(c)}</button>`).join('');
        requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
      };

      const send = async (text) => {
        text = (text || '').trim();
        if (!text || busy) return;
        busy = true;
        history.push({ role: 'user', content: text });
        draw({ role: 'assistant', typing: true });
        const r = await App.api('/assistant/chat', { method: 'POST', body: { messages: history.map((m) => ({ role: m.role, content: m.content })).slice(-12) } });
        const reply = r.ok && r.data && r.data.reply ? r.data.reply
          : r.status === 429 ? `You are sending messages quickly. Please wait a minute, or chat with us on WhatsApp (${WA_LOCAL()}).`
          : `I could not connect just now. Please try again, or chat with us on WhatsApp (${WA_LOCAL()}).`;
        const plans = r.ok && r.data && r.data.plans && r.data.plans.length ? r.data.plans : undefined;
        history.push({ role: 'assistant', content: reply, plans });
        save(history);
        busy = false;
        draw();
        App.native.haptic('light');
      };

      $('#asForm', page).addEventListener('submit', (e) => { e.preventDefault(); const t = input.value; input.value = ''; send(t); });
      page.addEventListener('click', (e) => {
        const c = e.target.closest('[data-chip]'); if (c) return send(c.textContent);
        const p = e.target.closest('[data-as-plan]'); if (p) return buy(p.dataset.asPlan, p.dataset.asNet);
        if (e.target.closest('[data-as-clear]')) { history = []; save(history); draw(); }
      });
      draw();
      if (first) send(first);
    },
  };
  App.actions.assistant = () => App.assistant.open();
})();
