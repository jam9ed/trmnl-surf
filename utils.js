// Tile coordinate math for slippy map tiles (OSM)
function latLonToTile(lat, lon, zoom) {
  const n = Math.pow(2, zoom);
  const x = Math.floor(((lon + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return { x, y };
}

// Get pixel offset within a tile for a given lat/lon
function latLonToPixelOffset(lat, lon, zoom) {
  const n = Math.pow(2, zoom);
  const xFloat = ((lon + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const yFloat =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;

  const tileX = Math.floor(xFloat);
  const tileY = Math.floor(yFloat);
  const pixelX = Math.round((xFloat - tileX) * 256);
  const pixelY = Math.round((yFloat - tileY) * 256);

  return { tileX, tileY, pixelX, pixelY };
}

// 16-point compass conversion
function degreesToCompass(deg) {
  const dirs = [
    'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
    'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW',
  ];
  const idx = Math.round(deg / 22.5) % 16;
  return dirs[idx];
}

function metersToFeet(m) {
  return m * 3.28084;
}

function kmhToKnots(kmh) {
  return kmh * 0.539957;
}

function celsiusToFahrenheit(c) {
  return c * 1.8 + 32;
}

module.exports = {
  latLonToTile,
  latLonToPixelOffset,
  degreesToCompass,
  metersToFeet,
  kmhToKnots,
  celsiusToFahrenheit,
};
