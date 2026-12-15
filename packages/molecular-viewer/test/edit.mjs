import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function setupEdits(page, core, projectId, evidence) {
  const receipts = [];
  const fixtures = [];
  let refuse;
  await page.exposeFunction('actionPort', (id, input, options) => {
    assert.ok(['selection.save', 'annotation.create', 'measurement.create'].includes(id));
    assert.equal(input.projectId, projectId);
    if (refuse) {
      const error = { code: refuse, missing: refuse === 'UNRESOLVED_SELECTION' ? ['to.xyz'] : [] };
      fixtures.push({ id, error });
      return { error };
    }
    const result = core.operations.invoke(id, input, options);
    receipts.push(result);
    return result;
  });
  const cursor = () => core.events.read({ projectId, after: 0 }).cursor;
  const start = cursor();
  const wait = text => page.locator('#feedback').filter({ hasText: text }).waitFor({ timeout: 5000 });
  async function cancel(button) {
    const before = cursor();
    await page.click(button);
    await page.fill('#title', '未提交');
    await page.keyboard.press('Escape');
    await wait('已取消');
    assert.equal(cursor(), before);
  }
  async function submit(error, screenshot, shot) {
    const before = cursor();
    const name = await page.inputValue('#title');
    refuse = error;
    await page.click('#commit');
    await wait('已保留草稿');
    assert.equal(await page.inputValue('#title'), name);
    assert.equal(cursor(), before);
    await shot(error);
    refuse = undefined;
    await page.fill('#title', name + ' A');
    await page.press('#title', 'Enter');
    await wait('已保存');
    const { receipt, output } = receipts.at(-1);
    assert.equal(cursor(), before + 1);
    assert.ok((await page.textContent('#feedback')).includes(receipt.receiptId));
    const saved = core.artifacts.get({ projectId, ref: output.ref });
    const row = page.locator('[data-id="' + saved.id + '"]');
    await row.waitFor();
    assert.equal(saved.name, name + ' A');
    assert.ok((await row.textContent()).includes(saved.name));
    await shot(screenshot);
    await page.click('#clear');
    await row.click();
    await page.locator('output').filter({ hasText: 'Core 已核对' }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.anchor), saved.payload.anchor ?? saved.payload.from);
    console.log(saved.kind, receipt.receiptId, saved.payload.value ?? saved.payload.anchor.objectIds.length);
    return saved.payload;
  }
  return async shot => {
    await page.locator('#copies').getByRole('button', { name: '实例 1' }).click();
    await cancel('#saveSelection');
    await page.click('#saveSelection');
    await page.fill('#title', '血红素');
    const selected = await submit('PERMISSION_DENIED', 'selection', shot);
    await cancel('#annotate');
    await page.click('#annotate');
    await page.fill('#title', '配体标记');
    await page.fill('#note', '核对 HEM 143 的固定引用');
    const note = await submit('REVISION_CONFLICT', 'annotation', shot);
    assert.equal(note.text, '核对 HEM 143 的固定引用');
    assert.deepEqual(note.anchor, selected.anchor);
    await page.click('#reset');
    await page.selectOption('#representation', 'spacefill');
    await page.waitForFunction(() => !document.querySelector('#representation').disabled);
    await page.waitForTimeout(600);
    await cancel('#measure');
    assert.equal(await page.inputValue('#level'), 'residue');
    await page.click('#measure');
    await page.fill('#title', '两点距离');
    const canvas = page.locator('#view canvas');
    await canvas.click({ position: { x: 450, y: 350 } });
    await page.locator('#inputs').filter({ hasText: '第 2 个' }).waitFor({ timeout: 4000 });
    await canvas.click({ position: { x: 466, y: 350 } });
    await page.waitForFunction(() => !document.querySelector('#commit').disabled, undefined, { timeout: 4000 });
    const measurement = await submit('UNRESOLVED_SELECTION', 'measurement', shot);
    assert.equal(measurement.unit, 'angstrom');
    assert.ok(measurement.value > 0);
    const { assets } = core.artifacts.get({ projectId, ref: measurement.from.instance.structure });
    const index = core.assets.read({ projectId, assetId: assets[1].assetId });
    const { atoms } = JSON.parse(Buffer.from(index.base64, 'base64'));
    const coords = anchor => atoms.find(atom => atom.objectId === anchor.objectIds[0]).xyz;
    const a = coords(measurement.from);
    const b = coords(measurement.to);
    assert.ok(Math.abs(Math.hypot(...a.map((value, i) => value - b[i])) - measurement.value) <= 1e-5);
    assert.equal(await page.inputValue('#level'), 'residue');
    assert.equal(cursor(), start + 3);
    await page.click('#measure');
    await page.click('#toggle');
    assert.equal(await page.locator('canvas').count(), 0);
    assert.equal(await page.isVisible('#draft'), false);
    assert.equal(cursor(), start + 3);
    console.log('Refusal fixtures', fixtures, 'events', start, cursor());
    if (evidence) await writeFile(join(evidence, 'edit.json'), JSON.stringify({ receipts, fixtures, measurement }, null, 2));
  };
}
