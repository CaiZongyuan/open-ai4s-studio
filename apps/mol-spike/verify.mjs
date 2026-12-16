import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { loadStructure } from '@open-ai4s/identity';
import { serve } from './serve.mjs';

const evidence = process.argv[2];
const inputs = await readFile('../../examples/fixtures/data/1HHO.cif');
const checks = [];

// Choose a visible polymer atom on the requested copy. Real mouse clicks follow this preflight.
async function findPoint(page, operator) {
  return page.evaluate(operator => {
    const canvas = window.viewer.plugin.canvas3d;
    const rect = document.querySelector('#viewport canvas').getBoundingClientRect();
    for (let y = 0.28; y < 0.73; y += 0.04) {
      for (let x = 0.3; x < 0.71; x += 0.03) {
        const px = Math.round(rect.width * x);
        const py = Math.round(rect.height * y);
        const hit = canvas.identify([px, py]);
        if (!hit) continue;
        const { loci } = canvas.getLoci(hit.id);
        if (loci.kind !== 'element-loci') continue;
        const { unit, element } = window.viewer.getFirstLocation(loci);
        if (unit.conformation.operator.assembly.operList[0] !== operator) continue;
        const record = String(unit.model.atomicConformation.atomId.value(element));
        if (Number(record) >= 1070 && Number(record) <= 2192) return { x: rect.left + px, y: rect.top + py, record };
      }
    }
    throw new Error('No visible atom on operator ' + operator);
  }, operator);
}

async function verify(page, url) {
  await page.addInitScript(() => {
    window.addEventListener('viewer-ready', event => {
      window.viewer = event.detail;
      window.viewer.plugin.canvas3d.interaction.click.subscribe(click => { window.clicked = click; });
    });
    window.addEventListener('selection', event => { window.result = event.detail; });
  });
  await page.goto(url);
  await page.waitForFunction(() => window.viewer);
  assert.equal(await page.evaluate(() => window.viewer.structure.elementCount), 4792);
  const lengths = await page.evaluate(() => window.viewer.structure.models[0].sequence.sequences.map(s => s.sequence.length));
  assert.deepEqual(lengths, [141, 146]);
  console.log('Polymer sequence lengths', lengths);
  for (const operatorId of ['1', '2']) {
    const index = await loadStructure(inputs, {
      format: 'mmCIF', structure: { id: '1HHO', revision: 1 }, assemblyId: '1', operatorId,
    });
    const point = await findPoint(page, operatorId);
    const target = index.findAtom({ atomRecordId: point.record });
    assert.equal(target.labelAsymId, 'B');
    for (const level of ['atom', 'residue', 'chain']) {
      await page.selectOption('#level', level);
      const expected = index.atoms.filter(atom => {
        if (level === 'atom') return atom.objectId === target.objectId;
        if (atom.labelAsymId !== target.labelAsymId) return false;
        return level === 'chain' || atom.labelSeqId === target.labelSeqId;
      });
      const anchor = index.anchor(expected.map(atom => atom.objectId).sort(), level);
      await page.evaluate(() => { window.result = undefined; });
      await page.mouse.click(point.x, point.y);
      await page.waitForFunction(() => window.result, undefined, { timeout: 4000 });
      const result = await page.evaluate(() => window.result);
      assert.deepEqual(result.anchor, anchor);
      assert.deepEqual(result.echo, anchor);
      console.log(operatorId, level, point, expected.length, 'matched');
      checks.push({ operatorId, level, point, expected: anchor, ...result });
      if (evidence) {
        await page.waitForTimeout(1200);
        await page.screenshot({ path: join(evidence, operatorId + '-' + level + '.png') });
      }
    }
  }
  const last = checks.at(-1).expected;
  assert.equal(last.objectIds.length, 1123);
  const firstCopy = new Set(checks[2].expected.objectIds);
  assert.ok(last.objectIds.every(id => !firstCopy.has(id)));
  const before = await page.textContent('#projectionName');
  await page.evaluate(() => { window.result = undefined; });
  await page.click('#projection');
  assert.notEqual(await page.textContent('#projectionName'), before);
  assert.deepEqual(await page.evaluate(() => window.result.echo), last);
  if (evidence) await page.waitForTimeout(1200);
  await page.reload();
  await page.waitForFunction(() => window.viewer);
  assert.deepEqual(await page.evaluate(() => window.result.echo), last);
  console.log('Projection and page reload matched');
  if (evidence) await page.waitForTimeout(1200);
  const point = await findPoint(page, '1');
  await page.mouse.click(point.x, point.y);
  await page.waitForFunction(() => window.clicked);
  await page.evaluate(() => {
    window.old = window.viewer;
    window.previousClick = window.clicked;
    window.gl = document.querySelector('#viewport canvas').getContext('webgl2');
    window.result = undefined;
  });
  await page.selectOption('#level', 'chain');
  const second = await findPoint(page, '2');
  await page.mouse.click(second.x, second.y);
  await page.waitForFunction(() => window.result);
  assert.deepEqual(await page.evaluate(() => window.result.echo), last);
  await page.click('#mount');
  assert.equal(await page.locator('#viewport canvas').count(), 0);
  await page.waitForFunction(() => window.gl.isContextLost());
  await page.evaluate(() => { window.result = undefined; });
  if (evidence) await page.waitForTimeout(1000);
  await page.click('#mount');
  await page.waitForFunction(() => window.viewer !== window.old);
  assert.deepEqual(await page.evaluate(() => window.result.echo), last);
  const stale = await page.evaluate(() => {
    window.result = undefined;
    window.old.plugin.canvas3d.interaction.click.next(window.previousClick);
    return { event: Boolean(window.result), saved: JSON.parse(sessionStorage.getItem('selection')) };
  });
  assert.deepEqual(stale, { event: false, saved: last });
  console.log('WebGL context lost, late click ignored');
  const errors = await page.evaluate(anchor => {
    const failures = [];
    for (const change of [{ operatorId: undefined }, { operatorId: '3' }]) {
      try { window.viewer.select({ ...anchor, instance: { ...anchor.instance, ...change } }); }
      catch (error) { failures.push(error.message); }
    }
    try { window.old.select(anchor); } catch (error) { failures.push(error.message); }
    return failures;
  }, last);
  assert.deepEqual(errors, ['AMBIGUOUS_OPERATOR', 'UNREPRESENTABLE', 'VIEWER_DISPOSED']);
  console.log('Remount and rejections', errors);
  if (evidence) await writeFile(join(evidence, 'checks.json'), JSON.stringify({ lengths, checks, stale, errors }));
}

if (evidence) await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const { server, url } = await serve();
try {
  const viewport = { width: 1920, height: 1080 };
  const page = await browser.newPage({ viewport, recordVideo: evidence ? { dir: evidence, size: viewport } : undefined });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  console.log('Chromium', browser.version());
  await verify(page, url);
  assert.deepEqual(pageErrors, []);
  await page.close();
} finally {
  await browser.close();
  server.close();
}
