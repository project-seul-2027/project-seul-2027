/** Check cached weather on the hour and retry failures gently while the app is visible. */
export function watchWeatherRefresh(load: () => void): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  const tick = () => {
    if (stopped) return;
    if (document.visibilityState === 'visible' && navigator.onLine !== false) load();
    clearTimeout(timer);
    const untilNextHour = 3_600_000 - Date.now() % 3_600_000 + 1_000;
    timer = setTimeout(tick, Math.min(5 * 60_000, untilNextHour));
  };
  document.addEventListener('visibilitychange', tick);
  window.addEventListener('online', tick);
  tick();
  return () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', tick);
    window.removeEventListener('online', tick);
  };
}
