# Aggiornamenti Android da GitHub

Il controllo avviene quando si apre l’app, al ritorno in primo piano e al ripristino della rete, con almeno 15 minuti tra tentativi nella stessa sessione. Il download avviene mentre il processo è attivo. Se Android lo interrompe, il tentativo successivo riprende il file parziale quando il server accetta richieste Range.

## Pubblicazione

1. Conservare la stessa chiave di firma per tutte le versioni distribuite. Conservare anche il contatore crescente del workflow.
2. Pubblicare una release stabile vMAJOR.MINOR.PATCH. Attendere che il workflow alleghi l’APK seul2027-CODICE.apk.
3. Controllare che GitHub esponga il digest sha256 e la dimensione dell’asset. L’APK deve essere pubblico e al massimo 150 MiB.
4. Usare sul telefono una build precedente firmata con la stessa chiave. Una build di debug tipicamente non può essere aggiornata con la firma di produzione.

## Collaudo su due build firmate

- Su Wi-Fi senza limiti verificare che la navigazione continui durante il download. L’avviso deve apparire quando il file è verificato.
- Su rete a consumo verificare che il download richieda un tocco. Chiudendo l’avviso lo si rimanda di 24 ore per quel codice.
- Alla prima installazione autorizzare la sorgente Seul 2027 nelle impostazioni Android, tornare nell’app e riprovare. Annullare la conferma di sistema e verificare che la vecchia versione funzioni ancora.
- Confermare l’aggiornamento. Verificare codice installato, sessione, preferenze e widget. Il banner deve scomparire.
- Provare un APK con firma diversa o digest errato. Il sistema deve fermarsi prima di aprire l’installer.
