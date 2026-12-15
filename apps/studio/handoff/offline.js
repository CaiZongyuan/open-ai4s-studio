import { createViewer } from '@open-ai4s/molecular-viewer';
const { anchor, base64 } = window.packet;
const bytes = Uint8Array.fromBase64(base64);
const { instance, granularity, objectIds } = anchor;
const viewer = createViewer(document.querySelector('main'), { read: async () => bytes, emit() {} });
async function load() {
  await viewer.load({ ...instance.structure, sha256: instance.sha256, format: 'mmCIF', assemblyId: instance.assemblyId });
  const selected = viewer.select({ instanceId: instance.instanceId, granularity, objectIds });
  document.querySelector('output').textContent = instance.instanceId + ' · ' + selected.length + ' 个位置 · v' + instance.structure.revision;
  window.selected = selected;
}
window.addEventListener('pagehide', () => viewer.dispose(), { once: true });
load();
