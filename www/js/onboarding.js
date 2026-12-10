/* Onboarding: three intro slides (swipe, dots). Traydaz is Nigeria-only, so there is no country step. */
(() => {
  'use strict';
  const { $, $$, esc } = App;
  const ui = App.ui;

  const SLIDES = [
    { title: 'Data, airtime and bills in seconds', text: 'MTN, Airtel, Glo and 9mobile data, plus DStv, GOtv, electricity and exam pins, any time of day.' },
    { title: 'Pay by bank transfer. No account needed', text: 'Buy as a guest, or keep a wallet with your own account number for quick top-ups.' },
    { title: 'Turn your phone into a data business', text: 'Become an agent, buy at agent prices and keep the profit on every sale.' },
  ];

  /* The picture half of each slide: a drawn scene (assets/onboarding/slide-1..3.webp). */
  const stage = (i) => `<img class="ob-art" src="assets/onboarding/slide-${i + 1}.webp" alt="" />`;

  App.onboarding = {
    /* Only the country step (older installs that were updated, or a country that closed). */
    async pickCountry() {
      const root = $('#onboard'); root.hidden = false; root.style.cssText = '';
      const code = await countryStep(root);
      App.country.set(code); root.hidden = true;
    },
    run() {
      return new Promise((resolve) => {
        const root = $('#onboard');
        root.hidden = false;
        root.innerHTML = `
          <img class="ob-logo" src="assets/logo-white.png" alt="Traydaz" />
          <button class="ob-skip tap" id="obSkip">Skip</button>
          <button class="ob-skip tap hide" id="obLogin">Log in</button>
          <div class="ob-track" id="obTrack">${SLIDES.map((s, i) => `
            <div class="ob-slide${i ? '' : ' on'}">
              <div class="ob-stage ob-s${i}">${stage(i)}</div>
              <div class="ob-copy">
                <h1>${esc(s.title)}</h1><p>${esc(s.text)}</p>
              </div>
            </div>`).join('')}</div>
          <div class="ob-foot">
            <div class="dots">${SLIDES.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>
            <button class="btn btn-primary tap" id="obNext">Next</button>
          </div>`;

        const track = $('#obTrack', root), slides = $$('.ob-slide', root), dots = $$('.dots i', root);
        const next = $('#obNext', root), login = $('#obLogin', root), skip = $('#obSkip', root);
        let idx = 0;
        const go = (i) => {
          idx = Math.max(0, Math.min(SLIDES.length - 1, i));
          track.style.transform = `translateX(${-idx * (100 / SLIDES.length)}%)`;
          slides.forEach((s, n) => s.classList.toggle('on', n === idx));
          dots.forEach((d, n) => d.classList.toggle('on', n === idx));
          const last = idx === SLIDES.length - 1;
          next.textContent = last ? 'Get started' : 'Next';
          login.classList.toggle('hide', !last);
          skip.classList.toggle('hide', last);
        };
        const close = (to) => {
          App.store.set('onboarded', true);
          root.style.transition = 'opacity .4s, transform .5s';
          root.style.opacity = '0'; root.style.transform = 'scale(1.03)';
          setTimeout(() => { root.hidden = true; resolve(to); }, 420);
        };
        // The last step before the main page: which country are you in?
        const finish = async (to) => {
          App.onboarding.back = null;
          close(to);
        };
        next.addEventListener('click', () => (idx < SLIDES.length - 1 ? go(idx + 1) : finish('home')));
        login.addEventListener('click', () => finish('login'));
        skip.addEventListener('click', () => finish('home'));

        // swipe
        let x0 = null, y0 = 0;
        track.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
        track.addEventListener('touchend', (e) => {
          if (x0 == null) return;
          const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
          if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) { App.native.haptic('light'); go(idx + (dx < 0 ? 1 : -1)); }
          x0 = null;
        });
        App.onboarding.back = () => { if (idx > 0) { go(idx - 1); return true; } return false; };
        go(0);
      });
    },
  };

  /* Country step. Preselects the detected (or previously saved) country; "coming soon" ones can't be picked. */
  async function countryStep(root) {
    root.innerHTML = `<div class="cty-step">
      <div class="ob-brand lite" style="margin:calc(var(--sat) + 28px) 0 6px"><img src="assets/mark.png" alt="" /><span>trayd<b>a</b>z</span></div>
      <h1>Where are you?</h1><p class="lead">Pick your country to see its networks, prices and currency. You can change it later in Settings.</p>
      <div class="cty-list" id="ctyList">${ui.skel(3)}</div>
      <div class="ob-foot"><button class="btn btn-primary tap" id="ctyGo" disabled>Continue</button></div></div>`;
    let pick = await App.country.initial();
    const list = $('#ctyList', root), go = $('#ctyGo', root);
    if (App.country.note) list.insertAdjacentHTML('beforebegin', `<div class="banner" style="margin:0 0 14px">${ui.icon('info')}<div>${esc(App.country.note)}</div></div>`);
    const draw = () => { list.innerHTML = App.countryList(pick); go.disabled = false; };
    draw();
    return new Promise((resolve) => {
      list.addEventListener('click', (e) => {
        const b = e.target.closest('[data-cty]'); if (!b || b.disabled) return;
        pick = b.dataset.cty; App.native.haptic('light'); draw();
      });
      go.addEventListener('click', () => resolve(pick));
    });
  }
})();
