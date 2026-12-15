import { mount } from './host.js';

document.querySelector('#host').textContent = 'DOM 宿主 · 只读';
const dispose = mount(document.querySelector('#root'), async index => {
  const data = await window.authorizedResource(index);
  return {
    ...data, read: async () => Uint8Array.fromBase64(data.base64),
    resolve: anchor => window.resolveSelection(index, anchor),
    history: () => window.readHistory(index),
    close() {},
  };
});
document.querySelector('#unmount').onclick = dispose;
