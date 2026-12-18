// Traydaz mobile app: settings you may want to change.
window.TDZ = {
  API_BASE: 'https://api.traydaz.com.ng/api/v1',   // same API as the website
  SITE: 'https://traydaz.com.ng',
  // Hosts the payment page sends people back to when a payment finishes (the app closes the payment window there).
  RETURN_HOSTS: ['traydaz.com.ng'],
  // Same contact details as the website (footer, Contact page and the chat button).
  WHATSAPP: '2348055838893',
  PHONE: '+2348055838893',
  PHONE_LABEL: '0805 583 8893',
  EMAIL: 'hello@traydaz.com.ng',
  REPO: 'asbarde2015/traydaz_app',                                  // filled in automatically by the release workflow
  APK_NAME: 'Traydaz.apk',
  MIN_SPLASH_MS: 1100,   // just long enough for the logo to draw (the data is shown from the phone meanwhile)
  // Pictures used on the intro slides, home banners and agent screens. Swap in your own photos (keep the names, landscape works best).
  PHOTOS: {
    network: 'assets/photos/every-network.jpg', // the "Every network" banner: phone with the network logos around it
    kiosk: 'assets/photos/kiosk.jpg',   // someone buying data on their phone
    agent: 'assets/photos/agent.jpg',   // an agent at work
  },
  // How the installed app finds out about updates:
  //   'off'    = never (use this for Google Play and App Store builds; the stores deliver updates)
  //   'github' = shows a banner when a newer Traydaz.apk is published on GitHub (direct-download builds only)
  UPDATE_CHECK: 'off',
  // Store links, used by the in-app "Rate the app" row once your listings are live (leave blank until then).
  PLAY_STORE_URL: '',
  APP_STORE_URL: '',
  // iPhone only: true = the agent plans (paid website/app plans) are not sold inside the iPhone app; the plans screen points to the website instead.
  HIDE_AGENT_PURCHASE_ON_IOS: true,
  PRIVACY_URL: 'https://traydaz.com.ng/policy',
  DELETE_ACCOUNT_URL: 'https://traydaz.com.ng/delete-account',
  // App lock: how long the app can stay in the background before it asks for the fingerprint / PIN again.
  LOCK_GRACE_SECONDS: 30,
  // Used only until the server answers (or if the phone is offline on first launch).
  FALLBACK_COUNTRIES: [
    { code: 'NG', name: 'Nigeria', currency: 'NGN', symbol: '₦', dial_code: '234', phone_digits: 11, coming_soon: false, services: ['data', 'airtime', 'cable', 'electricity', 'exam'] },
  ],
  // Network colours, by the network's slug. Anything not listed gets a neutral badge.
  NETWORKS: {
    mtn:       { name: 'MTN',     tag: 'MTN',  logo: 'assets/networks/mtn.png',  bg: '#FFCB05', fg: '#1B1500', bg2: '#FF9F00', line: 'Everywhere you go, a plan that fits.' },
    airtel:    { name: 'Airtel',  tag: 'AIR',  logo: 'assets/networks/airtel.png',  bg: '#E40000', fg: '#FFFFFF', bg2: '#7A000E', line: 'Fast data and airtime for every budget.' },
    glo:       { name: 'Glo',     tag: 'GLO',  logo: 'assets/networks/glo.png',  bg: '#0A8F3F', fg: '#FFFFFF', bg2: '#6CCB2C', line: 'Big bundles that go further.' },
    '9mobile': { name: '9mobile', tag: '9MOB', logo: 'assets/networks/9mobile.png', bg: '#006B35', fg: '#FFFFFF', bg2: '#A6CE39', line: 'Smart plans, steady speeds.' },
    etisalat:  { name: '9mobile', tag: '9MOB', logo: 'assets/networks/9mobile.png', bg: '#006B35', fg: '#FFFFFF', bg2: '#A6CE39', line: 'Smart plans, steady speeds.' },
  },
};
