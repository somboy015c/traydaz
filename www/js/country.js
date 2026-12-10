/* Country: the list shown in onboarding and on the Me screen, and what happens when the country changes. */
(() => {
  'use strict';
  const { $, $$, esc } = App;
  const ui = App.ui, S = App.state;

  // 'GH' -> 🇬🇭 (regional-indicator letters; no image files needed)
  const flag = (code) => String(code || '').toUpperCase().replace(/[A-Z]/g, (c) => String.fromCodePoint(127397 + c.charCodeAt(0)));
  App.flag = flag;

  /* The cards. `selected` is the code ticked right now. */
  App.countryList = (selected) => {
    const list = S.countries.length ? S.countries : App.cfg.FALLBACK_COUNTRIES;
    return list.map((c) => `<button class="cty tap${c.code === selected ? ' on' : ''}" data-cty="${esc(c.code)}" ${c.coming_soon ? 'disabled' : ''} data-quiet="1">
      <span class="cty-flag">${flag(c.code)}</span>
      <span class="cty-tx"><b>${esc(c.name)}</b><small>${c.coming_soon ? 'Coming soon' : esc(c.currency + ' · ' + c.symbol)}</small></span>
      ${c.coming_soon ? '<span class="pill pill-gray">Soon</span>' : `<span class="cty-tick">${ui.icon('check')}</span>`}</button>`).join('');
  };

  /* Which country to start on: a saved one, else where the phone is (the server looks at its IP), else the default. */
  App.country.initial = async () => {
    const saved = App.store.get('country');
    const r = await App.country.load(!saved);
    const open = (code) => S.countries.some((c) => c.code === code && !c.coming_soon);
    App.country.note = '';
    if (saved && open(saved)) return saved;
    if (r.detected && open(r.detected)) return r.detected;
    App.country.note = 'Please select your country.';
    return open(r.def) ? r.def : (S.countries.find((c) => !c.coming_soon) || { code: 'GH' }).code;
  };

  /* After the country changes: refetch what depends on it and redraw. */
  App.onCountryChanged = async () => {
    App.nav.closeAll();
    S.orders = null;
    await App.loadPublic();
    App.markStale('home', 'shop', 'orders', 'me');
    ['home', 'shop', 'me', 'orders'].forEach((n) => App.refresh(n, true));
    if (App.session.loggedIn) App.refreshData();
  };

  /* Me -> Country */
  App.actions.country = () => { ui.toast('Traydaz sells in Nigeria, with prices in naira.'); };
  App.actions.countryPicker = () => {
    const s = ui.sheet({});
    const acct = S.user && S.user.country;
    const draw = () => {
      s.set(`<h3 class="sheet-title">Choose your country</h3>
        <p class="sheet-sub">You will see the data, airtime and bills sold in that country, in its currency.</p>
        <div class="cty-list">${App.countryList(S.country)}</div>
        ${acct && acct !== S.country ? `<p class="note">Your wallet is in ${esc((S.countries.find((c) => c.code === acct) || {}).currency || '')} and only pays in ${esc((S.countries.find((c) => c.code === acct) || {}).name || 'your country')}. In other countries you pay with card or bank transfer.</p>` : ''}
        ${acct ? `<p class="note">Your account country is ${esc((S.countries.find((c) => c.code === acct) || {}).name || acct)}. It can only be changed by support.</p>` : ''}`);
    };
    draw();
    s.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cty]'); if (!b || b.disabled) return;
      const code = b.dataset.cty; s.close();
      if (code === S.country) return;
      App.country.set(code);
      ui.toast('Country changed to ' + ((S.countries.find((c) => c.code === code) || {}).name || code), 'ok');
    });
    App.country.load().then(draw);
  };
})();
