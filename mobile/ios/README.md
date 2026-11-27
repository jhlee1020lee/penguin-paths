# Penguin Paths for iPhone

Open **PenguinPaths.xcodeproj** on a Mac with Xcode 16 or newer and an installed iPhone simulator. Select the **Penguin Paths Local** scheme, choose an iPhone and press Run. The game, its sprites and its stages are bundled in `PenguinPaths/index.html`. The default project uses Apple frameworks and has no external package dependencies.

The Local scheme unlocks every stage for testing. It runs the iOS store interface against an Xcode-local non-consumable named **Remove ads**. The test catalog supplies the displayed price. An Apple developer account, a real product registration and payment details are unnecessary for this simulator workflow.

## Purchase, restore and approval

1. Open the in-game pause menu and choose **Ad preferences**. Allow a moment for the local product to load.
2. Choose **Remove ads**, finish Xcode’s test purchase, then reopen the app. A verified entitlement keeps the purchase after relaunch.
3. To exercise Restore, leave the local StoreKit transaction intact and use the in-game restoration control from a fresh unowned local state, or run the included restore test. **Debug > StoreKit > Manage Transactions** in Xcode lets you inspect, delete or refund a test transaction.
4. To exercise delayed approval, enable **Ask to Buy** in Xcode’s StoreKit Test settings. Request the purchase in the app and approve it in Manage Transactions. The app pauses ad delivery while pending and listens for the verified update.
5. Choose **Product > Test** to run the purchase, relaunch, restoration and Ask to Buy cases using StoreKitTest. A hosted WebKit test also checks the native status reply and local persistence after a page reload. The tests reset local transactions, so run them before building a manual test history.

The shared Debug launch scheme points to `Configuration/LocalProducts.storekit`. The test bundle also contains the configuration file. An ordinary device launch outside Xcode uses the device’s StoreKit environment. The **Penguin Paths Release** scheme uses normal stage progression. Its product and ad configuration are empty by default. The web purchase simulator is removed from the packaged store game.

## Optional Google test interstitial

For an SDK-backed demonstration, open **PenguinPathsTestAds.xcodeproj**, select **Penguin Paths Test Ads**, and run on an iPhone simulator. Xcode downloads Google Mobile Ads 12.14.0 and User Messaging Platform 3.1.0 from their official Swift packages. The Debug configuration uses Google’s public iOS test app and interstitial identifiers. Network access is needed to fetch the packages and serve a test ad. The puzzle remains playable offline.

The web game decides whether a completed stage qualifies. The native adapter waits for a verified free state, an available removal product and UMP permission to request ads. A missing ad, lost connection, pending purchase or owned entitlement leaves gameplay available. The native result is delivered when the presented ad closes. If UMP reports that privacy choices are required, they are available through Ad preferences. The normal tutorial and rate limits still apply in the stage-unlocked test scheme.

## Signing and registration

`org.example.penguinpaths.local` is an example bundle identifier. For a personal iPhone, select a development team in Xcode and enter a unique bundle identifier. Install on that iPhone through Xcode. Updates preserve game data when signing and the bundle identifier remain compatible. Deleting the app clears its local game progress.

For a future store submission, register the bundle identifier and a non-consumable with Apple and set `PUHING_REMOVE_ADS_PRODUCT` in `Configuration/Release.xcconfig`. Use a sandbox account or TestFlight to validate the registered item on-device. The local `test.penguinpaths.removeads` ID and catalog price are simulator examples.

If ads are chosen for a later release, use the SDK-linked project, substitute the registered app and interstitial IDs in `Configuration/GoogleTest-Release.xcconfig` and enable `PUHING_ADS_ENABLED` there. Configure the publisher’s UMP messages and privacy settings, and review SDK privacy disclosures and Google’s current SKAdNetwork list for the intended audience and region. The supplied Release build keeps ads disabled. No credentials, developer team, real ad units or store records are included.

## Verification on a Mac

From this folder, list available simulators with `xcrun simctl list devices available`. Select one of their identifiers and run:

```sh
xcodebuild -project PenguinPaths.xcodeproj -scheme "Penguin Paths Local" \
  -destination "platform=iOS Simulator,id=<SIMULATOR-UDID>" test
```

Repeat on a physical iPhone to check swipe distance, home-indicator and notch clearance, rotation, VoiceOver, sound and relaunch. The universal app icon is derived from the game’s penguin artwork. The game uses a stable `penguinpaths://localhost/index.html` origin and persistent WebKit storage, and reloads the local game if iOS restarts the web process.

`python3 Tools/verify.py` checks local resource identity, configuration and bundle structure without running Xcode. Both Xcode projects are already generated. If project membership changes, regenerate them with `python3 Tools/make_project.py` and `python3 Tools/make_project.py --google-test-ads`. The latter resets its Google-specific generated configurations to the public test defaults.

[Apple StoreKit testing](https://developer.apple.com/documentation/xcode/testing-in-app-purchases-with-storekit-transaction-manager-in-code) · [Google test ads for iOS](https://developers.google.com/admob/ios/test-ads) · [Google UMP for iOS](https://developers.google.com/admob/ios/privacy) · [Google iOS setup and SKAdNetwork list](https://developers.google.com/admob/ios/quick-start)
