# Pagina Feedback, Sondaggi UI/UX e Idee — Design Spec

**Data:** 2026-12-04  
**Stato:** Bozza in revisione (in attesa di approvazione utente)

## 1. Intento e Motivazione (Why)

Il Partecipante 1 (`slots/t1`, Alex) sta rifinendo l'app di viaggio *Seul 2027* insieme agli altri tre partecipanti al viaggio. Serve uno spazio dedicato dentro l'app (**Feedback**) per:
1. Permettere a `t1` di inviare **sondaggi rapidi e personalizzabili** sull'utilità delle funzioni e sulle scelte di UI/UX, avvisando subito gli altri tre su qualsiasi dispositivo usino (**PWA web** su iOS/Android/Desktop o **app nativa Android Capacitor**).
2. Permettere agli altri partecipanti di **rispondere in pochi secondi** (voto rapido + nota facoltativa) e di **proporre spontaneamente nuove idee, migliorie o commenti**, facendo arrivare subito una notifica ai dispositivi di `t1`.

## 2. Obiettivi, Non-Obiettivi e Anti-Obiettivi

### Obiettivi (Goals)
- **Nuova sezione `feedback` ("Feedback"):**
  - Su mobile: registrata in `src/components/mobile/sections.ts` nel gruppo `Gruppo` (accessibile da *Altro*, dalla ricerca rapida e tramite deep-link `?p=feedback`).
  - Su desktop: registrata in `DesktopSidebar.tsx` nel gruppo `Gruppo` e gestita da `App.tsx` e `pageAddress.ts`.
  - Due sotto-schede nella stessa pagina navigabili sia tramite tab `.ms-seg` sia tramite swipe orizzontale (`useSwipeTabs`): **`Sondaggi`** e **`Idee`**.
- **Sondaggi a domanda singola mirata (`kind: 'poll'`, Opzione A scelta dall'utente):**
  - Creabili, chiudibili ed eliminabili **solo da `slots/t1`**.
  - Tre formati di risposta selezionabili alla creazione:
    1. `choice`: scelta singola tra 2–5 opzioni personalizzate.
    2. `rating`: valutazione rapida `1–5` (con etichette estreme predefinite *"1 · Da rivedere"* / *"5 · Ottima"*, personalizzabili facoltativamente).
    3. `verdict`: 3 risposte rapide fisse (*"Utile"*, *"Così così"*, *"Da rivedere"*).
  - Tag facoltativo dell'area dell'app (`area`: es. *Generale*, *Oggi*, *Itinerario*, *Mappa*, *Voli*, *Spese*, *UI/UX*).
  - Ogni partecipante (`t1..t4`) può votare/modificare la propria risposta finché il sondaggio è aperto e aggiungere una **nota facoltativa** (testo libero fino a 280 caratteri).
- **Bacheca Idee e Commenti (`kind: 'idea'`):**
  - Aperta in creazione a **tutti e 4 i partecipanti**.
  - Campi: `title` (fino a 100 caratteri), `body` facoltativo (fino a 500 caratteri), `area` facoltativa.
  - Chiunque nel gruppo può mettere/togliere **`+1`** (`upvotes.{slot}`) e aggiungere brevi commenti (`comments`, max 20 per idea, fino a 280 caratteri ciascuno).
  - Solo `slots/t1` può aggiornare lo stato dell'idea (`open` = *Proposta*, `planned` = *In corso*, `done` = *Fatta*). L'autore (o `t1`) può eliminare l'idea.
- **Notifiche multi-piattaforma (PWA + Android Nativo + Campanella In-App):**
  - Push di sistema tramite **FCM v1** dal Cloudflare Worker (`workers/map-search`) leggendo `pushTokens` (che contiene già sia token Web Push PWA sia token nativi `@capacitor-firebase/messaging`).
  - Avviso in-app tramite `notifyLocal` (`src/notify/feed.ts`) quando l'app è aperta o viene riaperta, con apertura diretta di `?p=feedback` al tocco (`PushRoute` esteso con `'feedback'`).

### Non-Obiettivi (Non-Goals)
- Questionari multi-domanda nello stesso sondaggio (scartata Opzione B).
- Risposte anonime (siamo un gruppo chiuso di 4 amici: vedere chi ha votato o proposto aiuta a chiarirsi).
- Allegati immagine/screenshot dentro i documenti `feedback` (mantiene i documenti leggerissimi su piano gratuito Spark).
- Uso di Firebase Cloud Functions (richiederebbe il piano a pagamento Blaze).

### Anti-Obiettivi (Anti-Goals)
- **Zero card-stacking su mobile:** su `< 1024px` la pagina deve rispettare rigorosamente il sistema piatto canonico (`#0a1119`, filetti orizzontali `1px var(--ms-line)`, controlli `--ms-fill`, azione unica ciano `#52d9e6`, tipografia `Outfit` + `Plus Jakarta Sans`).
- **Zero raffiche di notifiche:** risposte ravvicinate allo stesso sondaggio o commenti alla stessa idea usano lo stesso `tag` FCM (`fb-poll-{id}`, `fb-idea-{id}`) così sul telefono la notifica si aggiorna invece di impilare 5 banner.

## 3. Vincoli Tecnici (Constraints)

- **Firebase Spark Plan:** nessuna Cloud Function lato server. Tutta la logica privilegiata (lettura `pushTokens` altrui e invio FCM v1) passa dal **Cloudflare Worker** esistente (`workers/map-search/src/index.ts`), che possiede già `FIREBASE_SERVICE_ACCOUNT`.
- **Sicurezza Firestore (`firestore.rules`):**
  - Tutte le letture/scritture richiedono `isParticipant()`.
  - La verifica di `Partecipante 1` usa il pattern già presente nel progetto: `get(/databases/$(database)/documents/slots/t1).data.uid == request.auth.uid`.
  - Durante l'implementazione, la modifica di `firestore.rules` va delegata al subagent obbligatorio `firestore-rules-author`.
- **Zero fiducia nel payload client per le push:** il client invia al Worker solo `{ itemId, event, ... }`; il Worker rilegge il documento reale da Firestore con l'account di servizio, verifica autore e timestamp recente (`<= 10 min`), costruisce titolo/testo lato server e registra l'invio in `pushLog/{logKey}`.

## 4. Approcci Considerati e Scelta

1. **Approccio 1 (Scelto dall'utente) — Collezione unica `feedback/{id}` + Push istantanea via Cloudflare Worker (`POST /feedback-push`) + Campanella in-app (`feed.ts`):**
   - *Pro:* 1 solo listener `onSnapshot` per sondaggi, idee e badge non letti; push FCM v1 in `< 1s` su PWA e Android nativo; zero costi; nessun token GitHub richiesto sui dispositivi.
   - *Contro:* regole `firestore.rules` discriminate per `kind == 'poll'` vs `kind == 'idea'`.
2. **Approccio 2 (Scartato) — Collezioni multiple (`feedbackPolls`, `feedbackIdeas`, `feedbackComments`) + Worker:**
   - *Trade-off:* regole per collezione più semplici, ma raddoppia/triplica i listener `onSnapshot` e le letture per un gruppo di sole 4 persone dove un singolo documento non si avvicina mai al limite di 1 MB.
3. **Approccio 3 (Scartato) — Firestore + GitHub Actions (`cron` / `workflow_dispatch`):**
   - *Trade-off:* evita modifiche al Worker, ma gli altri 3 partecipanti non hanno un token GitHub sul telefono per avviare `workflow_dispatch`, causando ritardi di 5–15 minuti sulle notifiche verso `t1`.

## 5. Architettura Dettagliata (Scelte Confermate + Proposte Tecniche)

### 5.1 Modello Dati Firestore (`feedback/{itemId}`)

#### Documento Sondaggio (`kind: 'poll'`)
```ts
interface FeedbackPollDoc {
  kind: 'poll';
  question: string;          // 1..160 caratteri
  area: string;              // 0..40 caratteri (es. "Mappa", "UI/UX", "")
  format: 'choice' | 'rating' | 'verdict';
  options: string[];         // 2..5 stringhe (1..80 car.) se format === 'choice', altrimenti []
  closed: boolean;
  createdBy: string;         // uid di t1
  createdBySlot: 't1';
  createdAt: number;         // Date.now() ms
  updatedAt: number;         // Date.now() ms
  responses: Partial<Record<TravelerSlotId, {
    value: string | number;  // indice opzione "0".."4" | voto 1..5 | "useful" | "meh" | "revise"
    note: string;            // 0..280 caratteri
    uid: string;             // request.auth.uid del votante
    updatedAt: number;       // Date.now() ms
  }>>;
}
```
- **Concorrenza senza conflitti:** quando un partecipante con posto `mySlot` risponde, il client usa `updateDoc(docRef, { ['responses.' + mySlot]: payload, updatedAt: Date.now() })`. Firestore aggiorna solo la sotto-chiave `responses.<mySlot>` senza toccare le risposte degli altri.
- **Permessi `firestore.rules` per `kind == 'poll'`:**
  - `create`, `delete`: solo `isSlot1()` (`slots/t1.uid == request.auth.uid`).
  - `update`:
    - `isSlot1()` può modificare `closed` e `updatedAt` (oltre alla propria chiave `responses.t1`).
    - Qualsiasi partecipante con posto valido `mySlot()` può aggiornare **esclusivamente** `responses.<mySlot>` e `updatedAt` quando `resource.data.closed == false`, con `responses[mySlot].uid == request.auth.uid`.

#### Documento Idea (`kind: 'idea'`)
```ts
interface FeedbackIdeaDoc {
  kind: 'idea';
  title: string;             // 1..100 caratteri
  body: string;              // 0..500 caratteri
  area: string;              // 0..40 caratteri
  status: 'open' | 'planned' | 'done';
  createdBy: string;         // uid autore
  createdBySlot: TravelerSlotId;
  createdAt: number;
  updatedAt: number;
  upvotes: Partial<Record<TravelerSlotId, boolean>>;
  comments: Array<{
    id: string;              // es. "c_<timestamp>_<rand>"
    slot: TravelerSlotId;
    uid: string;
    text: string;            // 1..280 caratteri
    createdAt: number;
  }>;                        // max 20 commenti
}
```
- **Permessi `firestore.rules` per `kind == 'idea'`:**
  - `create`: qualsiasi partecipante con `createdBy == request.auth.uid`, `createdBySlot == mySlot()`, `status == 'open'`.
  - `delete`: autore (`resource.data.createdBy == request.auth.uid`) oppure `isSlot1()`.
  - `update`:
    - Qualsiasi partecipante può aggiornare la propria chiave `upvotes.<mySlot>` e/o aggiungere un commento valido in coda a `comments` (con `uid == request.auth.uid` e `slot == mySlot()`, lunghezza totale `<= 20`) + `updatedAt`.
    - Solo `isSlot1()` può modificare `status` (`'open' | 'planned' | 'done'`).

### 5.2 Endpoint Cloudflare Worker (`POST /feedback-push`) + Fix `/meetup-push`

In `workers/map-search/src/index.ts`:
1. **Correzione bug esistente in `sendMeetupPush` *(scelta tecnica)*:** rimuovere il filtro `where uid == claims.sub` dalla query su `pushTokens` in `sendMeetupPush`, così i ritrovi tornano a notificare tutti i partecipanti e non solo l'autore.
2. **Nuova rotta `POST /feedback-push`:**
   - Autentica il token Firebase Bearer e verifica `ALLOWED_EMAILS` + rate limit esistente.
   - Legge `slots/t1` e `feedback/{itemId}` via Firestore REST API.
   - **Eventi gestiti:**
     - `new_poll` (chiamato da `t1`): verifica `kind === 'poll'`, `createdBy === claims.sub`, `createdAt >= now - 10 min`. Chiave anti-doppione `pushLog/fb-poll-new-${itemId}`. Destinatari: tutti i `pushTokens` con `uid !== claims.sub` e `prefs.group !== false`. Tag FCM: `fb-poll-${itemId}`.
     - `poll_response` (chiamato da `t2..t4`): verifica `kind === 'poll'` e `responses[slot].uid === claims.sub` con `updatedAt >= now - 10 min`. Se `claims.sub === t1Uid` non invia nulla. Chiave anti-doppione `pushLog/fb-resp-${itemId}-${slot}-${Math.floor(updatedAt / 1000)}`. Destinatari: solo i `pushTokens` con `uid === t1Uid` e `prefs.group !== false`. Tag FCM: `fb-poll-${itemId}` (così risposte ravvicinate aggiornano la stessa notifica).
     - `new_idea` (chiamato da `t2..t4`): verifica `kind === 'idea'`, `createdBy === claims.sub`, `createdAt >= now - 10 min`. Se `claims.sub !== t1Uid`, invia ai `pushTokens` di `t1Uid` (`pushLog/fb-idea-${itemId}`, tag `fb-idea-${itemId}`).
     - `idea_comment`: verifica l'ultimo commento con `id === commentId` e `uid === claims.sub` (`createdAt >= now - 10 min`). Se l'autore del commento non è `t1Uid`, notifica `t1Uid`; *(scelta tecnica)* se a commentare (o cambiare stato in `done`/`planned` con evento `idea_status`) è `t1Uid` su un'idea altrui, notifica l'`uid` dell'autore dell'idea così riceve riscontro!
   - Ogni messaggio FCM v1 include `notification: { title, body }`, `data: { title, body, url: '.../?p=feedback', tag, critical: '0' }`, `android: { priority: 'HIGH' }`, `webpush: { headers: { TTL: '86400', Urgency: 'high' }, fcm_options: { link: '.../?p=feedback' } }` e rimuove automaticamente i token `UNREGISTERED`.

### 5.3 Listener In-App e Cache Locale (`feedbackService.ts`)

- Un unico store condiviso sottoscrive `collection(db, 'feedback')` (ordinato per `createdAt desc`, limitato agli ultimi 100 documenti) con cache immediata in `localStorage` (`seul2027:feedback:v1`).
- **Integrazione Campanella (`notifyLocal`):**
  - Al primo snapshot dopo l'avvio non spara notifiche storiche per documenti antecedenti all'ultima visita salvata (`seul2027:feedback:seenAt`), salvo sondaggi aperti non ancora votati dall'utente (al massimo 1 promemoria discreto per sondaggio tramite `wasDelivered('fb-poll-' + id)`).
  - Sugli snapshot successivi in tempo reale:
    - Nuovo sondaggio di `t1` → `notifyLocal({ id: 'fb-poll-' + id, category: 'group', route: 'feedback', ... })` per gli altri partecipanti.
    - Nuova risposta/idea/commento altrui → `notifyLocal({ ..., category: 'group', route: 'feedback' })` solo se l'utente loggato è `t1` (o autore dell'idea quando `t1` risponde/aggiorna lo stato).
- Espone anche `unansweredPollsCount` (per mostrare un piccolo contatore numerico sulla voce *Feedback* / sotto-scheda *Sondaggi* per chi deve ancora votare).

### 5.4 UI e UX della Pagina `FeedbackView.tsx`

- **Posizionamento navigazione:** sezione `feedback` (*Feedback*, icona `MessageSquareHeart` o `MessageSquarePlus` da `lucide-react`) nel gruppo `Gruppo` sia su mobile (`sections.ts`) sia su desktop (`DesktopSidebar.tsx`).
- **Struttura pagina (Mobile piatto `#0a1119` + Desktop pulito):**
  - Sotto-schede `.ms-seg` in cima con `useSwipeTabs(['polls', 'ideas'], tab, setTab)`:
    1. **`Sondaggi`** (con contatore sondaggi aperti da votare, se `> 0`)
    2. **`Idee`** (con contatore idee aperte)
  - **Scheda `Sondaggi`:**
    - Per `t1`: pulsante `+ Nuovo sondaggio` che apre un form inline piatto con template rapidi (*"Utilità funzione"*, *"Chiarezza UI/UX"*, *"Preferenza layout"*), scelta formato (*Opzioni* / *Voto 1–5* / *Utile · Così così · Da rivedere*), chip area opzionale e testo domanda.
    - Per ciascun sondaggio (riga piatta separata da filetto `1px --ms-line`):
      - Badge area + stato (*Aperto* / *Chiuso*) + domanda in `Outfit`.
      - Controlli di voto immediati con target touch `>= 44px` (barre percentuali/medie già visibili o aggiornate al tocco + avatar/iniziali di chi ha votato cosa).
      - Campo compatto *"Aggiungi una nota (facoltativo)"* che salva insieme o subito dopo il voto, più elenco delle note lasciate dai partecipanti.
      - Azioni `t1`: *Chiudi/Riapri* ed *Elimina*.
  - **Scheda `Idee`:**
    - Pulsante `+ Proponi idea` per tutti e 4 (titolo, area facoltativa, dettaglio facoltativo).
    - Elenco piatto ordinato con le idee *Proposte / In corso* prima di quelle *Fatte*: titolo, autore, stato colorato semanticamente (`Proposta` neutro, `In corso` ambra, `Fatta` ciano), pulsante `+1` con contatore, ed espansione inline (`0fr -> 1fr`) per leggere/scrivere commenti e (solo per `t1`) cambiare lo stato dell'idea.

## 6. Scelte Lasciate all'Implementatore (What's Left to the Builder)

- Icona esatta di `lucide-react` e testi dei 3 template rapidi nel compositore sondaggi di `t1`.
- Soglia precisa di debounce (es. 600–800 ms o pulsante *Salva nota*) quando un utente aggiunge una nota testuale dopo aver già toccato il voto rapido, così da inviare una sola chiamata a `/feedback-push`.
- Layout a 2 colonne su desktop (`>= 1024px`) vs colonna singola piatta su mobile (`< 1024px`).
