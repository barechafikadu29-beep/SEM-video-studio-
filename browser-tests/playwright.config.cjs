'use strict';
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: '.',
  testMatch: 'indexeddb-outbox.spec.cjs',
  timeout: 20000,
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', headless: true } },
    { name: 'firefox', use: { browserName: 'firefox', headless: true } },
    { name: 'webkit', use: { browserName: 'webkit', headless: true } }
  ],
  webServer: {
    command: 'node server.cjs',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 10000
  }
});
