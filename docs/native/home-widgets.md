# Widget sulla Home

## Android
Tieni premuta la Home, scegli Widget e cerca Seul 2027. Sono disponibili Il viaggio, Che ore sono, Accessi rapidi e Meteo. Ridimensiona con le maniglie del launcher. Countdown e orologi richiedono Sveglie e promemoria per gli aggiornamenti puntuali al minuto: Profilo > Widget > Attiva timer preciso. Gli aggiornamenti non svegliano il telefono in sospensione e Android puo ritardarli.

## iPhone con Scriptable
Apri Profilo > Widget, installa Scriptable, copia il widget e incollalo in un nuovo script. Salvalo, aggiungi un widget Scriptable alla Home e seleziona lo script in Modifica widget. Per aggiornare un widget gia salvato, ricopia lo script. iOS decide il momento effettivo del refresh: il refresh al minuto richiesto non e garantito. Il formato medio riprende la composizione della reference; gli altri formati mantengono le proporzioni della grafica.

## Grafica condivisa
Le card viaggio, orologi e accessi rapidi condividono le immagini in android/app/src/main/assets/widget-design e scripts/widget-design.generated.json. Gli script Scriptable incorporano immagini e glifi Outfit, senza installare font o scaricare codice remoto. Android usa il font Outfit incluso nell'APK. I valori mostrati sono calcolati alla renderizzazione: non sono numeri fissi dentro uno screenshot.

node scripts/generate-widget-data.mjs rigenera i quattro script in public/widgets dai dati dell'itinerario. node scripts/generate-widget-design.mjs rigenera le risorse grafiche durante lo sviluppo e richiede sharp. Il generatore grafico non viene eseguito automaticamente durante la build.

L'illustrazione vettoriale e una ricostruzione della reference, non un ritaglio. Countdown e accessi rapidi sono stati osservati sul Samsung; la resa su iPhone reale deve ancora essere verificata.

## Meteo
Il meteo Android usa JobScheduler ogni 30 minuti, rete disponibile e cache locale; tentativi ravvicinati sono limitati. Scriptable usa una cache di 30 minuti e mantiene l'ultimo dato in caso di rete assente. I dati precedenti sono indicati. La grafica non legge dati privati del gruppo. Gli script includono soltanto i titoli pubblici dell'itinerario e aprono la PWA tramite i collegamenti dedicati.

## Ridimensionamento Android
Tutti e quattro i provider consentono un minimo di 40 dp in altezza e propongono una riga. Il numero effettivo di celle dipende dalla griglia del launcher. Countdown, orologi e accessi rapidi hanno composizioni dedicate quando l'altezza scende sotto 115 dp; le forme alte usano una disposizione verticale. Anche il meteo ha una riga compatta. I widget gia aggiunti possono conservare i vecchi limiti nella cache del launcher: rimuoverli dalla Home e aggiungerli di nuovo aggiorna questi metadati senza cancellare i dati dell'app.
Su iPhone Scriptable usa le dimensioni previste da iOS, senza ridimensionamento libero fino a una riga.
