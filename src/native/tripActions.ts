import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { useEffect } from 'react';
import { nativePlatform } from './platform';
import type { WalkState } from '../map/WalkPanel';
import { rememberPage, requestOpenPage } from '../pageAddress';

type Shared = { title: string; text: string };
const actions = registerPlugin<{
  addListener(event: 'sharedPlace', callback: (input: Shared) => void): Promise<PluginListenerHandle>;
  walk(data: { title?: string; body?: string }): Promise<void>;
  feedback(data: { kind: string }): Promise<void>;
}>('TripActions');

let shared: Shared | undefined;
export function takeSharedPlace() {
  const data = shared;
  shared = undefined;
  return data;
}

export async function receivePlaces() {
  if (nativePlatform() !== 'android') return;
  await actions.addListener('sharedPlace', (data) => {
    shared = data;
    rememberPage('places');
    requestOpenPage('places');
    window.dispatchEvent(new Event('seul:shared-place'));
  });
}

export function feedback(kind: 'success' | 'error' | 'select') {
  if (nativePlatform() === 'android') void actions.feedback({ kind }).catch(() => {});
}

export function useWalkNotice(walk: WalkState | null) {
  const title =
    walk && !walk.arrived && !walk.loading && walk.gpsActive
      ? walk.offRoute
        ? 'Fuori percorso'
        : walk.nextStep?.text || 'Verso ' + walk.target.italianName
      : '';
  const meters = walk?.remainingMeters;
  const body =
    meters == null ? 'Apri la mappa' : Math.round(meters / 10) * 10 + ' m alla meta · Apri la mappa';
  useEffect(() => {
    if (nativePlatform() !== 'android') return;
    void actions.walk(title ? { title, body } : {}).catch(() => {});
  }, [title, body]);
}
