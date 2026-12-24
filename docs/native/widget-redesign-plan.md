# Widget: redesign e meteo autonomo

Direzione approvata dall'intento: blu notte, Outfit per numeri e titoli, Plus Jakarta Sans per le informazioni; poche superfici, gerarchia leggibile, niente decorazioni invasive. Meteo autonomo scelto dall'utente.

1. Includere font open source con licenze nel pacchetto Android. Rifinire countdown e orologi; aggiungere Chronometer nativo per i secondi. Il timer nativo mostra ore totali/minuti/secondi: non fingere un conteggio modulo 24 che può diventare errato tra gli aggiornamenti di sistema.
2. Aggiungere meteo di Seul aggiornato da JobScheduler, circa ogni 30 minuti con rete disponibile e cache persistente. Nessun servizio continuo o polling al secondo. Mostrare età del dato e stato mancante/offline. Le tempistiche effettive dipendono da Android.
3. Illustrazione atmosferica Android con due fotogrammi e dissolvenza lenta supportata da ViewFlipper; testi fermi. Non è il canvas della pagina Meteo. Evitare falsi dati se il provider fallisce.
4. Scriptable: countdown con WidgetDate gestito da iOS; widget meteo autonomo con cache e orario dell'ultimo dato. Nessuna promessa di animazione continua o font non installati; fallback nativo esplicito dove necessario.
5. Compilazione, test di dati/cache/date e prova launcher sul Samsung se collegato. Nessun commit, push o deploy.
