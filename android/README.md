# FitAI für Android

Zeigt https://fit-ai-orcin.vercel.app im Vollbild (Trusted Web Activity). Neue
Fassungen der Web-App brauchen keine neue APK, nur Änderungen in diesem Ordner.

    export ANDROID_HOME=… FITAI_KEYSTORE=/pfad/fitai.jks FITAI_KEYSTORE_PASSWORD=…
    gradle :app:assembleRelease

Das Widget (`FitWidget`) öffnet Bereiche der App und Claude-Projekte. Deren Links
trägt man auf dem Handy ein; sie stehen nicht im Code.

Vor jeder neuen APK `versionCode` in `app/build.gradle` erhöhen. Der Schlüssel
gehört nicht ins Repo. Mit einem anderen Schlüssel lässt sich die App nicht
aktualisieren, und `public/.well-known/assetlinks.json` passt nicht mehr.
