# Penguin Paths Android store adapter

A separate Android Studio test project for the Google Play Billing / Google Mobile Ads integration. The main Penguin Paths playtest APK is the offline browser-preview build with selectable simulated outcomes. This project opens the store UI, uses a separate Android package and saves its own game progress. Its bundled page excludes the mock checkout.

## Build and run

Use JDK 17+, Android SDK platform 35 and Build Tools 35.0.0. Open this directory in Android Studio or run `./gradlew :app:assembleDebug`. The debug APK appears under `app/build/outputs/apk/debug/`. The Gradle wrapper verifies the distribution checksum.

The default build plays offline with no configured product, ad requests or checkout. The Pause menu omits unavailable commerce controls. Debug uses unlocked stages on WebViews that support document-start scripts. Store builds use sequential progression otherwise.

## Optional Google test sessions

For Google's published interstitial example, build with `./gradlew :app:assembleDebug -PofficialTestAds=true`. The app contains only Google's public Android sample app ID and interstitial unit. The native UMP flow checks consent before requesting ads. A blank/failed consent or ad response skips the ad when permission is unavailable. A debug ads-only session leaves the purchase control unavailable. An eligible ad goes between cleared stages after the tutorial and the cadence threshold; the win is saved first.

No Play Console registration or test account is supplied. A future Play Billing test requires a package registered to the developer, a non-consumable one-time product, and a Google Play license tester with a **test** payment instrument. Play distinguishes test transactions by account and the Play checkout payment method. Do not use a real payment method to test. In that setup only, supply the registered test product and Play public licensing key in private local Gradle properties named `playTestProduct` and `playTestPublicKey`. If the test package name changes, update the Gradle application ID to match that registration. Use a compatible Play-installed/test-track build. Current release configuration ignores both properties and disables test ads.

The local origin-scoped bridge accepts main-frame messages for status, buy, restore, ad and privacy. Ownership is queried from Play for the selected product and package, purchase signatures are verified, and purchased transactions are acknowledged without consumption. Pending or unverified ownership suppresses ads. Product price comes from Play's product details. The project ships no fictitious receipt, private key, production ad unit or publisher credentials. Register products and test the actual store flow before selecting any commercial distribution arrangement.

[Google Play Billing testing](https://developer.android.com/google/play/billing/test) · [One-time purchases](https://developer.android.com/google/play/billing/integrate) · [Google Mobile Ads test ads](https://developers.google.com/admob/android/test-ads) · [Privacy and consent](https://developers.google.com/admob/android/privacy)
