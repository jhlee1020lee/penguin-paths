Direct playtest Android host

Install Android SDK platform 35 and build-tools 35.0.0, a JDK with javac on PATH, and Python 3. Set ANDROID_HOME, PENGUIN_KEYSTORE, PENGUIN_KEY_ALIAS and PENGUIN_PASSWORD_FILE for your own local test keystore. From this folder run:

  python package.py ../../index.html ./Penguin-Paths-24.apk

Optionally pass a previous APK as a third argument to compare package signing certificates. Android requires the same signing key to update an installed copy. Credentials are local to each signing setup.

The game opens the bundled HTML at a stable local WebView origin. The recovery option serves it on the phone's loopback interface and can open it in a browser. The browser and the app retain their own progress independently.
