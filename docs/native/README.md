# Seul 2027 — web/PWA e Android

Un unico progetto React: il sito resta una PWA anche su iPhone; la cartella android/ contiene l'app nativa Capacitor. Le modifiche ai dati Firebase restano condivise. Il codice aggiornato richiede un nuovo APK.

## Comandi

Widget Android e accesso Home su iPhone: [home-widgets.md](home-widgets.md).

Per commit intermedi, tag stabili, firma e distribuzione APK: [guida completa alle release](release-guide.md).

- npm run dev: sito in locale.
- npm run native:sync: build web corrente e sincronizzazione Android.
- npm run native:android: sincronizzazione e apertura in Android Studio.
- npm run native:assets: icone e splash Android dal marchio in resources/logo.png.
- npm run native:doctor: controllo configurazione Firebase Android e SDK.
- npm run android:apk: APK di debug usando SDK, JDK e cache su F:.
- npm run android:signing: certificati e impronte Android.
- npm run android:devices: dispositivi collegati.

## Ambiente Windows

Toolchain e cache in F:/Seul2027-Dev: Temurin JDK 21, SDK 36, build-tools 35/36, platform-tools, Gradle e temporanei. Lo script scripts/native-env.ps1 imposta l'ambiente per il processo e il file locale android/local.properties. Per compilare da terminale non occorre Android Studio.

Firebase usa il progetto seul2027-5edd9 e il package it.seul2027.app. Il file android/app/google-services.json è escluso da Git. Deve contenere i client Google OAuth e le impronte del certificato usato. Il certificato debug locale è in F:/Seul2027-Dev/android-user/debug.keystore; per distribuire una release occorre una chiave dedicata.

L'APK di debug è android/app/build/outputs/apk/debug/app-debug.apk. Il test su Samsung SM-S901B con Android 16 ha verificato installazione, avvio su Oggi, countdown e deep link Itinerario; vedi emulator-qa.md. Restano da verificare login Google, consegna push ad app chiusa e widget sul dispositivo.

## Funzioni native

Login Google nativo collegato alla sessione Firebase JS, token FCM, diagnostica notifiche e apertura da link/widget. L'app Android non registra il service worker PWA. Gli origin delle API devono autorizzare https://localhost, mantenendo autenticazione Firebase e restrizioni sui partecipanti.

Il widget Il viaggio usa i 20 titoli dell'itinerario versionato, senza dati personali: countdown al 1 marzo 2027 alle 10:00 italiane, giorno del viaggio secondo il calendario coreano fino al 20 marzo, poi Ricordi. L'aggiornamento periodico è gestito da Android e può essere ritardato. I contenuti live Firestore non vengono copiati nel widget.

## Verifiche

Aggiornamenti APK: [android-updates.md](android-updates.md) descrive il popup in app, la firma e il workflow GitHub predisposto per le future release. Nessun aggiornamento Android viene pubblicato da un semplice aggiornamento del sito.

npm run lint, npm run test:native e npm run native:sync. Sul telefono controllare Google login, consenso notifiche, push con schermo bloccato, widget, GPS, fotocamera e ritorno dal background. La navigazione GPS persistente in background non è implementata.

Gli asset web sono inclusi nell'APK; servizi esterni, nuovo login e contenuti remoti richiedono rete. Non è impostato hot update remoto. Le notifiche e l'installazione PWA sugli iPhone rimangono supportate dal sito.

Il progetto iOS nativo è stato rimosso su richiesta: non ci sono target Xcode, WidgetKit, comandi IPA o distribuzione TestFlight.
