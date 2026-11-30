import { getWmoCondition, type DailyForecastDay, type HourlyForecastItem, type LiveWeatherData, type WeatherLocation } from './weatherData';

type WttrHour = Record<string, string>;
type WttrDay = { date: string; maxtempC: string; mintempC: string; hourly?: WttrHour[] };
type WttrJson = { current_condition?: Array<Record<string, string>>; weather?: WttrDay[] };

const DAYS = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
const MONTHS = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
const number = (value: unknown, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;

/** WorldWeatherOnline codes in wttr.in are not WMO codes. */
export function wttrToWmo(code: unknown): number {
  const value = number(code, -1);
  if (value === 113) return 0;
  if (value === 116) return 2;
  if ([119, 122].includes(value)) return 3;
  if ([143, 248, 260].includes(value)) return 45;
  if ([200, 386, 389, 392, 395].includes(value)) return 95;
  if ([179, 227, 230, 323, 326, 329, 332, 335, 338, 368, 371].includes(value)) return 71;
  if ([182, 185, 311, 314, 317, 320, 350, 362, 365, 374, 377].includes(value)) return 77;
  if ([176, 263, 266, 281, 284, 293, 296, 353].includes(value)) return 51;
  if ([299, 302, 305, 308, 356, 359].includes(value)) return 63;
  return 100;
}

export function parseWttrWeather(raw: unknown, location: WeatherLocation): LiveWeatherData {
  const data = (raw && typeof raw === 'object' && 'data' in raw ? (raw as { data: unknown }).data : raw) as WttrJson;
  const observed = data?.current_condition?.[0];
  const days = data?.weather;
  if (!observed || !days?.length || !Number.isFinite(Number(observed.temp_C)) ||
      days.some((day) => !/^\d{4}-\d{2}-\d{2}$/.test(day.date) ||
        !Number.isFinite(Number(day.maxtempC)) || !Number.isFinite(Number(day.mintempC)))) {
    throw new Error('Previsioni di riserva incomplete.');
  }

  const timeZone = location.id === 'beijing' ? 'Asia/Shanghai' : 'Asia/Seoul';
  const localNow = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()).replace(' ', 'T');
  const hourNow = Number(localNow.slice(11, 13));
  const currentCode = wttrToWmo(observed.weatherCode);
  const isDay = hourNow >= 7 && hourNow < 19 ? 1 : 0;

  const daily: DailyForecastDay[] = days.slice(0, 7).map((day, index) => {
    const date = new Date(`${day.date}T12:00:00`);
    const hours = day.hourly ?? [];
    const code = wttrToWmo(hours[Math.min(4, hours.length - 1)]?.weatherCode ?? observed.weatherCode);
    const rainChance = Math.max(0, ...hours.map((h) => number(h.chanceofrain)), ...hours.map((h) => number(h.chanceofsnow)));
    const rainMm = hours.reduce((sum, h) => sum + number(h.precipMM), 0);
    return {
      date: day.date,
      dayNameIt: index === 0 ? 'Oggi' : index === 1 ? 'Domani' : DAYS[date.getDay()],
      dayNumber: date.getDate(), monthNameIt: MONTHS[date.getMonth()],
      weatherCode: code, tempMaxC: Math.round(number(day.maxtempC)), tempMinC: Math.round(number(day.mintempC)),
      apparentTempMaxC: Math.round(number(day.maxtempC)), apparentTempMinC: Math.round(number(day.mintempC)),
      precipitationProbability: rainChance, precipitationMm: Math.round(rainMm * 10) / 10,
      windSpeedMaxKmH: Math.max(0, ...hours.map((h) => number(h.windspeedKmph))),
      uvIndexMax: Math.max(0, ...hours.map((h) => number(h.uvIndex))), condition: getWmoCondition(code)
    };
  });

  const allHours: HourlyForecastItem[] = days.flatMap((day) => (day.hourly ?? [])
    .filter((h) => h.tempC !== '' && Number.isFinite(Number(h.tempC)))
    .map((h) => {
    const hour = Math.floor(number(h.time) / 100);
    const time = `${day.date}T${String(hour).padStart(2, '0')}:00`;
    return {
      time, hourStr: `${hour}:00`, temperatureC: Math.round(number(h.tempC)),
      weatherCode: wttrToWmo(h.weatherCode), isDay: hour >= 7 && hour < 19 ? 1 : 0,
      precipitationProbability: Math.max(number(h.chanceofrain), number(h.chanceofsnow)),
      windSpeedKmH: Math.round(number(h.windspeedKmph))
    };
  }));
  const nextHours = allHours.filter((h) => h.time >= localNow.slice(0, 13)).slice(0, 8);
  return {
    location, fetchedAt: new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
    current: {
      time: localNow, temperatureC: Math.round(number(observed.temp_C)),
      apparentTemperatureC: Math.round(number(observed.FeelsLikeC, number(observed.temp_C))),
      relativeHumidity: Math.round(number(observed.humidity)),
      windSpeedKmH: Math.round(number(observed.windspeedKmph)),
      precipitationMm: number(observed.precipMM), weatherCode: currentCode, isDay,
      condition: getWmoCondition(currentCode, isDay)
    },
    daily, hourly: nextHours, hourlyStepHours: 3, source: 'wttr.in'
  };
}
