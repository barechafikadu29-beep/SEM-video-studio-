'use strict';
const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({
  testDir: '.',
  testMatch: 'indexeddb-outbox.spec.cjs',
  timeout: 15000,
  use: { browserName: 'chromium', headless: true },
  webServer: {
    command: 'node browser-tests/server.cjs',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 10000
  }
});