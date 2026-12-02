# Star Calculator on Google Play

The Android app is the same Star Calculator page, bundled inside a Capacitor WebView so it works offline. Package name `com.tklatt5.starcalculator`. The GitHub Pages site (`index.html` at the repo root) stays a normal web page and does not take payment.

Pro is one non-consumable product, id **`pro_unlock`**. The price is set in Play Console (somewhere in the $3–5 range is the intent; $3.99 is a reasonable default). Letter templates, the worksheet, SVG, PNG, 2D, and 3D stay free so a reviewer can use the app without buying anything.

## Build locally

You need:

- Node.js 24 or newer (`package.json` engines; Capacitor 9 refuses older Node)
- JDK 21
- Android SDK platform **37.0** and build-tools **37.0.0**

```bash
npm ci
npm test
npm run android:debug     # debug APK, debug keystore
npm run android:release   # signed AAB, only if the upload key is available
```

`npm run cap:sync` rebuilds `native-bridge.js`, copies the web files into `www/`, and runs `cap sync android`. `www/` is generated. Do not commit it.

Point `ANDROID_HOME` at the SDK. The debug APK lands at:

`android/app/build/outputs/apk/debug/app-debug.apk`

The release bundle lands at:

`android/app/build/outputs/bundle/release/app-release.aab`

Icons and the splash are generated from `scripts/generate-store-assets.py` into `assets/`, then `@capacitor/assets` writes the Android densities. Regenerate with `npm run assets` after the `android/` project exists.

## Upload keystore

Generate it once, on your machine:

```bash
ANDROID_KEYSTORE_PASSWORD='choose-a-long-store-password' \
ANDROID_KEY_PASSWORD='choose-a-long-key-password' \
ANDROID_KEY_ALIAS=upload \
npm run keystore
```

That writes three gitignored files under `secrets/`:

- `upload-keystore.jks` — the upload key (PKCS12; the extension is just a name)
- `keystore.properties` — read by `android/app/build.gradle` for a local release build
- `upload-keystore.base64.txt` — the value of the GitHub secret

Back the `.jks` up offline. Do not commit it, the properties file, or the base64. The repo `.gitignore` already excludes them.

With Play App Signing, Google holds the app signing key. This file is only the upload key. You still need it for every update until you reset the upload key in Play Console.

## GitHub Actions secrets

Repository → Settings → Secrets and variables → Actions. Names must match exactly:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Contents of `secrets/upload-keystore.base64.txt` (one line, no quotes) |
| `ANDROID_KEYSTORE_PASSWORD` | The store password |
| `ANDROID_KEY_ALIAS` | `upload`, unless you passed a different `ANDROID_KEY_ALIAS` |
| `ANDROID_KEY_PASSWORD` | The key password |

`.github/workflows/android.yml` always builds a debug APK. The signed release AAB job runs only when `ANDROID_KEYSTORE_BASE64` is set. Until then that job warns and skips. Re-run the workflow after the secrets exist. Artifacts are the debug APK and, when signed, the AAB.

Nothing in the workflow or the repo contains the keystore. `android/app/build.gradle` reads the four values from the environment in CI, or from `secrets/keystore.properties` on your machine.

## Create the app and the product

1. Play Console → Create app. App name **Star Calculator**. Default language English (United States) is fine.
2. Package name must be `com.tklatt5.starcalculator`. It cannot be changed later.
3. Turn on Play App Signing.
4. Upload the AAB to the internal testing track first.
5. Monetize → Products → In-app products → Create product.
   - Product id: `pro_unlock` (must match; it is not editable later)
   - Type: one-time product, **not** a subscription and **not** consumable
   - Name: Star Calculator Pro
   - Description: Unlocks A4, Tabloid, and A3 true-scale templates, DXF export, sheet thickness with miter or bend allowance, and lifted valleys for a backlit gap.
   - Price: set it here (suggested $3.99)
   - Activate the product. A draft product will not load in the app.
6. Add license testers (the Google accounts that install from the testing track). Those accounts can buy without a real charge, or you can use a test card, depending on the track.
7. Privacy policy URL: `https://tklatt5.github.io/STAR-CALCULATOR/privacy-policy.html`  
   That file is `privacy-policy.html` at the repo root, so it is published with GitHub Pages after this lands on the branch Pages serves (usually `main`).

Real billing does not work from a debug APK sideloaded outside Play. Install a build that Play signed (internal testing or above), with the product active, and a tester account.

The app acknowledges the purchase (so Play does not refund it after three days), offers Restore purchases, leaves a pending purchase locked until Play reports `PURCHASED`, and keeps the unlock in local storage if Play cannot be reached. A successful query that does not include `pro_unlock` clears that cache, which is what happens after a refund.

## Store listing

Short description (80 characters max):

> Design raised-center 3D stars and print true-scale cut templates.

Full description:

> Star Calculator is a shop tool for multi-point raised-center stars — the kite-and-brace build, where every panel is a flat kite folded on its center crease and a triangular brace holds the angle.
>
> Set the point count, outer radius, inner radius, and apex height. Check the star in 2D or orbit it in 3D. When the shape is right, print a measured worksheet and true-scale cut templates you can lay on the material. Each template page has a print-at-100% warning, a 1-inch ruler check, and corner marks. Long kites rotate onto the page diagonal so a piece can stay 1:1 instead of being tiled.
>
> Letter (8.5 × 11) templates are free, along with the worksheet, SVG, and PNG. Star Calculator Pro is a one-time unlock for A4, Tabloid (11 × 17), and A3 templates, a DXF for a laser or CNC (cut outlines on a CUT layer, fold creases on a FOLD layer, true units), sheet-metal thickness with miter bevels or bend allowance, and lifted inner points so a backlit star can spill light at the valleys.
>
> Designs stay on the device. The app works offline. There is no account.

Graphics already in the repo:

- `store-assets/play-icon-512.png` — 512×512 Play icon
- `store-assets/feature-graphic-1024x500.png` — 1024×500 feature graphic
- Adaptive icon and splash are in `android/app/src/main/res` after `npm run assets`

Play also requires phone screenshots. Capture them from an installed build (or replace the ones you take yourself). Do not reuse another app’s images.

## Data safety

Match the form to what the app actually does. There is no analytics SDK, no ads, no crash reporter, and no developer server.

Libraries that ship in the app:

- The page itself (Three.js r128 and jsPDF 2.5.1, both bundled, no network)
- Capacitor Android (WebView shell, filesystem, share sheet, splash, status bar)
- Google Play Billing 9.1.0, through `@capgo/native-purchases` 9, only to purchase and restore `pro_unlock`

Suggested answers:

| Question | Answer |
| --- | --- |
| Does the app collect or share any of the required user data types? | Yes, only because Play Billing is included |
| Data type | Financial info → Purchase history |
| Collected | Yes |
| Shared | Yes, with Google, to process the purchase. Not shared with the developer or any other third party |
| Processed ephemerally | No. A purchase token and an entitlement flag are stored on the device |
| Required? | Yes, the user cannot buy Pro without it. The rest of the app works without it |
| Purpose | App functionality |
| Tracking | No |
| Data sold | No |
| Encryption in transit | Yes. Billing uses Google’s connection. The app has no server of its own |
| Users can request deletion | Uninstalling deletes local designs and the entitlement cache. Purchase records live in the user’s Google Play account |
| Other data types (location, email, name, photos, files, app activity, device IDs) | Not collected by this app |

Designs are not “files” you collect: they stay in on-device storage and are not transmitted. Do not declare User files or App activity.

## Content rating

In the IARC questionnaire, treat it as a utility:

- No violence, fear, sexual content, language, controlled substances, or gambling
- No user-generated content that other people see, no chat, no social features
- No location sharing
- Users can buy a digital item (the Pro unlock). It is a one-time purchase, not loot boxes and not a subscription
- The app is not a browser and does not host unrestricted web content. The WebView only loads the bundled page

Expect Everyone / PEGI 3. Answer the purchase question honestly so the store shows “In-app purchases”.

## What a reviewer can do without paying

Open the app, change the star, orbit the 3D view (or stay in 2D if WebGL is unavailable), print the worksheet, export SVG and PNG, save a design, and print Letter 1:1 templates. A4, Tabloid, A3, and DXF show the Pro dialog instead of failing silently. Restore purchases is on that dialog.
