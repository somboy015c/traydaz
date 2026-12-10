# Traydaz: Mobile App (Android + iPhone)

One codebase for the Traydaz app on **Android and iPhone**, built with [Capacitor](https://capacitorjs.com). Plain HTML/CSS/JavaScript lives in the `www` folder.

**To publish it, follow `STORE-GUIDE.md`** (Google Play and App Store, step by step). Ready-to-paste store text is in `STORE-LISTING.md`.

## What the app does
- Animated splash, then 3 picture intro slides (first launch only). Nigeria only, prices in naira
- **Home:** wallet card, quick actions, sliding photo banners, the four networks with their real logos, illustrated tiles for every service, today's hot deals, the agent promo and recent orders
- Sells everything switched on in your admin: **data, airtime, cable TV, electricity and exam pins**, each network in its own branded store page
- **One checkout screen for every purchase.** Pay by bank transfer (Asbify) or from the wallet; the screen follows the order until it is delivered
- **No account needed to buy.** Guests pay by bank transfer; an account adds the wallet and order history
- Sign-up and first sign-in confirm the email with a **6-digit code**
- **App lock:** fingerprint / Face ID and/or a 4-digit PIN (Settings > App lock)
- **Delete Account** inside the app (needed by both stores)
- **Traydaz Assistant:** the same AI helper as the website chat button (Support tab, "Ask the Traydaz Assistant"). It suggests plans you can buy with one tap and hands over to WhatsApp
- **Agents:** apply, pick Basic, Pro or Premium, pay in the app and add the business details. The agent dashboard has a **Sell** tab (buy data for a customer from the agent wallet and see the cost, selling price and profit), orders, wallet, withdrawals and, for Pro and Premium, store settings

## Pictures
- `www/assets/onboarding/slide-1.webp` to `slide-3.webp`: the pictures on the three intro slides (864 × 1152, full-bleed, own blue background)
- `www/assets/photos/kiosk.jpg` and `agent.jpg`: the photos on the intro slides, banners and agent screens. Replace them with your own (landscape, about 1000 px wide) keeping the same names
- `www/assets/networks/`: the network logos
- `assets/`: app icon and splash screen sources (turned into every size automatically)

## Setup (once, in the browser)
1. Create a new **public** GitHub repository and upload the *contents* of this folder (the hidden `.github` folder matters, see below).
2. **Settings → Actions → General → Workflow permissions → Read and write permissions.**

## The two buttons
- **Actions → Release Android (Play Store AAB + APK) → Run workflow.** Builds a signed `Traydaz.aab` (upload to Google Play) and `Traydaz.apk` (direct download), raises the version and publishes both as the newest release.
- **Actions → Release iPhone app (App Store / TestFlight) → Run workflow.** Builds the iPhone app on a Mac in the cloud and uploads it to App Store Connect. It needs your Apple credentials as 7 secrets (STORE-GUIDE.md, Part C).

Direct-download link: `https://github.com/YOUR-USER/YOUR-REPO/releases/latest/download/Traydaz.apk`

## Things you can change
- `www/js/config.js`: API address, contact details, photo paths, update behaviour, store links
- `assets/`: app icon and splash screen sources (turned into every size automatically)
- `www/js/*.js`, `www/css/app.css` and `www/css/traydaz.css`: screens, texts and colours

After changing files, run the buttons again to publish a new version.

## Don't see the Run workflow button?
GitHub only shows it when the files are exactly at `.github/workflows/android.yml` and `.github/workflows/ios.yml` at the top level of the repo. Common causes: the `.github` folder was not uploaded (it starts with a dot, so drag-and-drop often skips it), or the folder itself was uploaded instead of its contents. Fix: Add file → Create new file, type `.github/workflows/android.yml` as the name, paste the contents of `workflow-copy/android.yml`, commit, and repeat for `ios.yml`.

## Good to know
- **Signing keys:** with no secrets the Android workflow creates a key and saves it in your public repo. That is fine for testing and direct downloads. For Google Play use your own private key (STORE-GUIDE.md, B1 and B2).
- **Guest checkout** must be switched on in your admin panel. If it is off the app asks people to log in first.
- **Backend change for the stores:** deploy `backend-account-deletion` so Delete Account works. `backend-optional-reference` from earlier is no longer needed (your server now returns payment references itself).
- **Local testing (optional):** Node 22, JDK 21 and Android Studio (or Xcode on a Mac): `npm install`, `npx cap add android`, `npx capacitor-assets generate --android`, `npx cap sync android`, `npx cap open android`.
- Plugin versions are pinned to the exact versions the working app used (in-app payment window depends on @capgo/capacitor-inappbrowser 8.25.1). Do not loosen them.
