/**
 * Orologio del viaggio: capisce a che punto del programma siamo, anche con fusi diversi
 * (Italia, Cina, Corea), e trasforma gli orari scritti a parole ("Mattina", "Sera") in istanti.
 */
import { ITINERARY_DAYS, type ItineraryDay, type ScheduleItem } from '../data/tripData';

type Zone = 'IT' | 'KR' | 'CN';
const OFFSET_H: Record<Zone, number> = { IT: 1, KR: 9, CN: 8 };
const ZONE_LABEL: Record<Zone, string> = { IT: 'ora italiana', KR: 'ora coreana', CN: 'ora cinese' };

/** Il 1 marzo 2027 è il giorno 0 del programma. */
const DAY0_UTC = Date.UTC(2027, 2, 1);

export interface TimedItem {
  item: ScheduleItem;
  /** Istante di inizio (ms UTC) */
  ts: number;
  zone: Zone;
  /** "10:10", o vuoto se l'orario è solo approssimativo (Mattina, Sera) */
  clock: string;
  approximate: boolean;
}

export interface TimedDay {
  day: ItineraryDay;
  items: TimedItem[];
  startTs: number;
  endTs: number;
}

const SLOT_HOURS: Record<string, [number, number]> = {
  'mattina presto': [6, 0],
  mattina: [9, 0],
  giorno: [10, 30],
  pomeriggio: [14, 0],
  sera: [19, 0]
};

const HOUR_MS = 3_600_000;
const MIN_MS = 60_000;

export type AutoStopPhase = 'upcoming' | 'in_progress' | 'auto_done';

export interface AutoStopResolution {
  /** Stato effettivo (manuale se presente, altrimenti 'done' dopo 60 min dall'orario) */
  effectiveStatus: 'done' | 'skipped' | 'moved' | undefined;
  /** true se lo stato 'done' deriva dal superamento automatico di 60 min */
  isAutoDone: boolean;
  /** true se sono passati tra 0 e < 60 min dall'orario pianificato e non è ancora stata segnata */
  isInProgress: boolean;
  phase: AutoStopPhase;
}

/**
 * Risolve lo stato automatico di una tappa:
 * - Se l'utente ha già impostato uno stato manuale (done/skipped/moved), prevale sempre quello.
 * - Altrimenti, tra 0 e < 60 min dall'orario pianificato è "in corso".
 * - Da 60 min in poi dopo l'orario pianificato viene contrassegnata di default come "fatta".
 */
export function resolveAutoStopStatus(
  scheduledTs: number | undefined,
  manualStatus: 'done' | 'skipped' | 'moved' | undefined,
  nowMs: number
): AutoStopResolution {
  if (manualStatus) {
    return {
      effectiveStatus: manualStatus,
      isAutoDone: false,
      isInProgress: false,
      phase: manualStatus === 'done' ? 'auto_done' : 'upcoming'
    };
  }
  if (scheduledTs == null || !Number.isFinite(scheduledTs)) {
    return { effectiveStatus: undefined, isAutoDone: false, isInProgress: false, phase: 'upcoming' };
  }
  const elapsed = nowMs - scheduledTs;
  if (elapsed >= HOUR_MS) {
    return { effectiveStatus: 'done', isAutoDone: true, isInProgress: false, phase: 'auto_done' };
  }
  if (elapsed >= 0) {
    return { effectiveStatus: undefined, isAutoDone: false, isInProgress: true, phase: 'in_progress' };
  }
  return { effectiveStatus: undefined, isAutoDone: false, isInProgress: false, phase: 'upcoming' };
}

/** Estrae il primo orario HH:MM plausibile dalla descrizione quando `item.time` non lo specifica. */
function inferClockFromText(item: ScheduleItem): [number, number] | null {
  const timeLabel = item.time.trim().toLowerCase();
  // Parole puramente relative ("Prima", "Poi", "Dopo") vanno ancorate tra le tappe adiacenti
  if (timeLabel === 'prima' || timeLabel === 'poi' || timeLabel === 'dopo') return null;
  const text = `${item.summary ?? ''} ${item.activity}`;
  const m = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2])];
}

export function timeDay(day: ItineraryDay): TimedDay {
  const baseDay = DAY0_UTC + day.id * 86_400_000;
  let passedKr = false;

  interface DraftItem {
    item: ScheduleItem;
    zone: Zone;
    clock: string;
    approximate: boolean;
    /** true se l'orario è stato ricavato esplicitamente o da slot noto */
    anchored: boolean;
    ts: number;
  }

  const drafts: DraftItem[] = (day.schedule ?? []).map((item) => {
    // Giorno 1: gli orari senza etichetta prima di "11:40 (Seul)" sono cinesi.
    // Giorno 18: gli orari senza etichetta (dopo l'arrivo) sono cinesi.
    if (/\(seul\)/i.test(item.time)) passedKr = true;
    let zone: Zone;
    if (/\(seul\)/i.test(item.time)) zone = 'KR';
    else if (/\(pechino\)/i.test(item.time)) zone = 'CN';
    else if (day.id === 0 || day.id === 19) zone = 'IT';
    else if (day.id === 1) zone = passedKr ? 'KR' : 'CN';
    else if (day.id === 18) zone = 'CN';
    else zone = 'KR';

    const m = item.time.match(/(\d{1,2}):(\d{2})/);
    const slot = SLOT_HOURS[item.time.trim().toLowerCase()];
    const inferred = !m && !slot ? inferClockFromText(item) : null;
    const nextDay = /\(20 mar\)/i.test(item.time) ? 86_400_000 : 0;

    if (m) {
      const h = Number(m[1]);
      const min = Number(m[2]);
      return {
        item,
        zone,
        clock: `${String(h).padStart(2, '0')}:${m[2]}`,
        approximate: false,
        anchored: true,
        ts: baseDay + nextDay + (h - OFFSET_H[zone]) * HOUR_MS + min * MIN_MS
      };
    }
    if (inferred) {
      const [h, min] = inferred;
      return {
        item,
        zone,
        clock: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`,
        approximate: true,
        anchored: true,
        ts: baseDay + nextDay + (h - OFFSET_H[zone]) * HOUR_MS + min * MIN_MS
      };
    }
    if (slot) {
      const [h, min] = slot;
      return {
        item,
        zone,
        clock: '',
        approximate: true,
        anchored: true,
        ts: baseDay + nextDay + (h - OFFSET_H[zone]) * HOUR_MS + min * MIN_MS
      };
    }
    return {
      item,
      zone,
      clock: '',
      approximate: true,
      anchored: false,
      ts: NaN
    };
  });

  // Passata 2: ancora le tappe senza orario (es. "Prima", "Chi arriva in aereo", "Poi", "Dopo")
  // tra l'ancora precedente e quella successiva rispettando l'ordine dell'itinerario.
  for (let i = 0; i < drafts.length; i++) {
    if (drafts[i].anchored) continue;
    let prevTs = -Infinity;
    for (let p = i - 1; p >= 0; p--) {
      if (Number.isFinite(drafts[p].ts)) {
        prevTs = drafts[p].ts;
        break;
      }
    }
    let nextTs = Infinity;
    for (let n = i + 1; n < drafts.length; n++) {
      if (drafts[n].anchored && Number.isFinite(drafts[n].ts)) {
        nextTs = drafts[n].ts;
        break;
      }
    }

    if (prevTs !== -Infinity && nextTs !== Infinity) {
      // Es. "Chi arriva in aereo" tra 08:25 e 10:00 -> punto intermedio (09:12)
      drafts[i].ts = prevTs < nextTs ? Math.round((prevTs + nextTs) / 2) : prevTs + MIN_MS;
    } else if (nextTs !== Infinity) {
      // Es. "Prima" prima di 08:25 -> 30 min prima
      drafts[i].ts = nextTs - 30 * MIN_MS;
    } else if (prevTs !== -Infinity) {
      // Es. "Dopo" in fondo alla giornata -> 90 min dopo
      drafts[i].ts = prevTs + 90 * MIN_MS;
    } else {
      drafts[i].ts = baseDay + (9 - OFFSET_H[drafts[i].zone]) * HOUR_MS;
    }
  }

  let prev = -Infinity;
  const items: TimedItem[] = drafts.map((d) => {
    let ts = d.ts;
    if (ts < prev) ts = prev + MIN_MS;
    prev = ts;
    return {
      item: d.item,
      ts,
      zone: d.zone,
      clock: d.clock,
      approximate: d.approximate
    };
  });

  const startTs = items.length ? items[0].ts : baseDay;
  const endTs = items.length ? items[items.length - 1].ts + 3 * HOUR_MS : baseDay + 86_400_000;
  return { day, items, startTs, endTs };
}

export const TIMED_DAYS: TimedDay[] = ITINERARY_DAYS.map(timeDay);

/** Ricalcola gli istanti quando il programma cambia (nuovo PDF), mantenendo lo stesso array. */
export function rebuildTimedDays(): void {
  TIMED_DAYS.splice(0, TIMED_DAYS.length, ...ITINERARY_DAYS.map(timeDay));
}

export type TripPhase = 'before' | 'during' | 'after';

export interface TripNow {
  phase: TripPhase;
  dayIndex: number;
  /** Indice dell'attività in corso (-1 = la giornata non è ancora iniziata) */
  currentIndex: number;
  nextIndex: number;
}

export function locateNow(nowMs: number): TripNow {
  const first = TIMED_DAYS[0];
  const last = TIMED_DAYS[TIMED_DAYS.length - 1];
  if (nowMs < first.startTs - 4 * 3_600_000) return { phase: 'before', dayIndex: 0, currentIndex: -1, nextIndex: 0 };
  if (nowMs > last.endTs) return { phase: 'after', dayIndex: TIMED_DAYS.length - 1, currentIndex: last.items.length - 1, nextIndex: -1 };
  let dayIndex = 0;
  TIMED_DAYS.forEach((d, i) => {
    if (d.startTs - 4 * 3_600_000 <= nowMs) dayIndex = i;
  });
  const items = TIMED_DAYS[dayIndex].items;
  let currentIndex = -1;
  items.forEach((it, i) => {
    if (it.ts <= nowMs) currentIndex = i;
  });
  const nextIndex = currentIndex + 1 < items.length ? currentIndex + 1 : -1;
  return { phase: 'during', dayIndex, currentIndex, nextIndex };
}

export const zoneLabel = (z: Zone) => ZONE_LABEL[z];

/** Ora e data in un fuso, es. "ven 5 mar, 14:30" */
export function formatInZone(ms: number, zone: Zone | 'Asia/Seoul', opts: Intl.DateTimeFormatOptions = {}): string {
  const tz = zone === 'IT' ? 'Europe/Rome' : zone === 'CN' ? 'Asia/Shanghai' : 'Asia/Seoul';
  return new Intl.DateTimeFormat('it-IT', { timeZone: tz, ...opts }).format(new Date(ms));
}

/** Istante a partire da data (id del giorno) e ora locale di un fuso, per l'anteprima. */
export function msFromDayAndClock(dayId: number, hhmm: string, zone: Zone): number {
  const [h, m] = hhmm.split(':').map(Number);
  return DAY0_UTC + dayId * 86_400_000 + (h - OFFSET_H[zone]) * 3_600_000 + m * 60_000;
}

export const zoneOfDay = (dayId: number): Zone => (dayId === 0 || dayId === 19 ? 'IT' : 'KR');

export function formatCountdown(ms: number): string {
  const mins = Math.max(0, Math.round(ms / 60_000));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h < 24) return m ? `${h} h ${m} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return `${d} g ${h % 24} h`;
}
