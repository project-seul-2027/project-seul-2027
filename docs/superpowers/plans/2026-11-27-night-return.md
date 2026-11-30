# Rientro notturno Implementation Plan

> **For agentic workers:** implement this plan task-by-task in the current workspace. Steps use checkbox (`- [ ]`) syntax for tracking. Do not commit without the user's explicit request.

**Goal:** Dare al gruppo una risposta rapida e affidabile a «come torniamo a casa adesso?» dal telefono.

**Architecture:** Riutilizzare la casa scelta e il GPS già presenti nella mappa. Presentare metro, bus N e taxi nello stesso flusso mobile, lasciando il calcolo dei percorsi ai moduli esistenti. Le stime statiche non diventano mai orari live; se il GPS manca, mostrare il modo di riprovare e l'indirizzo per il taxi senza inventare una partenza.

**Tech Stack:** React 19, TypeScript, Leaflet, Tailwind 4, Firebase auth e Worker Kakao esistente.

**Spec:** Questo documento, sezione «Comportamento».

## Comportamento

- Un pulsante «Torna a casa» mobile apre il flusso verso l'alloggio impostato come casa; il desktop resta invariato.
- Finché GPS è in richiesta, negato, impreciso o fuori da Seul, non dichiarare disponibili metro o bus da una posizione fittizia. Restano visibili indirizzo coreano e possibilità di cambiare casa.
- Metro: mostrare tempo del percorso e **stima prudente** di quando lasciare il luogo, tenendo conto del cammino iniziale, dei cambi e di 10 minuti di margine. La fonte degli ultimi treni è per linea, non per stazione: non chiamarla «ultima corsa certa».
- Bus: cercare via Kakao solo percorsi il cui ogni segmento motorizzato abbia una linea N. Mostrare numero, fermate, cammino e cambi; mai «parte fra X minuti» senza un feed live. Se non emerge una linea N, dichiararlo e tenere il taxi disponibile.
- Taxi: mostrare una fascia di costo in won dal GPS a casa, indicativamente per persona nel gruppo presente, e aprire l'indirizzo coreano già previsto dall'app.
- Accessibilità: azioni ≥44 px, stati loading/errore leggibili, niente gradiente o bordi accent; rispettare reduced motion e gli stili mobile esistenti.

## Global Constraints

- Solo UI telefono (<1024 px); nessun cambiamento alla presentazione desktop o ai token globali.
- Una sola tinta di fondo `#0a1119`; ciano `#52d9e6` per l'azione, ambra solo per l'incertezza di rientro.
- Non attivare API Google né presentare dati Kakao statici come arrivi live.
- Preservare tutte le modifiche locali già presenti e non eseguire commit/push.

## Review Focus

- GPS negato o in caricamento: nessuna tratta da un alloggio diverso spacciata per posizione attuale.
- GPS simulato: mostrare chiaramente che è una prova, non una localizzazione reale.
- Percorso con cambi e ultima linea più precoce: applicare la stima con margine, anche dopo mezzanotte.
- Risposta Kakao con alternative miste bus normale/N: solo le alternative N nel flusso notturno.
- Offline o Worker non raggiungibile: mantenere casa/taxi e una spiegazione utile, senza schermata vuota.

---

### Task 1: Modello e stime

**Files:** modify `src/utils/routeCost.ts`, create `src/map/nightReturn.ts`; test pure calculations in `src/map/nightReturn.test.ts` if the project's test runner supports it.

**Interfaces:** `nightMetroDecision(route, now, marginMinutes)` returns a status and a deadline labelled as an estimate; `taxiEstimateBetween(origin, destination, now)` reuses the existing fare formula.

- [x] Add the pure decision and point-to-point taxi helpers; reject unavailable coordinates and routes.
- [x] Verify before/after deadline, midnight rollover, no route and fare reuse with bundled Node assertions.

### Task 2: Bus N filtering

**Files:** modify `src/components/map/BusRoutes.tsx`; create `src/map/nightBus.ts`.

**Interfaces:** `nightOnly?: boolean` limits the current Kakao results to bus routes whose every ride can use an N-prefixed line; no new provider or polling.

- [x] Filter alternatives without changing the normal bus screen.
- [x] Give loading, no route, provider error and offline states concise Italian copy.
- [x] Verify mixed alternatives and missing line names with bundled Node assertions.

### Task 3: Rientro mobile

**Files:** modify `src/components/InteractiveMap.tsx` and `src/components/map/MobileMapUI.tsx`; optionally create a focused `src/components/map/NightReturnPanel.tsx`.

**Interfaces:** opening Home selects the home destination, requests GPS and enters return mode; the overlay receives decision, GPS state, home location, taxi estimate and callbacks for bus/metro/taxi.

- [x] Add a visible mobile «Torna a casa» action using existing dock patterns.
- [x] Show one concise return overview, followed by detail on request; avoid growing the map's peek sheet.
- [x] Keep GPS loading/error states honest and add a clear retry.
- [x] Show taxi card/address even if transit is unavailable.

### Task 4: Verification

**Files:** no new feature files.

- [x] Run TypeScript and production build (app and Worker checks pass).
- [ ] Inspect the rendered 375 px mobile map in normal, GPS pending/denied and route states; confirm desktop remains unchanged. The preview browser could not access local ports in this session; verify on the user's localhost/phone.
- [x] Report what is verified locally and what still needs a real phone in Seoul (line availability, stop times and GPS).
