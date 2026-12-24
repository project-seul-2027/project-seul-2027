/**
 * Sfondo vettoriale per la mappa senza rete (stile OpenFreeMap salvato con "Scarica lo sfondo della mappa").
 * Caricato solo quando serve: MapLibre pesa parecchio e con la rete si usa Google.
 */
import L from 'leaflet';
import { isNativeApp } from '../../native/platform';
import { openMapCache } from '../../offline/mapPack';

export async function createOfflineVectorLayer(style: Record<string, unknown>): Promise<L.Layer> {
  (window as unknown as { L: typeof L }).L = L;
  await import('maplibre-gl/dist/maplibre-gl.css');
  const plugin = await import('@maplibre/maplibre-gl-leaflet');
  // The Android WebView does not register the PWA service worker.
  const native = isNativeApp();
  if (native) {
    const { addProtocol } = await import('maplibre-gl');
    const cache = await openMapCache();
    addProtocol('seuloffline', async (request, controller) => {
      const url = request.url.replace('seuloffline://', 'https://');
      const response = await cache.match(url, { ignoreVary: true });
      controller.signal.throwIfAborted();
      if (!response) throw new Error('Area esterna alla mappa scaricata');
      return { data: request.type === 'json' ? await response.json() : await response.arrayBuffer() };
    });
  }
  const factory = plugin.maplibreGL ?? plugin.default;
  return factory({
    style: style as never,
    transformRequest: native ? (url: string) => ({
      url: url.replace('https://tiles.openfreemap.org/', 'seuloffline://tiles.openfreemap.org/')
    }) : undefined,
    interactive: false,
    attributionControl: false,
    fadeDuration: 0
  } as never);
}
