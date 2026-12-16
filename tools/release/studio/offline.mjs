import assert from 'node:assert/strict';
import { chromium as driver } from 'playwright';

export const chromium = {
  async launch(options) {
    const browser = await driver.launch({ ...options, channel: 'chrome' });
    console.log('Chrome', browser.version());
    const outside = new Set();
    return {
      async newPage(settings) {
        const page = await browser.newPage({ ...settings, serviceWorkers: 'block' });
        await page.context().route('**/*', route => {
          const url = new URL(route.request().url());
          if (url.protocol === 'http:' && url.hostname === '127.0.0.1') return route.continue();
          if (url.protocol === 'data:' || url.protocol === 'blob:') return route.continue();
          outside.add(url.origin);
          return route.abort();
        });
        return page;
      },
      async close() {
        await browser.close();
        assert.deepEqual([...outside], []);
        console.log('Cold contexts, external HTTP requests', outside.size);
      },
    };
  },
};
