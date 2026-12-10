/* Art: real network logos and the illustrated service tiles (drawn in SVG, so they stay sharp and light). */
(() => {
  'use strict';
  const { esc } = App;
  const ui = App.ui;

  /* A network's badge: its real logo when we have one, else its short tag on its colour. */
  ui.netBadge = (m, cls = '') => {
    if (typeof m === 'string') m = App.netMeta(m);
    m = m || {};
    const logo = m.logo || (m.name && App.netMeta(m.name).logo);
    if (logo) return `<span class="net net-logo ${cls}"><img src="${esc(logo)}" alt="${esc(m.name || '')}" /></span>`;
    return `<span class="net ${cls}" style="background:${m.bg || '#021D43'};color:${m.fg || '#fff'}">${esc(m.tag || '?')}</span>`;
  };

  /* Illustrated tiles. Each is a glossy rounded square with a small scene on it. */
  const tile = (id, c1, c2, body) => `<svg class="art" viewBox="0 0 64 64" aria-hidden="true">
    <defs><linearGradient id="g-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
    <rect width="64" height="64" rx="19" fill="url(#g-${id})"/>
    <ellipse cx="20" cy="11" rx="22" ry="11" fill="#fff" opacity=".16"/>
    <circle cx="54" cy="56" r="16" fill="#000" opacity=".07"/>
    ${body}</svg>`;

  const ART = {
    data: () => tile('data', '#3B82F6', '#1E3A8A', `
      <path d="M15 28a24 24 0 0 1 34 0" stroke="#fff" stroke-width="4.5" fill="none" stroke-linecap="round"/>
      <path d="M21 35a15 15 0 0 1 22 0" stroke="#fff" stroke-width="4.5" fill="none" stroke-linecap="round" opacity=".9"/>
      <path d="M27 42a6.5 6.5 0 0 1 10 0" stroke="#fff" stroke-width="4.5" fill="none" stroke-linecap="round" opacity=".8"/>
      <circle cx="32" cy="48" r="3.4" fill="#F6CF4E"/>`),
    airtime: () => tile('air', '#FF8A5B', '#E23B4E', `
      <rect x="21" y="12" width="20" height="38" rx="5" fill="#fff"/>
      <rect x="24" y="17" width="14" height="22" rx="2" fill="#FFE3D6"/>
      <circle cx="31" cy="45" r="2" fill="#E23B4E"/>
      <rect x="44" y="34" width="4" height="8" rx="1.5" fill="#fff" opacity=".7"/>
      <rect x="49.5" y="29" width="4" height="13" rx="1.5" fill="#fff" opacity=".85"/>
      <rect x="55" y="23" width="4" height="19" rx="1.5" fill="#fff"/>
      <path d="M27 28l3 3 5-6" stroke="#E23B4E" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`),
    cable: () => tile('tv', '#9B6BFF', '#5B21B6', `
      <path d="M25 12l7 8 7-8" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="11" y="20" width="42" height="28" rx="6" fill="#fff"/>
      <rect x="15" y="24" width="34" height="20" rx="3" fill="#2A1366"/>
      <path d="M29 29v10l9-5z" fill="#F6CF4E"/>
      <rect x="22" y="50" width="20" height="3.5" rx="1.75" fill="#fff" opacity=".75"/>`),
    electricity: () => tile('pow', '#FFC83D', '#F08200', `
      <circle cx="32" cy="27" r="13" fill="#fff"/>
      <rect x="26" y="39" width="12" height="7" rx="2" fill="#fff" opacity=".9"/>
      <rect x="27.5" y="47.5" width="9" height="4" rx="2" fill="#fff" opacity=".75"/>
      <path d="M34 18l-8 11h6l-2 9 8-12h-6z" fill="#F08200"/>
      <path d="M12 22h4M48 22h4M16 10l3 3M48 10l-3 3" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".8"/>`),
    exam: () => tile('exam', '#2BC9A8', '#0B6E60', `
      <path d="M32 15l22 10-22 10-22-10z" fill="#fff"/>
      <path d="M19 30v9c0 4 6 8 13 8s13-4 13-8v-9l-13 6z" fill="#fff" opacity=".88"/>
      <path d="M52 26v12" stroke="#F6CF4E" stroke-width="3" stroke-linecap="round"/>
      <circle cx="52" cy="41" r="3.4" fill="#F6CF4E"/>`),
    agent: () => tile('agt', '#0D3F86', '#021D43', `
      <path d="M12 23l4-9h32l4 9z" fill="#E7B41A"/>
      <path d="M12 23h8a4 4 0 0 1-8 0zM20 23h8a4 4 0 0 1-8 0zM28 23h8a4 4 0 0 1-8 0zM36 23h8a4 4 0 0 1-8 0zM44 23h8a4 4 0 0 1-8 0z" fill="#fff"/>
      <path d="M12 23h8a4 4 0 0 1-8 0zM28 23h8a4 4 0 0 1-8 0zM44 23h8a4 4 0 0 1-8 0z" fill="#F6CF4E"/>
      <rect x="15" y="29" width="34" height="21" rx="2" fill="#fff"/>
      <rect x="20" y="34" width="10" height="16" rx="1.5" fill="#0D3F86"/>
      <rect x="34" y="34" width="11" height="8" rx="1.5" fill="#BFD5F5"/>`),
    wallet: () => tile('wal', '#F6CF4E', '#D99A0B', `
      <rect x="11" y="20" width="42" height="30" rx="7" fill="#021D43"/>
      <path d="M15 20l22-8 4 8" fill="#0D3F86"/>
      <rect x="37" y="30" width="18" height="11" rx="4" fill="#E7B41A"/>
      <circle cx="43" cy="35.5" r="2.4" fill="#021D43"/>`),
    deals: () => tile('deal', '#FF9F43', '#E8361C', `
      <path d="M32 11c2 8 12 12 12 24a12 12 0 0 1-24 0c0-6 3-9 6-12 0 5 2 7 4 8-1-8 0-14 2-20z" fill="#fff"/>
      <path d="M32 33c1 3 5 5 5 9a5 5 0 0 1-10 0c0-3 2-5 5-9z" fill="#FFB020"/>`),
    bank: () => tile('bank', '#22B8CF', '#0B5E8E', `
      <path d="M32 11 54 22v4H10v-4z" fill="#fff"/>
      <rect x="10" y="47" width="44" height="6" rx="2" fill="#fff"/>
      <rect x="15" y="29" width="6" height="15" rx="1.5" fill="#fff" opacity=".92"/><rect x="25" y="29" width="6" height="15" rx="1.5" fill="#fff" opacity=".92"/>
      <rect x="35" y="29" width="6" height="15" rx="1.5" fill="#fff" opacity=".92"/><rect x="45" y="29" width="6" height="15" rx="1.5" fill="#fff" opacity=".92"/>
      <circle cx="32" cy="19" r="3" fill="#F6CF4E"/>`),
    help: () => tile('help', '#25D366', '#0E8A4A', `
      <path d="M32 13a19 19 0 0 0-16.4 28.5L13 51l9.8-2.5A19 19 0 1 0 32 13z" fill="#fff"/>
      <path d="M25.5 24.5c.6-1.3 1.2-1.3 1.8-1.3h1.5c.5 0 1 .2 1.3 1l1.6 3.8c.2.5.1 1.1-.3 1.5l-1.2 1.4c1.4 2.6 3.5 4.6 6 6l1.5-1.3c.4-.4 1-.5 1.5-.3l3.8 1.7c.7.3 1 .9.9 1.5-.4 2.4-2.3 3.9-4.6 3.8-8-.4-14.7-7.3-14.6-14.4 0-1.2.4-2.4.8-3.4z" fill="#0E8A4A"/>`),
  };
  ui.art = (kind) => (ART[kind] || ART.data)();

  /* Plan sizes as people say them: 750.0MB -> 750MB, 685.0GB -> 685GB. */
  ui.size = (l) => String(l || '').replace(/\.0+(?=\s*[KMGT]?B\b)/i, '');

  /* Promo banners for the home screen: photos and drawn scenes, each opening part of the app. */
  ui.banners = (deals) => {
    const P = App.cfg.PHOTOS || {};
    const naira = (n) => '₦' + Number(n || 0).toLocaleString('en-NG', { maximumFractionDigits: 0 });
    const best = (deals || []).slice().sort((a, b) => a.price - b.price)[0];
    const logos = ['mtn', 'airtel', 'glo', '9mobile'].map((s) => `<img src="assets/networks/${s}.png" alt="" />`).join('');
    return [
      { cls: 'bn-photo bn-side', go: 'data-tab="shop"', img: P.network || P.kiosk, kicker: 'Every network', title: best ? `${esc(App.netMeta(best.network).name || best.network_name)} ${esc(ui.size(best.label))} for ${naira(best.price)}` : 'Cheap data, in seconds', cta: 'Buy data' },
      { cls: 'bn-logos', go: 'data-tab="shop"', art: `<div class="bn-fan">${logos}</div>`, kicker: 'Today only', title: 'Hot deals on every network', cta: 'See deals' },
      { cls: 'bn-bills', go: 'data-svc-go="cable" data-shop=""', art: `<div class="bn-tiles">${ui.art('cable')}${ui.art('electricity')}${ui.art('exam')}</div>`, kicker: 'Pay bills', title: 'TV, power and exam pins', cta: 'Pay a bill' },
      { cls: 'bn-photo bn-agent', go: 'data-act="agent"', img: P.agent, kicker: 'Earn with Traydaz', title: 'Become an agent and earn on every sale', cta: 'Start earning' },
    ].map((b, i) => `<button class="bn ${b.cls} tap" ${b.go} style="--i:${i}">
        ${b.img ? `<img class="bn-img" src="${esc(b.img)}" alt="" loading="lazy" />` : ''}${b.art || ''}
        <span class="bn-copy"><small>${b.kicker}</small><b>${b.title}</b><em>${b.cta} ${ui.icon('arrow-right')}</em></span>
      </button>`).join('');
  };
})();
