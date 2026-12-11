import { defineConfig, devices } from '@playwright/test';

const ci = !!process.env.CI;

// backend in the dev profile (fixed dev user, H2 instead of MariaDB), frontend as production build
// behind serve.mjs; locally an already running backend or serve.mjs is reused; ci compiles the
// backend and builds the frontend in steps of their own, so a build error isn't a start timeout
export default defineConfig({
  testDir: './tests',
  // one worker: every test is the same dev user with one shopping list and one calorie diary
  workers: 1,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4300',
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // no service worker answers instead of serve.mjs, the tests see the network
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      command: 'mvn -B -ntp -q spring-boot:run -Dspring-boot.run.profiles=dev',
      cwd: '../backend',
      url: 'http://127.0.0.1:8081/api/me',
      timeout: 180_000,
      reuseExistingServer: !ci,
      // spring boot logs to stdout, in ci it shows why the backend didn't start
      stdout: ci ? 'pipe' : 'ignore',
      stderr: 'pipe',
    },
    {
      command: ci ? 'node serve.mjs' : 'npm run build --prefix ../frontend && node serve.mjs',
      url: 'http://127.0.0.1:4301',
      timeout: 180_000,
      reuseExistingServer: !ci,
    },
  ],
});
