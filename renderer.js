const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { renderMap } = require('./map');

const WIDTH = 800;
const HEIGHT = 480;

function drawFrostedRect(ctx, x, y, w, h, radius) {
  radius = radius || 6;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.2)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function drawArrow(ctx, cx, cy, angleDeg, size) {
  const angle = ((angleDeg - 90) * Math.PI) / 180;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.5, -size * 0.5);
  ctx.lineTo(-size * 0.3, 0);
  ctx.lineTo(-size * 0.5, size * 0.5);
  ctx.closePath();
  ctx.fillStyle = '#333333';
  ctx.fill();
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function drawLocationPin(ctx, cx, cy) {
  ctx.save();
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.arc(cx, cy - 12, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - 8, cy - 12);
  ctx.lineTo(cx, cy + 4);
  ctx.lineTo(cx + 8, cy - 12);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(cx, cy - 12, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function formatTideTime(timeStr) {
  // "2026-02-16 11:30" → "11:30a"
  const parts = timeStr.split(' ');
  if (parts.length < 2) return timeStr;
  const [hStr, mStr] = parts[1].split(':');
  let h = parseInt(hStr, 10);
  const ampm = h >= 12 ? 'p' : 'a';
  if (h === 0) h = 12;
  else if (h > 12) h -= 12;
  return `${h}:${mStr}${ampm}`;
}

function drawTidePanel(ctx, tide, x, y, w, h) {
  if (!tide.curve || tide.curve.length === 0) return;

  drawFrostedRect(ctx, x, y, w, h, 6);

  // Label
  ctx.fillStyle = '#555555';
  ctx.font = 'bold 11px sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText('TIDE', x + 10, y + 6);

  const pad = { top: 20, bottom: 8, left: 6, right: 6 };
  const chartX = x + pad.left;
  const chartY = y + pad.top;
  const chartW = w - pad.left - pad.right;
  const chartH = h - pad.top - pad.bottom;

  // Data range
  const values = tide.curve.map(p => p.v);
  const minV = Math.min(...values);
  const maxV = Math.max(...values);
  const range = maxV - minV || 1;

  // Map curve to pixels
  const points = tide.curve.map(p => ({
    px: chartX + (p.t / 24) * chartW,
    py: chartY + chartH - ((p.v - minV) / range) * chartH,
  }));

  // Filled area
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(points[0].px, chartY + chartH);
  for (const pt of points) ctx.lineTo(pt.px, pt.py);
  ctx.lineTo(points[points.length - 1].px, chartY + chartH);
  ctx.closePath();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
  ctx.fill();

  // Curve line
  ctx.beginPath();
  ctx.moveTo(points[0].px, points[0].py);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].px, points[i].py);
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  // Current time marker
  const now = new Date();
  const nowHours = now.getHours() + now.getMinutes() / 60;
  const nowX = chartX + (nowHours / 24) * chartW;
  ctx.save();
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 2]);
  ctx.beginPath();
  ctx.moveTo(nowX, chartY);
  ctx.lineTo(nowX, chartY + chartH);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Hi/Lo labels (today only, compact)
  const todayStr = tide.hilo[0]?.t?.split(' ')[0];
  ctx.font = 'bold 9px sans-serif';
  ctx.fillStyle = '#000000';
  for (const hl of tide.hilo) {
    if (!hl.t.startsWith(todayStr)) continue;
    const parts = hl.t.split(' ');
    if (parts.length < 2) continue;
    const [hh, mm] = parts[1].split(':').map(Number);
    const hlHours = hh + mm / 60;
    const hlX = chartX + (hlHours / 24) * chartW;
    const hlY = chartY + chartH - ((hl.v - minV) / range) * chartH;

    const label = `${hl.type === 'H' ? 'H' : 'L'}${hl.v.toFixed(1)}'`;
    // Clamp label x so it doesn't overflow
    const labelW = ctx.measureText(label).width;
    let lx = hlX - labelW / 2;
    lx = Math.max(chartX, Math.min(lx, chartX + chartW - labelW));

    if (hl.type === 'H') {
      ctx.textBaseline = 'bottom';
      ctx.fillText(label, lx, hlY - 3);
    } else {
      ctx.textBaseline = 'top';
      ctx.fillText(label, lx, hlY + 3);
    }

    ctx.beginPath();
    ctx.arc(hlX, hlY, 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

async function renderDisplay(data, config) {
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');

  // 1. Full-bleed map background
  const mapBuf = await renderMap(config.lat, config.lng, config.mapZoom);
  const mapImg = await loadImage(mapBuf);
  ctx.drawImage(mapImg, 0, 0, WIDTH, HEIGHT);

  // 2. Location pin — offset right since left side has data panels
  drawLocationPin(ctx, WIDTH * 0.62, HEIGHT / 2 - 10);

  // 3. Top: location label (frosted) + sunrise/sunset (frosted)
  ctx.textBaseline = 'top';

  // Location label
  ctx.font = 'bold 18px sans-serif';
  const labelW = ctx.measureText(config.label).width;
  drawFrostedRect(ctx, 6, 6, labelW + 16, 28, 5);
  ctx.fillStyle = '#000000';
  ctx.fillText(config.label, 14, 10);

  // Sun times
  const sunText = `${data.sun.sunrise} / ${data.sun.sunset}`;
  ctx.font = '14px sans-serif';
  const sunW = ctx.measureText(sunText).width;
  drawFrostedRect(ctx, WIDTH - sunW - 22, 6, sunW + 16, 26, 5);
  ctx.fillStyle = '#000000';
  ctx.fillText(sunText, WIDTH - sunW - 14, 10);

  // 4. Left side — four rows: SWELL, WIND, WATER, TIDE
  const panelW = 200;
  const panelGap = 5;
  const topPad = 38;
  const numRows = 4;
  const panelH = Math.floor((HEIGHT - topPad - panelGap * (numRows + 1)) / numRows);
  const px = 6;

  // --- SWELL ---
  let py = topPad + panelGap;
  drawFrostedRect(ctx, px, py, panelW, panelH, 6);
  let tx = px + 10;
  let ty = py + 6;

  ctx.font = 'bold 11px sans-serif';
  ctx.fillStyle = '#555555';
  ctx.textBaseline = 'top';
  ctx.fillText('SWELL', tx, ty);
  ty += 16;

  ctx.font = 'bold 26px sans-serif';
  ctx.fillStyle = '#000000';
  ctx.fillText(`${data.swell.height.toFixed(1)} ft`, tx, ty);
  ty += 30;

  ctx.font = '13px sans-serif';
  ctx.fillText(`${data.swell.period.toFixed(1)}s  ${data.swell.compass}`, tx, ty);

  drawArrow(ctx, px + panelW - 28, py + panelH - 24, data.swell.direction, 12);

  // --- WIND ---
  py += panelH + panelGap;
  drawFrostedRect(ctx, px, py, panelW, panelH, 6);
  tx = px + 10;
  ty = py + 6;

  ctx.font = 'bold 11px sans-serif';
  ctx.fillStyle = '#555555';
  ctx.fillText('WIND', tx, ty);
  ty += 16;

  ctx.font = 'bold 26px sans-serif';
  ctx.fillStyle = '#000000';
  ctx.fillText(`${Math.round(data.wind.speed)} kts`, tx, ty);
  ty += 30;

  ctx.font = '13px sans-serif';
  ctx.fillText(`gusts ${Math.round(data.wind.gusts)}  ${data.wind.compass}`, tx, ty);

  drawArrow(ctx, px + panelW - 28, py + panelH - 24, data.wind.direction, 12);

  // --- WATER ---
  py += panelH + panelGap;
  drawFrostedRect(ctx, px, py, panelW, panelH, 6);
  tx = px + 10;
  ty = py + 6;

  ctx.font = 'bold 11px sans-serif';
  ctx.fillStyle = '#555555';
  ctx.fillText('WATER', tx, ty);
  ty += 16;

  ctx.font = 'bold 26px sans-serif';
  ctx.fillStyle = '#000000';
  ctx.fillText(`${Math.round(data.water.temp)}\u00B0F`, tx, ty);
  ty += 30;

  ctx.font = '13px sans-serif';
  ctx.fillText(`${data.waves.height.toFixed(1)} ft  ${data.waves.period.toFixed(1)}s`, tx, ty);

  // --- TIDE ---
  py += panelH + panelGap;
  drawTidePanel(ctx, data.tide, px, py, panelW, panelH);

  return canvas.toBuffer('image/png');
}

module.exports = { renderDisplay };
