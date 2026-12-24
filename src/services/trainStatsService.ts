import { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { firebase, isFirebaseConfigured } from '../firebase/client';
import type { TrainStatsDoc } from '../shared/trainStats';

export type TrainStatsMap = Record<string, TrainStatsDoc>;

export function useTrainStats(): TrainStatsMap {
  const [stats, setStats] = useState<TrainStatsMap>({});

  useEffect(() => {
    if (!isFirebaseConfigured) return;
    try {
      const unsub = onSnapshot(
        collection(firebase().db, 'trainStats'),
        (snap) => {
          const out: TrainStatsMap = {};
          snap.docs.forEach((d) => {
            out[d.id] = d.data() as TrainStatsDoc;
          });
          setStats(out);
        },
        () => {
          // Fallback silenzioso: in assenza di permessi o offline restano visibili i margini programmati.
        }
      );
      return unsub;
    } catch {
      return undefined;
    }
  }, []);

  return stats;
}
