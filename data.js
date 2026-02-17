const { metersToFeet, kmhToKnots, celsiusToFahrenheit, degreesToCompass } = require('./utils');

let cache = null;
let cacheTime = 0;
const CACHE_TTL = 10 * 60 * 1000; // 10 minutes

async function fetchMarineData(lat, lon) {
  const params = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    current: 'swell_wave_height,swell_wave_period,swell_wave_direction,wave_height,wave_period,sea_surface_temperature',
    timezone: 'auto',
  });
  const url = `https://marine-api.open-meteo.com/v1/marine?${params}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Marine API: ${res.status}`);
  return res.json();
}

async function fetchWindData(lat, lon) {
  const params = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    current: 'wind_speed_10m,wind_direction_10m,wind_gusts_10m',
    timezone: 'auto',
  });
  const url = `https://api.open-meteo.com/v1/forecast?${params}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Wind API: ${res.status}`);
  return res.json();
}

function parseTideTime(tStr) {
  // "2026-02-16 06:35" → hours as float (6.583)
  const parts = tStr.split(' ');
  if (parts.length < 2) return 0;
  const [h, m] = parts[1].split(':').map(Number);
  return h + m / 60;
}

function interpolateTideCurve(hilo) {
  // Generate smooth curve from hi/lo points using cosine interpolation
  // Filter to today's points only (hours 0-24)
  const todayStr = hilo[0]?.t?.split(' ')[0];
  const points = hilo
    .map(p => ({ hours: parseTideTime(p.t), v: p.v, date: p.t.split(' ')[0] }))
    .filter(p => p.date === todayStr || p.hours <= 24);

  if (points.length < 2) return [];

  const curve = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const t0 = p0.date === todayStr ? p0.hours : p0.hours + 24;
    const t1 = p1.date === todayStr ? p1.hours : p1.hours + 24;
    // Generate points every 15 minutes between hi/lo
    const steps = Math.max(1, Math.round((t1 - t0) * 4));
    for (let s = 0; s <= steps; s++) {
      const frac = s / steps;
      const t = t0 + frac * (t1 - t0);
      if (t > 24) break;
      // Cosine interpolation for natural tide shape
      const cosFrac = (1 - Math.cos(frac * Math.PI)) / 2;
      const v = p0.v + cosFrac * (p1.v - p0.v);
      curve.push({ t, v });
    }
  }
  return curve;
}

async function fetchTideData(station) {
  const today = new Date();
  const dateStr = today.toISOString().slice(0, 10).replace(/-/g, '');
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toISOString().slice(0, 10).replace(/-/g, '');

  const base = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter';
  const common = `station=${station}&product=predictions&datum=mllw&units=english&time_zone=lst_ldt&format=json&application=trmnl-surf`;

  const res = await fetch(`${base}?${common}&begin_date=${dateStr}&end_date=${tomorrowStr}&interval=hilo`);
  if (!res.ok) throw new Error(`Tide API: ${res.status}`);
  const data = await res.json();

  const hilo = (data.predictions || []).map(p => ({
    t: p.t,
    v: parseFloat(p.v),
    type: p.type,
  }));

  const curve = interpolateTideCurve(hilo);

  return { hilo, curve };
}

async function fetchSunData(lat, lon) {
  const url = `https://api.sunrise-sunset.org/json?lat=${lat}&lng=${lon}&formatted=0`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Sun API: ${res.status}`);
  return res.json();
}

function formatSunTime(isoString, timezone) {
  const date = new Date(isoString);
  return date.toLocaleTimeString('en-US', {
    timeZone: timezone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).replace(' AM', 'a').replace(' PM', 'p');
}

async function fetchAllData(lat, lon, timezone, tideStation) {
  const now = Date.now();
  if (cache && now - cacheTime < CACHE_TTL) {
    return cache;
  }

  const [marine, wind, sun, tide] = await Promise.all([
    fetchMarineData(lat, lon),
    fetchWindData(lat, lon),
    fetchSunData(lat, lon),
    fetchTideData(tideStation),
  ]);

  const mc = marine.current;
  const wc = wind.current;
  const sc = sun.results;

  const data = {
    swell: {
      height: metersToFeet(mc.swell_wave_height || 0),
      period: mc.swell_wave_period || 0,
      direction: mc.swell_wave_direction || 0,
      compass: degreesToCompass(mc.swell_wave_direction || 0),
    },
    waves: {
      height: metersToFeet(mc.wave_height || 0),
      period: mc.wave_period || 0,
    },
    wind: {
      speed: kmhToKnots(wc.wind_speed_10m || 0),
      gusts: kmhToKnots(wc.wind_gusts_10m || 0),
      direction: wc.wind_direction_10m || 0,
      compass: degreesToCompass(wc.wind_direction_10m || 0),
    },
    water: {
      temp: celsiusToFahrenheit(mc.sea_surface_temperature || 0),
    },
    sun: {
      sunrise: formatSunTime(sc.sunrise, timezone),
      sunset: formatSunTime(sc.sunset, timezone),
    },
    tide,
  };

  cache = data;
  cacheTime = now;
  return data;
}

module.exports = { fetchAllData };
