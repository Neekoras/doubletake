import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4387';

export default defineConfig({
  testDir: './tests',
  workers: 1,
  timeout: 45_000,
  globalTimeout: 360_000,
  use: { baseURL, trace: 'retain-on-failure', reducedMotion: 'reduce' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: { args: ['--enable-unsafe-swiftshader'] } } },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
    { name: 'mobile', use: devices['Pixel 7'] },
  ],
  webServer: {
    command: 'python3 -m http.server 4387 --bind 127.0.0.1 --directory site',
    url: baseURL,
  },
});
