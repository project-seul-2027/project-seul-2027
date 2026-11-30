type KakaoStep = {
  properties: { type: string; distance: number; guidance: string; stops?: {name: string}[]; vehicles?: {name: string}[] };
  path: { points: [number, number][] };
};
type KakaoRoute = { properties: { type: string; totalTime: number }; steps: KakaoStep[] };

export async function kakaoBusRoutes(key: string, query: URLSearchParams) {
  const response = await fetch('https://dapi.kakao.com/v2/routing/publictraffic?' + query, {
    headers: { Authorization: 'KakaoAK ' + key }, signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) return { status: response.status === 429 ? 429 : 502, body: {error:'Kakao unavailable'} };
  const data = await response.json() as {status: string; routes?: KakaoRoute[]; properties?: { landingURL?: string }};
  if (['NO_RESULTS','EQUAL_POINTS','STARTNODES_NULL','ENDNODES_NULL'].includes(data.status)) return {status:200,body:{routes:[]}};
  if (data.status !== 'OK' || !Array.isArray(data.routes)) return {status:502,body:{error:'Kakao routing error'}};
  const routes = data.routes.filter(r => r.properties.type === 'BUS').map(r => {
    const steps = r.steps.map(({properties:p,path}) => {
      if (p.type === 'WALKING') return { travelMode:'WALK', distanceMeters:p.distance, instruction:p.guidance };
      const stops = p.stops || [];
      const stop = (i:number, name:string) => {
        const point = path?.points?.at(i);
        return { name, location:point ? {latLng:{longitude:point[0],latitude:point[1]}} : undefined };
      };
      return {travelMode:'TRANSIT', transitDetails:{
        transitLine:{name:p.vehicles?.map(v=>v.name).join(' / ') || p.guidance,alternatives:p.vehicles?.map(v=>v.name) || [],vehicle:{type:p.type}},
        stops:stops.map(s=>s.name),
        stopDetails:{ departureStop:stop(0,stops[0]?.name || 'Fermata di salita'), arrivalStop:stop(-1,stops.at(-1)?.name || 'Fermata di discesa') }
      }};
    });
    return {duration:r.properties.totalTime+'s',legs:[{steps}],polyline:{geoJsonLinestring:{coordinates:r.steps.flatMap(s=>s.path?.points || [])}}};
  });
  const landingURL = data.properties?.landingURL;
  const kakaoLink = landingURL && /^https:\/\/map\.kakao\.com\/link\//.test(landingURL) ? landingURL : undefined;
  return {status:200,body:{routes, ...(kakaoLink ? { landingURL: kakaoLink } : {})}};
}
