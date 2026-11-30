# Orari bus Google: integrazione preparata

Il Worker espone `POST /bus-timetable` ai soli partecipanti autenticati.
La chiave `GOOGLE_ROUTES_API_KEY` è opzionale e deve essere un **secret Cloudflare**, mai una variabile `VITE_*` o un file versionato. Senza chiave l'endpoint risponde 503 e non chiama Google.

Corpo JSON: `{ "a": 37.55, "b": 126.97, "c": 37.57, "d": 126.98, "pref": "", "time": 1800000000000, "arrive": false }`.
Le coordinate sono latitudine/longitudine di partenza (`a`,`b`) e arrivo (`c`,`d`); `time` è Unix millisecondi. `pref` può essere `""`, `"LESS_WALKING"` o `"FEWER_TRANSFERS"`. La finestra Google è da 7 giorni nel passato a 100 nel futuro. La risposta contiene solo opzioni bus con linee, fermate, orari e cammino: **nessuna geometria da disegnare sulla mappa**. Non è un feed di arrivi in tempo reale.

Il pannello mappa continua a usare Kakao per i percorsi immediati. Non collegare `/bus-timetable` a quel pannello: per un account con fatturazione nell'EEA, Google vieta di mostrare descrizioni o passaggi delle Routes API sopra, accanto o visivamente associati a qualsiasi mappa, e considera anche un collegamento tra mappa e contenuto. Un'eventuale interfaccia per questi orari deve essere una vista autonoma **senza mappa né collegamento a essa**, dopo verifica delle condizioni applicabili al progetto.

Prima di attivare il secret: abilitare Routes API e fatturazione nel progetto Google, limitare la chiave alla sola Routes API, impostare in Google Cloud Console una quota giornaliera di Compute Routes (per esempio 20 richieste/giorno per il gruppo), e controllare le quote di ogni SKU usata dal progetto. Il limite del Worker per partecipante non è un limite di spesa globale. Non usare più account di fatturazione per riavviare la prova gratuita.

Riferimenti: [transit route](https://developers.google.com/maps/documentation/routes/transit-route), [EEA Routes](https://developers.google.com/maps/comms/eea/routes), [quote e fatturazione](https://developers.google.com/maps/documentation/routes/usage-and-billing), [prova gratuita](https://developers.google.com/maps/billing-and-pricing/billing-overview).
