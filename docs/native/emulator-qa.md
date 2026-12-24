# Android Emulator QA — 1 dicembre 2026

Skill: android-emulator-qa. Target: APK it.seul2027.app, SDK 36 Google APIs x86_64. Strumenti, immagine e AVD sotto F:/Seul2027-Dev; nessuna immagine su C:.

Piano: avvio senza crash, schermata di login, ritorno da background, widget sulla Home e apertura della pagina associata. Login reale e notifiche FCM richiedono una sessione/account di test; nessuna credenziale è stata fornita.

Preflight host: AMD Ryzen 7 5700X3D, VirtualizationFirmwareEnabled=false, HypervisorPresent=false. `emulator -accel-check`: codice 6, driver hypervisor Android assente. Prova di avvio software con -accel off prevista, senza modifiche a BIOS/Windows.

Avvio ripetibile: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/android-emulator.ps1 -Software`. Log in F:/Seul2027-Dev/qa. La modalità software è una prova di compatibilità; non è valida per misurare fluidità o prestazioni del prodotto.


## Matrice di prova

| Caso | Prerequisito | Stato |
|---|---|---|
| Installazione APK e risoluzione MainActivity | Android avviato | Bloccato: Android non completa il boot |
| Avvio senza crash, schermata accesso | Android avviato | Non eseguito |
| Login Google | Account di test fornito/autorizzato | Non eseguito |
| Ritorno da background | App avviata | Non eseguito |
| Aggiunta widget e apertura associata | Launcher avviato | Non eseguito |
| Notifiche end-to-end | Account autenticato, permesso concesso | Non eseguito |

Non trasferire sessioni o credenziali dal browser del PC all’emulatore. Gli screenshot e i log di esecuzione restano fuori da Git in F:/Seul2027-Dev/qa.


## Esito del tentativo

Emulatore 37.3.10 e immagine Android 36 Google APIs revision 7 installati su F:. Dispositivo Seul2027_API36 creato su F:. L’avvio software standard termina con: `Software CPU emulation (-accel off) is not supported. A hardware CPU accelerator is required`. Tentata anche la modalità sperimentale `ANDROID_I_WANT_MY_TCG=yes`: dispositivo visibile come emulator-5554 ma resta offline, senza completare il boot nei controlli limitati. Processi fermati per liberare CPU/RAM; log conservati in F:/Seul2027-Dev/qa.

L’APK non è stato installato né eseguito: nessun test UI dell’app viene dichiarato superato. Per riprendere occorre abilitare SVM nel BIOS e configurare un acceleratore Android supportato. Non sono state modificate funzionalità Windows, driver o impostazioni BIOS. Login e test notifiche restano inoltre subordinati a un account di test autorizzato.


## Test su telefono fisico — 1 dicembre 2026

Dispositivo collegato via USB: Samsung SM-S901B, Android 16 (API 36). L’APK debug è stato installato con successo e l’app è rimasta in primo piano senza crash. Dopo un arresto forzato e una riapertura a freddo, è tornata correttamente alla pagina **Oggi**; il countdown continuava ad aggiornarsi.

Il test del deep link `seul2027://open?p=itinerary` inizialmente non veniva risolto da Android. Nel manifest mancava il filtro VIEW/DEFAULT/BROWSABLE per lo schema `seul2027`. Aggiunto il filtro in `android/app/src/main/AndroidManifest.xml`, ricostruito l’APK (BUILD SUCCESSFUL) e reinstallato: `am start -W` ha aperto `MainActivity` e la schermata acquisita mostra **Itinerario**. In seguito l’app è stata riaperta senza link ed è tornata a **Oggi**.

Non risultano eccezioni fatali o errori applicativi Capacitor nei log raccolti. Il permesso Android POST_NOTIFICATIONS risulta concesso sul dispositivo; non è stata inviata una notifica push né richiesto un nuovo permesso. Non sono stati verificati login Google, consegna FCM da app chiusa, aggiunta del widget alla Home o interazioni che scrivono dati condivisi.

Screenshot di avvio, deep link e schermata finale salvati fuori dal repository in `F:/Seul2027-Dev/qa/`. Il test su emulatore resta bloccato dai prerequisiti di virtualizzazione descritti sopra; i test fisici sono stati eseguiti direttamente sul telefono.
