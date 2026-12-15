'use strict';
const path = require('path');
const fs = require('fs');

process.env.NODE_ENV = process.env.NODE_ENV || 'production';
process.env.NODE_EXTRA_CA_CERTS = process.env.NODE_EXTRA_CA_CERTS || path.join(__dirname, 'cacert.pem');

// aapt does not package dotfiles, so the config ships as env.txt and is
// materialised as .env in the writable app files directory on first run.
try {
  const envPath = path.join(__dirname, '.env');
  const envTemplate = path.join(__dirname, 'env.txt');
  if (!fs.existsSync(envPath) && fs.existsSync(envTemplate)) {
    fs.writeFileSync(envPath, fs.readFileSync(envTemplate));
  }
} catch (e) { /* config is optional */ }

global.AbortController = global.AbortController || require('abort-controller');
global.fetch = require('node-fetch');
require('./server.js');
