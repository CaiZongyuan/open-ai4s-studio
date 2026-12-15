import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function monitor(page, dir, cwd, manual, hostId) {
  const start = performance.now();
  const receiptFile = join(cwd, 'receipts.jsonl');
  let consumed = 0;
  await page.goto(pathToFileURL(join(import.meta.dirname, 'monitor.html')).href);
  await page.locator('strong').evaluate((el, name) => { el.textContent = name; }, hostId);
  await page.locator('header div').evaluate((el, mode) => { el.textContent = mode; },
    manual ? '现场手动审阅' : '自动化审阅演练 · 无真人参与');
  let pending = Promise.resolve();
  function log(stage, data) {
    const entry = { stage, data, at: new Date(), ms: Math.round(performance.now() - start) };
    appendFileSync(join(dir, 'timeline.jsonl'), JSON.stringify(entry) + '\n');
    console.log(stage, entry.ms);
    pending = pending.then(() => page.evaluate(({ stage, data, ms }) => {
      if (stage === 'Session') document.querySelector('output').textContent = data.model;
      const row = document.createElement('section');
      const time = document.createElement('time');
      time.textContent = (ms / 1000).toFixed(1) + ' s';
      const code = document.createElement('code');
      code.textContent = data?.receipt?.receiptId ?? (typeof data === 'string' ? data : JSON.stringify(data));
      row.append(time, stage, code);
      const main = document.querySelector('main');
      main.prepend(row);
      if (main.children.length > 12) main.lastElementChild.remove();
    }, entry));
  }
  function poll() {
    if (!existsSync(receiptFile)) return;
    const lines = readFileSync(receiptFile, 'utf8').split('\n');
    while (consumed < lines.length - 1) {
      const entry = JSON.parse(lines[consumed++]);
      log(entry.receipt?.operationId ?? 'Tool failure', entry);
    }
  }
  const timer = setInterval(poll, 150);
  return { log, poll, async close() { clearInterval(timer); poll(); await pending; } };
}
