import { expect, test as base } from '@playwright/test';

// every test fails on console errors and uncaught exceptions, csp violations show up there too
export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') {
          errors.push(message.text());
        }
      });
      page.on('pageerror', (error) => errors.push(error.message));

      await use(errors);

      expect(errors, 'console errors').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

// public start page on the bare domain, served next to the portal by serve.mjs
export const START_URL = 'http://127.0.0.1:4301';
