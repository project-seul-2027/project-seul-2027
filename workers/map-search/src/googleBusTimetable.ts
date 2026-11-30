/** Google Routes transit data is kept separate from the Leaflet map.
 * For EEA billing accounts, route descriptions/steps must not be shown with any map.
 * https://developers.google.com/maps/comms/eea/routes
 */
type Point = { lat: number; lng: number };
type TransitStep = {
  travelMode?: string;
  distanceMeters?: number;
  transitDetails?: {
    stopDetails?: {
      departureStop?: { name?: string };
      arrivalStop?: { name?: string };
      departureTime?: string;
      arrivalTime?: string;
    };
    transitLine?: { name?: string; nameShort?: string; vehicle?: { type?: string } };
    headsign?: string;
    stopCount?: number;
  };
};

export type BusTimetableOption = {
  minutes: number;
  walkingMeters: number;
  departureTime: string;
  arrivalTime: string;
  buses: Array<{
    line: string;
    headsign: string;
    from: string;
    to: string;
    departureTime: string;
    arrivalTime: string;
    stops: number;
  }>;
};

export async function googleBusTimetable(
  key: string,
  origin: Point,
  destination: Point,
  at: number,
  arrive: boolean,
  preference: '' | 'LESS_WALKING' | 'FEWER_TRANSFERS'
): Promise<BusTimetableOption[]> {
  const request = {
    origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
    destination: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } },
    travelMode: 'TRANSIT',
    computeAlternativeRoutes: true,
    transitPreferences: {
      allowedTravelModes: ['BUS'],
      ...(preference ? { routingPreference: preference } : {})
    },
    [arrive ? 'arrivalTime' : 'departureTime']: new Date(at).toISOString(),
    languageCode: 'en-US'
  };
  const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': 'routes.duration,routes.legs.steps.travelMode,routes.legs.steps.distanceMeters,routes.legs.steps.transitDetails'
    },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok) throw new Error(`Google Routes HTTP ${response.status}`);
  const payload = await response.json() as { routes?: Array<{ duration?: string; legs?: Array<{ steps?: TransitStep[] }> }> };
  return (payload.routes ?? []).flatMap((route): BusTimetableOption[] => {
    const steps = (route.legs ?? []).flatMap(leg => leg.steps ?? []);
    const transit = steps.filter(step => step.transitDetails);
    // BUS is a preference in Google's API, not a guarantee. Never label a metro
    // or rail journey as a bus-only route.
    if (!transit.length || transit.some(step => step.transitDetails?.transitLine?.vehicle?.type !== 'BUS')) return [];
    const buses = transit.map(step => {
      const details = step.transitDetails!;
      return {
        line: details.transitLine?.nameShort || details.transitLine?.name || 'Bus',
        headsign: details.headsign || '',
        from: details.stopDetails?.departureStop?.name || '',
        to: details.stopDetails?.arrivalStop?.name || '',
        departureTime: details.stopDetails?.departureTime || '',
        arrivalTime: details.stopDetails?.arrivalTime || '',
        stops: details.stopCount ?? 0
      };
    });
    if (buses.some(bus => !bus.departureTime || !bus.arrivalTime || !bus.from || !bus.to)) return [];
    return [{
      minutes: Math.ceil(Number.parseFloat(route.duration || '0') / 60),
      walkingMeters: steps.reduce((sum, step) => sum + (step.travelMode === 'WALK' ? step.distanceMeters ?? 0 : 0), 0),
      departureTime: buses[0].departureTime,
      arrivalTime: buses[buses.length - 1].arrivalTime,
      buses
    }];
  });
}
