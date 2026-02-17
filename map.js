const { createCanvas, loadImage } = require('@napi-rs/canvas');

const WIDTH = 800;
const HEIGHT = 480;

let mapCache = null;
let mapCacheTime = 0;
const MAP_CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

const NOAA_EXPORT = 'https://gis.charttools.noaa.gov/arcgis/rest/services/MCS/NOAAChartDisplay/MapServer/exts/MaritimeChartService/MapServer/export';

// Convert lat/lon to Web Mercator (EPSG:3857) coordinates
function toWebMercator(lat, lon) {
  const x = lon * 20037508.34 / 180;
  const latRad = lat * Math.PI / 180;
  const y = (Math.log(Math.tan(Math.PI / 4 + latRad / 2)) / Math.PI) * 20037508.34;
  return { x, y };
}

async function renderMap(lat, lon, zoom) {
  const now = Date.now();
  if (mapCache && now - mapCacheTime < MAP_CACHE_TTL) {
    return mapCache;
  }

  // Calculate bounding box in degrees, sized for our viewport at the given zoom
  // At zoom 13, ~0.044 degrees/tile. We want 800x480 px worth of coverage.
  const degreesPerPixel = 360 / (256 * Math.pow(2, zoom));
  const lngSpan = degreesPerPixel * WIDTH;
  const latSpan = degreesPerPixel * HEIGHT;

  const minLon = lon - lngSpan / 2;
  const maxLon = lon + lngSpan / 2;
  const minLat = lat - latSpan / 2;
  const maxLat = lat + latSpan / 2;

  // Convert bbox to Web Mercator for the export request
  const bl = toWebMercator(minLat, minLon);
  const tr = toWebMercator(maxLat, maxLon);
  const bbox = `${bl.x},${bl.y},${tr.x},${tr.y}`;

  const params = new URLSearchParams({
    bbox,
    size: `${WIDTH},${HEIGHT}`,
    format: 'png',
    f: 'image',
    bboxSR: '3857',
    imageSR: '3857',
  });

  const url = `${NOAA_EXPORT}?${params}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'trmnl-surf/1.0 (surf conditions display)' },
  });

  if (!res.ok) throw new Error(`NOAA chart: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const img = await loadImage(buf);

  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, WIDTH, HEIGHT);

  // Convert to grayscale, lighten slightly for text readability
  const imageData = ctx.getImageData(0, 0, WIDTH, HEIGHT);
  const d = imageData.data;
  for (let i = 0; i < d.length; i += 4) {
    const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const lightened = Math.min(255, gray + (255 - gray) * 0.12);
    d[i] = d[i + 1] = d[i + 2] = lightened;
  }
  ctx.putImageData(imageData, 0, 0);

  const buffer = canvas.toBuffer('image/png');
  mapCache = buffer;
  mapCacheTime = now;
  return buffer;
}

module.exports = { renderMap };
