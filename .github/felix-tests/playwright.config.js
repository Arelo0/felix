const { defineConfig } = require('@playwright/test');

const baseURL = 'http://127.0.0.1:4173';

module.exports = defineConfig({
  testDir: '.',
  use: {
    baseURL,
    browserName: 'chromium',
    launchOptions: { executablePath: process.env.FELIX_TEST_CHROMIUM },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'python3 -m http.server 4173 --bind 127.0.0.1 --directory ../..',
    url: baseURL,
  },
});
