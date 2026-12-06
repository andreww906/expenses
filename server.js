'use strict';
const http = require('node:http');
const path = require('node:path');
const { createApp } = require('./lib/app');

const port = Number(process.env.PORT) || 3000;
const { handler } = createApp({
  dataDir: process.env.DATA_DIR || path.join(__dirname, 'data'),
  secureCookie: process.env.SECURE_COOKIE === '1',
});
http.createServer(handler).listen(port, () => console.log(`Spese in ascolto su http://localhost:${port}`));
