const express = require('express');
const path = require('path');
const crypto = require('crypto');
const config = require('./config');
const { fetchAllData } = require('./data');
const { renderDisplay } = require('./renderer');

const app = express();

// CORS - needed for file:// simulator origin
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// In-memory image store
const images = new Map();

async function generateImage() {
  const data = await fetchAllData(config.lat, config.lng, config.timezone, config.tideStation);
  const png = await renderDisplay(data, config);
  const filename = `surf-${Date.now()}.png`;
  images.set(filename, png);
  // Keep only last 5 images
  const keys = [...images.keys()];
  while (keys.length > 5) {
    images.delete(keys.shift());
  }
  return filename;
}

// BYOS Setup endpoint
app.get('/api/setup', (req, res) => {
  res.json({
    api_key: 'surf-conditions-local',
    friendly_id: 'trmnl-surf',
    image_url: `http://localhost:${config.port}/images/splash.png`,
    filename: 'splash.png',
  });
});

// BYOS Display endpoint
app.get('/api/display', async (req, res) => {
  try {
    const filename = await generateImage();
    res.json({
      status: 0,
      image_url: `http://localhost:${config.port}/images/${filename}`,
      filename,
      refresh_rate: 900, // 15 minutes
    });
  } catch (err) {
    console.error('Error generating display:', err);
    res.status(500).json({ status: 1, error: err.message });
  }
});

// Serve generated images
app.get('/images/:filename', (req, res) => {
  const buf = images.get(req.params.filename);
  if (!buf) return res.status(404).send('Not found');
  res.set('Content-Type', 'image/png');
  res.send(buf);
});

// Preview endpoint - view directly in browser
app.get('/preview', async (req, res) => {
  try {
    const filename = await generateImage();
    const buf = images.get(filename);
    res.set('Content-Type', 'image/png');
    res.send(buf);
  } catch (err) {
    console.error('Error generating preview:', err);
    res.status(500).send(`Error: ${err.message}`);
  }
});

app.listen(config.port, () => {
  console.log(`TRMNL Surf server running at http://localhost:${config.port}`);
  console.log(`Preview: http://localhost:${config.port}/preview`);
  console.log(`Spot: ${config.label} (${config.lat}, ${config.lng})`);
});
