# Release Android e commit intermedi — guida operativa

## Le tre operazioni sono diverse

| Operazione | Sito/PWA | Changelog | APK |
|---|---|---|---|
| Commit locale | Nessuna pubblicazione | Visibile alla prossima build locale | Nessuna distribuzione |
| Push di commit su main | Pubblica il sito aggiornato | Mostra i commit intermedi come sviluppo dopo il primo tag stabile | Non compila né distribuisce un APK |
| Push di un tag v5.0.1 | Non pubblica da solo il sito | Il tag identifica la versione stabile alla prossima build | Non distribuisce da solo un APK |
| Pubblicazione Release stabile GitHub sul tag | Ricostruisce il sito da main con i tag aggiornati | Identifica la stabile e gli eventuali commit successivi di sviluppo | Compila, firma e allega l'APK; l'app lo rileva dopo il completamento |
| Pubblicazione prerelease | Nessun nuovo deploy Pages da questo evento | I tag -rc/-beta non sono stabili | Workflow APK escluso |

Il numero del changelog non ordina l'installazione: Android confronta versionCode. Un APK installato include una copia del codice e del changelog al momento della compilazione; non acquisisce le modifiche successive della PWA. Un semplice commit intermedio non fa comparire richieste di aggiornamento nell'app nativa.

## Configurazione iniziale, una sola volta

1. Pubblica in seguito questi file nella release 5.0, inclusi android/, scripts/, i workflow e i lockfile. Non sono stati committati o pubblicati automaticamente durante la preparazione locale.
2. Usa una chiave Release dedicata e custodiscine una copia privata con password e alias. Tutti gli APK destinati agli amici devono essere firmati dalla stessa chiave. Non usare una chiave generata ogni volta dal runner.
3. Per creare una nuova chiave, da PowerShell con JDK disponibile, puoi eseguire il comando seguente. Scegli le password quando richieste e conserva il file fuori dal repository:

```powershell
keytool -genkeypair -v -keystore F:\Seul2027-Dev\seul2027-release.jks -storetype JKS -alias seul2027 -keyalg RSA -keysize 3072 -validity 10000
```

4. In Firebase registra SHA-1 e SHA-256 del certificato Release per l'app Android it.seul2027.app, poi riscarica android/app/google-services.json. Puoi leggere le impronte con:

```powershell
keytool -list -v -keystore F:\Seul2027-Dev\seul2027-release.jks -alias seul2027
```

5. In GitHub → repository → Settings → Secrets and variables → Actions aggiungi questi **secrets**:

| Secret | Contenuto |
|---|---|
| ANDROID_KEYSTORE_BASE64 | Contenuto Base64 del file della chiave Release |
| ANDROID_KEYSTORE_PASSWORD | Password del keystore |
| ANDROID_KEY_ALIAS | Alias, per esempio seul2027 |
| ANDROID_KEY_PASSWORD | Password della chiave |
| FIREBASE_ANDROID_BASE64 | Contenuto Base64 del google-services.json aggiornato |

Per copiare il contenuto Base64 negli appunti, senza stamparlo nel terminale:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes('F:\Seul2027-Dev\seul2027-release.jks')) | Set-Clipboard
```

Ripeti per il JSON usando il suo percorso assoluto. Incolla ciascun valore nel rispettivo secret; non incollare chiavi o password nei commit.

6. Mantieni la repository variable VITE_MAP_SEARCH_URL con l'URL del Worker. Il repository e gli allegati Release devono essere pubblicamente leggibili per il controllo aggiornamenti senza credenziali nell'app. Il repository atteso dall'app è project-seul-2027/project-seul-2027.
7. GitHub Pages deve usare GitHub Actions. Il workflow APK usa un runner Linux, JDK 21 e Android SDK 36. Puoi controllare l'esito in Actions → APK Android della release. Disponibilità/minuti/costi dei runner dipendono dal piano GitHub del repository.

## Commit tra due release

Modifica e verifica i file. Prima di aggiungerli controlla il contenuto, soprattutto alla prima pubblicazione della V5:

```powershell
git status
git diff
git add .
git diff --cached
git commit -m "fix(map): improve bus route selection"
git push origin main
```

Il sito si aggiorna, l'APK installato rimane com'è. Non creare un tag e non pubblicare una GitHub Release per questi commit. Non serve scrivere Release: nel messaggio. Puoi ripetere questi passaggi quante volte vuoi.

Il workflow Pages esistente può inviare la notifica web di aggiornamento dopo il push: questo è separato dagli aggiornamenti APK. Per saltare quella notifica scrivi [no-push] nel messaggio, per esempio `fix(map): improve bus route selection [no-push]`. Il sito viene comunque pubblicato.

## Collauda la build Android su GitHub Actions

Apri **Actions → Pubblica prossima release Android → Run workflow**, scegli `main` e lascia deselezionata la casella **publish**. Il workflow compila e verifica la firma, poi salva APK e checksum nell’artefatto **seul2027-android-collaudo** della pagina del run. Questa modalità non pubblica tag, release o aggiornamenti per gli utenti. Gli artefatti rimangono disponibili per sette giorni ai membri con accesso al repository. Un APK di collaudo può avere un codice di versione più alto della build locale.

## Pubblica la prossima release Android

1. Porta su GitHub i commit che vuoi distribuire sul ramo `main`.
2. Apri **Actions → Pubblica prossima release Android → Run workflow** scegli `main` e seleziona la casella **publish**.
3. Apri il riepilogo del workflow per trovare il link alla release.

La prima versione automatica è `v5.0.0`. In seguito il workflow incrementa la patch del tag stabile più alto. Per esempio, da `v5.0.9` passa a `v5.0.10`. I tag di prerelease vengono ignorati. Un commit con un tag stabile Android viene rifiutato per evitare di distribuire due volte la stessa revisione.

Il workflow usa il commit di `main` prelevato all’inizio della compilazione. Crea la release come bozza dopo aver verificato la firma e la pubblica solo dopo aver caricato l’APK e il suo checksum. Dopo la pubblicazione avvia il deploy del sito per aggiornare il changelog. Se il caricamento fallisce e rimane una bozza incompleta, verifica che sia del tentativo fallito ed eliminala prima di riprovare.

Per scegliere manualmente un nuovo numero principale o secondario, puoi ancora pubblicare una release stabile con un tag esplicito, per esempio `v5.1.0`. Il percorso manuale avvia la compilazione quando pubblichi la release da GitHub. Gli APK compaiono dopo la compilazione.

## Numerazione del changelog

| Commit | Etichetta |
|---|---|
| Tag v5.0.0 | 5.0.0 — Release stabile |
| Primo commit successivo | 5.0.1-dev.1 — In sviluppo |
| Secondo commit successivo | 5.0.1-dev.2 — In sviluppo |
| Tag v5.0.1 sul commit finale | 5.0.1 — Release stabile |
| Primo commit successivo | 5.0.2-dev.1 — In sviluppo |
| Tag v5.0.2 | 5.0.2 — Release stabile |

Il suffisso dev propone la prossima patch; se scegli poi v5.1.0 il tag è quello autorevole. Il tag trasforma la versione del commit puntato nella stabile; i commit precedenti rimangono nel changelog. Per la storia antecedente al primo tag stabile vengono mantenuti i vecchi numeri, identificati come storici. Non serve rinumerare i vecchi commit.

I tag stabili devono crescere in ordine lungo main; in caso contrario la generazione fallisce con un errore esplicito. Usa un solo tag stabile per commit. I tag fuori dalla storia first-parent di main non creano voci aggiuntive.

## Prerelease facoltative

Usa tag come v5.0.2-rc.1 e marca la Release GitHub come prerelease. Non usare v5.0.2 come tag di una prerelease, perché per il changelog un tag numerico completo è una stabile. Il workflow attuale non distribuisce APK beta: per prove personali compila localmente. Anche un tag rc su un commit intermedio non cambia il suo numero dev.

## Cosa succede dopo Publish release

1. Il workflow APK controlla il formato del tag e che il commit sia nella storia di main.
2. Esegue controlli, build web e sincronizzazione Android, poi compila e firma un APK Release.
3. versionName è il tag; versionCode cresce automaticamente con le esecuzioni del workflow, indipendentemente dal numero dei commit. Non azzerare la numerazione del workflow e non distribuire manualmente versionCode superiori senza adeguare la formula.
4. Allega seul2027-N.apk e il checksum SHA-256 alla Release.
5. L'app rileva l'APK più recente e mostra il popup al controllo successivo: all'apertura, al ritorno in primo piano o al ritorno della rete, con intervallo minimo di 15 minuti per sessione.
6. Gli amici scaricano l'APK e confermano l'installazione Android. Non occorre disinstallare tra release firmate con la stessa chiave.

Pages viene ricostruito anche alla pubblicazione della release per leggere i tag nuovi; questo evento non invia una seconda notifica web. La pagina changelog mostra la build del sito o dell'APK attualmente in esecuzione.

## Prima installazione e aggiornamenti

L'APK debug attualmente sul Samsung non può essere aggiornato da una chiave Release diversa. Il primo passaggio richiede reinstallazione: verifica prima la sincronizzazione dei dati e salva eventuali bozze locali. Le installazioni successive della stessa linea Release conservano i dati. Il vecchio APK senza il nuovo controllo aggiornamenti deve ricevere manualmente la prima build aggiornata.

La prima volta gli amici scaricano l'allegato APK dalla Release GitHub, autorizzano il browser a installare app sconosciute se Android lo richiede e accedono con lo stesso account Google. Le versioni successive vengono proposte dal popup; non si installano in silenzio.

## Se qualcosa fallisce

- Workflow APK fallito: controlla Actions, secrets, password/alias, JSON Firebase e firma. Un commit non sostituisce un APK non compilato.
- Release senza allegato: nessun popup fino al completamento della build. Attendi, poi riapri l'app dopo l'intervallo di controllo.
- Login Google non funzionante: verifica le SHA della chiave Release e il JSON aggiornato.
- Installazione rifiutata: verifica stessa firma, package it.seul2027.app e versionCode maggiore. Non suggerire la disinstallazione come normale procedura di aggiornamento.
- Versione del changelog inattesa in locale: `git fetch origin --tags`, poi `npm run dev`. Il generatore legge i tag presenti localmente.
- Vecchio APK continua a mostrare il changelog precedente: è normale fino all'installazione dell'APK nuovo.

Verifiche locali: `npm run test:changelog`, `npm run test:native`, `npm run lint`, `npm run build`. Nessun comando di commit/push/tag/pubblicazione è stato eseguito automaticamente per questa implementazione.
