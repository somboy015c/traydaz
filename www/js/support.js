/* Support tab: the Traydaz Assistant, contact tiles, FAQs and policy. */
(() => {
  'use strict';
  const { esc } = App;
  const ui = App.ui, cfg = App.cfg;
  const FAQ = [
    ["My data hasn't arrived yet. What do I do?", "Delivery normally takes a few minutes after payment. If it has been longer than an hour, open Orders to see the status, then ask the Traydaz Assistant above or message us on WhatsApp with the order reference."],
    ["I entered the wrong recipient number", "Once a bundle is delivered it can't be reversed or refunded, so please double-check the number first. If it hasn't been delivered yet, contact us right away and we will try to stop it."],
    ["What payment methods do you accept?", "Two ways. Pay online: at checkout you get a one-time account number (through Asbify) to send the exact amount to, and your order goes through as soon as the money lands. Or, with an account, pay from your wallet: add money once and use it for anything. Agents can also pay from their agent wallet."],
    ["Do I need an account to buy?", "No. You can buy as a guest. An account gives you a wallet (add money once and pay with it anywhere) and keeps your order history on every device."],
    ["How do I stop typing my password every time?", "Sign in once, then open Settings and turn on App lock. You can open the app with your fingerprint or a 4-digit PIN and stay signed in on that phone."],
    ["How do I become an agent?", "Tap Agents on the Home tab (or Earn with Traydaz in Settings). Pick a plan (Basic to sell by hand from your phone, Pro for your own website, Premium for a website, app and your own domain), pay in the app, add your details and we review it within 24 hours."],
  ];
  const tile = (icon, title, sub, attr) => `<button class="row tap" ${attr}><span class="ci">${ui.icon(icon)}</span><span class="tx2"><b>${esc(title)}</b><small>${esc(sub)}</small></span><span class="chev">${ui.icon('chev-right')}</span></button>`;

  App.screens.support = {
    render() {
      return `<div class="stag"><h1 class="page-title">Support</h1><p class="page-sub">We are here to help, every day.</p>
        <button class="as-hero tap" data-act="assistant">
          <span class="as-hero-av"><img src="assets/mark.png" alt="" /><i></i></span>
          <span class="as-hero-tx"><small>Online now</small><b>Ask the Traydaz Assistant</b></span>
          <span class="as-hero-go">${ui.icon('arrow-right')}</span>
        </button>
        <div class="list">
          ${tile('phone', 'Call', cfg.PHONE_LABEL || cfg.PHONE, `data-act="call"`)}
          ${tile('whatsapp', 'WhatsApp', (cfg.PHONE_LABEL || 'Chat with our team'), `data-url="https://wa.me/${cfg.WHATSAPP}"`)}
          ${tile('mail', 'Email us', cfg.EMAIL, `data-act="email"`)}
        </div>
        <div class="h-sec">Frequently asked</div>
        ${FAQ.map(([q, a]) => `<div class="faq"><button class="tap" data-faq data-quiet="1"><span>${esc(q)}</span>${ui.icon('chev-down')}</button><div class="a">${esc(a)}</div></div>`).join('')}
        <div class="list" style="margin-top:6px">${tile('file', 'Privacy & Policy', 'Read how we handle your data', `data-act="policy"`)}</div>
      </div>`;
    },
    mount(root) {
      root.addEventListener('click', (e) => {
        const f = e.target.closest('[data-faq]'); if (f) f.parentElement.classList.toggle('open');
      });
    },
  };
  Object.assign(App.actions, {
    call: () => App.native.link(`tel:${cfg.PHONE}`),
    email: () => App.native.link(`mailto:${cfg.EMAIL}`),
  });
})();
