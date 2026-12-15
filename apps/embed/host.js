import { createViewer } from '@open-ai4s/molecular-viewer';

export function mount(root, open) {
  const $ = selector => root.querySelector(selector);
  let session;
  let generation = 0;
  const projects = document.querySelector('select');
  function release() {
    generation++;
    session?.dispose();
    session = undefined;
    root.replaceChildren();
  }
  async function activate() {
    release();
    const token = generation;
    const current = () => token === generation;
    root.append(document.querySelector('template').content.cloneNode(true));
    const status = $('output');
    status.textContent = '正在载入…';
    $('main').inert = true;
    try {
      const port = await open(projects.selectedIndex);
      if (!current()) return port.close();
      const { source, instance, parserVersion, heme } = port;
      let selected;
      let form;
      let pickId = 0;
      let listId = 0;
      const report = error => { if (current()) status.textContent = error.message; };
      const viewer = createViewer($('#view'), {
        read: port.read,
        emit(event) {
          if (event.type === 'selection') select(event.objectIds, event.granularity).catch(report);
          if (event.type === 'error') status.textContent = event.code;
        },
      });
      session = { dispose() { viewer.dispose(); port.close(); } };
      async function select(objectIds, granularity) {
        const latest = ++pickId;
        if (form) form.querySelector('button').disabled = true;
        selected = undefined;
        const anchor = { kind: 'molecular-object', instance, parserVersion, granularity, objectIds };
        const resolved = await port.resolve(anchor);
        if (!current() || latest !== pickId) return;
        const ids = viewer.select({ instanceId: instance.instanceId, objectIds: resolved.objectIds, granularity });
        selected = resolved;
        $('#selection').textContent = instance.instanceId + ' · ' + ids.length + ' 个原子位置';
        $('code').textContent = ids[0];
        if (form) form.querySelector('button').disabled = false;
      }
      async function refresh() {
        const latest = ++listId;
        const notes = await port.history();
        if (!current() || latest !== listId) return;
        $('#notes').replaceChildren(...notes.map(item => {
          const button = document.createElement('button');
          button.dataset.id = item.id;
          button.textContent = item.payload.text + ' · v' + item.revision;
          button.onclick = () => select(item.payload.anchor.objectIds, item.payload.anchor.granularity).catch(report);
          return button;
        }));
      }
      if (port.commit) {
        form = document.createElement('form');
        form.innerHTML = '<label>标注内容<input required></label><button type="submit" disabled>保存标注</button>';
        status.before(form);
        let previous;
        let key;
        form.onsubmit = async event => {
          event.preventDefault();
          const text = $('input').value.trim();
          if (!text || !selected) return;
          const draft = { name: text, label: '结构标注', text, anchor: selected };
          const input = JSON.stringify(draft);
          if (previous !== input) key = crypto.randomUUID();
          previous = input;
          form.inert = true;
          delete status.dataset.receipt;
          delete status.dataset.id;
          status.textContent = '等待 Core 确认…';
          try {
            const result = await port.commit(draft, key);
            if (!current()) return;
            const { ref } = result.output;
            if (!result.receipt.resultRefs.some(r => r.id === ref.id && r.revision === ref.revision)) {
              throw new Error('回执未确认当前修订');
            }
            status.dataset.receipt = result.receipt.receiptId;
            status.dataset.id = ref.id;
            status.textContent = '已保存 · v' + ref.revision + ' · 回执 ' + result.receipt.receiptId;
            previous = undefined;
            $('input').value = '';
            await refresh();
          } catch (error) {
            if (current()) status.textContent = error.code === 'PERMISSION_DENIED' ? '写入权限已撤回，草稿已保留' : error.message;
          } finally { form.inert = false; }
        };
      }
      $('#heme').onclick = () => select(heme, 'residue').catch(report);
      $('#reset').onclick = () => viewer.reset();
      $('#refresh').onclick = () => refresh().catch(report);
      await viewer.load(source);
      if (!current()) return;
      await refresh();
      if (!current()) return;
      status.textContent = port.commit ? '允许提交标注' : '只读资源';
      $('main').inert = false;
      $('main').dataset.project = port.projectId;
    } catch (error) { if (current()) status.textContent = error.message; }
  }
  projects.addEventListener('change', activate);
  activate();
  return () => {
    projects.removeEventListener('change', activate);
    release();
  };
}
