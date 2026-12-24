# Seul 2027 · Collaudo mobile V5

## Prima della prova

Usare un APK di debug e la PWA di prova su HTTPS. Non pubblicare tag o release. L’APK di debug usa lo stesso identificativo dell’app installata. Se la firma è diversa, evitare di disinstallare l’app con i dati di viaggio. Provare gli invii solo con un gruppo di test o avvisando i partecipanti.

## Percorso di prova

| Prova | Risultato atteso |
| --- | --- |
| Altro → Hongdae | Luoghi, stazione e giorni. Toccare un giorno, tornare in Altro e aprire la stazione. Controllare che la mappa mostri la scheda corretta. |
| Altro → titolo di una prenotazione | Si apre la riga anche se prima era attivo un filtro diverso. |
| Pulsante + | Le prime due azioni cambiano in base al periodo. Provare anche un telefono da 320 px e la tastiera aperta. |
| Scheda viaggio → scarica, poi modalità aereo | Chiudere e riaprire. Provare documenti già scaricati, ricerca locale e pulsante +. Senza rete devono essere in evidenza Scheda viaggio e Wallet. |
| Riattivare la rete | Verificare su due telefoni che i dati del gruppo si riallineino. Le preferenze di risparmio e i filtri restano locali. |
| Mappa → casa | Verificare GPS negato, indirizzo da mostrare, numero di persone da 1 a 4 e stima taxi. Le ultime corse richiedono conferma. |
| Sto tornando | Con due account e app aperte, il secondo vede il rientro. Non deve iniziare alcuna condivisione GPS. Verificare poi lo stato a casa. |
| Avvisi | Con permessi e preferenze attivi verificare il preavviso del ritrovo e il tocco sul messaggio. Controllare il caso senza GPS. Gli avvisi locali richiedono l’esecuzione dell’app. |
| Risparmio batteria | Attivare da Altro. Il video di Oggi si ferma. Verificare che un percorso a piedi resti attivo passando tra schede. |

## Android

- Tenere premuta l’icona e aprire Mappa, Wallet, Gruppo e SOS.
- Condividere un link come testo da Chrome con Seul 2027 ad app chiusa e aperta. Confermare che si apra la bozza senza pubblicarla.
- Con notifiche autorizzate avviare un percorso a piedi. Verificare la notifica, toccarla, interrompere il percorso e verificare la rimozione. Se il sistema sospende la WebView, l’ultima indicazione scade dopo tre minuti senza aggiornamenti.

## iPhone

- Dal profilo, aprire la sezione dei widget e scaricare lo script per Siri e Condividi. Per la prova locale usare direttamente public/widgets/seul2027-share.js. I collegamenti puntano a GitHub Pages. Per un ambiente di prova HTTPS modificare nella copia di test la costante base.
- In Scriptable salvare lo script e abilitare la condivisione di testo e URL. Da Safari condividere un luogo. Verificare la bozza e annullare.
- In Comandi rapidi creare un comando con l’azione Scriptable e parametro Mappa. Provarlo con Siri. Safari potrebbe richiedere l’accesso separatamente dalla PWA.

## Verifiche finali prima del rilascio

- Aggiornamento firmato sopra la versione precedente, mantenimento dei dati e avvio a freddo.
- Consumi di batteria, traffico meteo, rete instabile, notifiche push con schermo spento su Android e iPhone.
- Nessun invio al gruppo reale durante simulazioni di percorso e data.
