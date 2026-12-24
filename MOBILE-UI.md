# Seul 2027 — Mobile UI Design System (`< 1024 px`)

Specifica normativa per tutte le schermate mobile (`viewport < 1024 px`) di **Seul 2027 · Viaggio di gruppo**.
I layout desktop (`>= 1024 px`) restano indipendenti e non devono essere alterati dalle regole mobile.

---

## 1. Principi guida

1. **Un solo sfondo scuro continuo (`#0a1119`)**: pagina, testata sticky, barra di navigazione inferiore e fogli modali condividono lo stesso piano cromatico.
2. **Gerarchia tramite tipografia e filetti, mai scatole**: le sezioni si separano con filetti orizzontali da `1 px` (`--ms-line`), non impilando card `bg-slate-900` o `bg-[#101c29]`.
3. **Un solo colore per le azioni interattive (`#52d9e6`)**: al massimo **un** pulsante primario pieno per vista o gruppo logico; tutte le azioni secondarie usano il riempimento traslucido `--ms-fill` senza bordo o il link testuale `.ms-link`.
4. **Rivelazione progressiva (`0fr -> 1fr`)**: in cima compaiono solo il dato chiave e l’azione immediata; i dettagli secondari si aprono a richiesta senza spostamenti bruschi.
5. **Zero rumore visivo**: sempre *sentence case* (mai `UPPERCASE` con `tracking-widest`), nessuna icona decorativa dentro `h1–h4`, nessun font monospace per etichette o badge su mobile, nessun testo troncato su nomi dei partecipanti o consigli operativi.

---

## 2. Token cromatici (`src/components/mobile/mobile.css`)

| Token | Valore | Ruolo |
| :--- | :--- | :--- |
| `--ms-bg` | `#0a1119` | Unico sfondo di pagina, header, bottom bar, modali e bottom sheet |
| `--ms-fill` | `rgba(96, 150, 214, 0.13)` | **Solo** su controlli secondari, chip filtro, campi input/select e tracce barra — **mai** come sfondo di card di testo |
| `--ms-line` | `rgba(234, 240, 246, 0.11)` | Divisore orizzontale standard tra sezioni e righe (`1 px`) |
| `--ms-line-2` | `rgba(234, 240, 246, 0.24)` | Sottolineatura input `.ms-find`, contorni checkbox scariche, separatori forti |
| `--ms-text` | `#eaf0f6` | Testo primario, titoli, cifre principali |
| `--ms-mute` | `#97a5b9` | Testo secondario, metadati, tab inattive |
| `--ms-accent` | `#52d9e6` | Azione primaria, tab attiva, fuso Seul, stato corrente |
| `--ms-ink` | `#04242a` | Testo e icone sopra pulsante pieno `--ms-accent` |
| `--ms-violet` | `#a78bfa` | Semantico non-bottone: Partenza / Sett. 1, fuso Italia, luoghi condivisi |
| `--ms-pink` | `#f472b6` | Semantico non-bottone: Sett. 2, dinamiche di gruppo |
| `--ms-amber` | `#fbbf24` | Semantico non-bottone: Ultima parte, fuso/scalo Pechino, scadenze e avvisi |
| Critico / SOS | `#f87171` / `#fca5a5` | Solo emergenze reali, allergie gravi, azioni distruttive |
| Cartellino fisico | `#ffffff` + `#0a1119` | **Unica eccezione chiara**: cartellino da mostrare a tassista, cameriere o agente doganale e codici QR |

---

## 3. Scala tipografica

- **Display & numeri (`Outfit`)**: `font-variant-numeric: tabular-nums` obbligatorio su prezzi, orari, countdown, distanze e percentuali. Niente `clamp()` arbitrari su metriche o etichette.
  - Titolo pagina (`.ms-title`): `30 px` · peso `700` · line-height `1.1` · tracking `-0.02em`
  - Hero numerico (`.ms-cd .lead` / `.ms-big`): `76–96 px` · peso `300–400` · line-height `0.92–0.95`
  - Metrica primaria: `36–42 px` · peso `500` · line-height `1`
  - Metrica secondaria (`.ms-key`): `24–28 px` · peso `500` · line-height `1`
  - Titolo sezione (`.ms-h2`): `21 px` · peso `500` · line-height `1.2`
  - Titolo riga / elemento: `17–19 px` · peso `500` · line-height `1.25`
- **Corpo e controlli (`Plus Jakarta Sans`)**:
  - Righe interattive e checklist: `15.5–16.5 px` · peso `400–500`
  - Pulsanti e tab `.ms-seg`: `14–15 px` · peso `500–600`
  - Testo secondario (`.ms-sm`): `13.5–14 px`
  - Metadati minimi: `12.5 px` (mai scendere a `9–10 px`)

---

## 4. Grammatica dei componenti canonici

- **Shell & spaziature**: padding laterale `20 px` (`px-5`), bottom nav fissa da `68 px` (`.ms-tabs`) con 4 tab + FAB centrale `+` (`48 × 48 px`, raggio `16 px`). Touch target minimo `44 × 44 px` su ogni controllo.
- **Tab di sezione (`.ms-seg`)**: testo puro su riga scorrevole senza scrollbar visibile, sottolineatura interna `inset 0 -2px 0 var(--ms-accent)` sulla voce attiva (`aria-selected="true"`). Etichette brevi per evitare tagli sul bordo destro a `390 px`.
- **Ricerca in pagina (`.ms-find`)**: altezza `48 px`, lente a sinistra, nessun riquadro, sola linea inferiore `1 px solid var(--ms-line-2)` che diventa `--ms-accent` al focus.
- **Campi modulo (`input`, `select`, `textarea`)**: altezza minima `44 px`, raggio `12 px`, sfondo `var(--ms-fill)`, zero bordo a riposo, anello `#52d9e6` su `:focus-visible`.
- **Sezioni e righe (`.ms-sec`, `.ms-row`, `.ms-li`, `.ms-ck`)**: separate esclusivamente da `border-top: 1px solid var(--ms-line)`. Checkbox `.ms-ck` `22 × 22 px` con raggio `7 px` (piena `#52d9e6` quando attiva).
- **Avvisi contestuali**: nessun box colorato a 4 lati; usare un filetto verticale sinistro `border-left: 2px solid <semantic-color>` con `padding-left: 12px` su sfondo trasparente.
- **Hero fotografici / video (`Oggi`, `Meteo`, dettaglio `Alloggi`)**: sfumano gradualmente fino a `#0a1119` (`100%`) prima dell’inizio del testo sottostante.

---

## 5. Movimento e performance

- Animare **solo** `transform` e `opacity` (o `grid-template-rows: 0fr -> 1fr` per pannelli espandibili).
- Durate rapide e reattive: `140–180 ms` per feedback al tocco (`scale(0.97)`), `180–240 ms` (`cubic-bezier(0.16, 1, 0.3, 1)`) per cambi scheda e apertura pannelli.
- Rispettare sempre `@media (prefers-reduced-motion: reduce)` disattivando transizioni e keyframe.
