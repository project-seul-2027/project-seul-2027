# Aggiornamenti Android da GitHub

L'app controlla l'ultima release stabile pubblica del repository project-seul-2027/project-seul-2027 all'avvio, al ritorno in primo piano e al ritorno della rete, al massimo una volta ogni 15 minuti per sessione. Nessuna richiesta viene avviata dalla PWA. Offline, errori GitHub e rate limit non bloccano l'app. «Più tardi» nasconde quella versione fino al prossimo avvio del processo web.

La release deve contenere un allegato completato `seul2027-N.apk`, dove N è il versionCode reale del pacchetto Android. Il confronto usa App.getInfo().build: un aggiornamento del solo sito o del changelog non provoca falsi avvisi. Sono escluse release draft/prerelease e URL esterni al repository. Il download si apre nel browser di sistema tramite il comportamento standard Capacitor per i link esterni.

Android richiede conferma per installare l'APK; al primo download può chiedere di autorizzare il browser a installare app sconosciute. L'installazione completamente silenziosa non è implementata. Non disinstallare per aggiornare: con package e firma corretti i dati locali vengono conservati.

## Preparazione GitHub, da fare in seguito

Il workflow `.github/workflows/android-release.yml` è solo un file locale finché non viene committato e pubblicato. Non è stato eseguito. Si attiva quando viene pubblicata una release stabile, non a ogni push del sito. Compila un APK Release, verifica la firma e lo allega alla release con un checksum SHA-256. Prima del completamento dell'allegato l'app non offre l'aggiornamento. Il repository e gli allegati devono essere pubblicamente leggibili; non inserire token GitHub nell'app.

Configura questi repository secrets:

- ANDROID_KEYSTORE_BASE64: file della chiave di firma codificato Base64.
- ANDROID_KEYSTORE_PASSWORD: password del keystore.
- ANDROID_KEY_ALIAS: alias della chiave.
- ANDROID_KEY_PASSWORD: password della chiave.
- FIREBASE_ANDROID_BASE64: contenuto Base64 di android/app/google-services.json.

Mantieni anche la variabile VITE_MAP_SEARCH_URL usata dal sito. Conserva una copia privata della chiave: tutte le build distribuite devono usare la stessa firma. Il workflow calcola versionCode crescente a partire dal numero di esecuzione (1000 + run_number × 100 + run_attempt); non azzerare la numerazione né distribuire manualmente versionCode superiori senza adeguare la formula. versionName corrisponde al tag della release.

## APK di debug attualmente installato

Il Samsung di prova ha un APK firmato con la chiave debug locale. Una futura chiave Release diversa non può aggiornarlo direttamente: per passare alla prima build Release sarà necessaria una reinstallazione con possibile perdita di dati locali non sincronizzati. Le successive release si aggiorneranno senza disinstallare se firmate sempre con la stessa chiave Release. Registrare in Firebase le SHA-1/SHA-256 della nuova chiave e riscaricare il JSON prima di compilare, per preservare Google login.

## Verifica prima di invitare gli amici

1. Compilare e installare una prima build contenente il controllo aggiornamenti: il vecchio APK non può acquisire questo codice dal sito.
2. Pubblicare in seguito una release con APK firmato dalla stessa chiave e versionCode maggiore.
3. Riaprire l'app, scaricare dal popup e confermare l'installazione Android. Verificare che login e dati siano conservati e il popup scompaia dopo l'aggiornamento.

Questa preparazione non ha creato chiavi, configurato secrets o pubblicato release. La prima build Release e il test di download/installazione reale restano necessari.

Fonti: https://developer.android.com/google/play/app-updates e https://docs.github.com/en/rest/releases/releases.
