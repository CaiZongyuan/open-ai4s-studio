const $ = selector => document.querySelector(selector);
const labels = { selection: '选区', annotation: '标注', measurement: '测量' };
const operations = { selection: 'selection.save', annotation: 'annotation.create', measurement: 'measurement.create' };

function describe(anchor) {
  const { instance, objectIds } = anchor;
  const record = objectIds[0].split('.').at(-1);
  return '实例 ' + (instance.operatorId ?? instance.instanceId) + ' · v' + instance.structure.revision + ' · 记录 ' + record +
    (objectIds.length > 1 ? ' 等 ' + objectIds.length + ' 个位置' : '');
}

export function createEditor({ projectId, read, invoke, locate, setLevel, onSaved, onDraft }) {
  const form = $('#draft');
  const feedback = $('#feedback');
  const title = $('#title');
  const note = $('#note');
  let selected;
  let draft;
  let disposed = false;
  let version = 0;
  $('#access').textContent = '本地项目 · 可编辑';
  $('#measure').hidden = false;

  function renderInputs() {
    const { points } = draft;
    $('#inputs').textContent = points.map(describe).join(' → ');
    if (points.length < 2) $('#inputs').textContent += '　请在画布点选第 ' + (points.length + 1) + ' 个原子';
    $('#commit').disabled = points.length !== 2;
  }

  function select(anchor, fromCanvas) {
    if (disposed) return;
    selected = anchor;
    $('#editActions').hidden = !anchor || Boolean(draft);
    if (!fromCanvas || !draft?.points || draft.points.length === 2 || !anchor) return;
    if (anchor.granularity !== 'atom' || anchor.objectIds.length !== 1) {
      feedback.textContent = '请选择空间填充表示下的单个原子。';
      return;
    }
    const first = draft.points[0];
    if (first && first.instance.frameId !== anchor.instance.frameId) {
      feedback.textContent = '两点必须来自同一坐标系，请重选第二点。';
      return;
    }
    if (first?.objectIds[0] === anchor.objectIds[0]) {
      feedback.textContent = '请另选一个原子。';
      return;
    }
    feedback.textContent = '草稿 · 尚未提交';
    draft.points.push(anchor);
    renderInputs();
  }

  function start(kind) {
    onDraft?.(true);
    const measure = kind === 'measurement';
    draft = { kind, anchor: selected, previousLevel: $('#level').value };
    form.reset();
    $('#editActions').hidden = true;
    $('#measure').disabled = true;
    $('#level').disabled = measure;
    $('#noteLabel').hidden = kind !== 'annotation';
    note.required = kind === 'annotation';
    $('#repick').hidden = !measure;
    feedback.textContent = '草稿 · 尚未提交';
    $('legend').textContent = '新建' + labels[kind];
    $('#commit').disabled = false;
    if (measure) {
      draft.points = [];
      setLevel('atom');
      renderInputs();
    } else $('#inputs').textContent = describe(selected);
    form.hidden = false;
    title.focus();
  }

  function finish(message) {
    onDraft?.(false);
    if (draft?.points) setLevel(draft.previousLevel);
    form.hidden = true;
    draft = undefined;
    $('#measure').disabled = $('#level').disabled = false;
    $('#editActions').hidden = !selected;
    feedback.textContent = message;
  }

  async function refresh() {
    const token = ++version;
    const fragment = document.createDocumentFragment();
    for (const [kind, label] of Object.entries(labels)) {
      const { refs } = await read('artifact.list', { kind });
      if (disposed || version !== token) return;
      if (!refs.length) continue;
      const heading = document.createElement('h3');
      heading.textContent = label + ' · ' + refs.length;
      fragment.append(heading);
      for (const ref of refs) {
        const { name, payload } = await read('artifact.get', { ref });
        if (disposed || version !== token) return;
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.kind = kind;
        button.dataset.id = ref.id;
        button.textContent = name + ' · v' + ref.revision;
        if (kind === 'annotation') button.textContent += ' · ' + payload.text;
        if (kind === 'measurement') button.textContent += ' · ' + payload.value.toFixed(4) + ' Å';
        button.onclick = () => locate(payload.anchor ?? payload.from);
        fragment.append(button);
        if (kind === 'measurement') {
          const end = document.createElement('button');
          end.textContent = '终点 · ' + describe(payload.to);
          end.onclick = () => locate(payload.to);
          fragment.append(end);
        }
      }
    }
    $('#saved').replaceChildren(fragment);
  }

  form.onsubmit = async event => {
    event.preventDefault();
    const fieldset = $('fieldset');
    if (!draft || fieldset.disabled || $('#commit').disabled) return;
    const { kind, anchor, points } = draft;
    const name = title.value.trim();
    const input = { projectId, name };
    if (points) [input.from, input.to] = points;
    else input.anchor = anchor;
    if (kind === 'annotation') Object.assign(input, { label: name, text: note.value.trim() });
    const serialized = JSON.stringify(input);
    if (draft.serialized !== serialized) {
      draft.serialized = serialized;
      draft.key = crypto.randomUUID();
    }
    fieldset.disabled = true;
    feedback.textContent = '等待 Core 确认…';
    try {
      const result = await invoke(operations[kind], input, { idempotencyKey: draft.key });
      if (disposed) return;
      if (result.error) throw new Error(result.error.code ?? result.error);
      const { output, receipt } = result;
      const confirmed = receipt?.resultRefs?.some(ref =>
        ref.id === output?.ref?.id && ref.revision === output.ref.revision);
      if (!receipt?.receiptId || receipt.operationId !== operations[kind] || !confirmed) {
        throw new Error('MISSING_RECEIPT');
      }
      const value = points ? ' · ' + output.value.toFixed(4) + ' Å' : '';
      finish('已保存' + labels[kind] + ' · v' + output.ref.revision + value + ' · 回执 ' + receipt.receiptId);
      await (onSaved ? onSaved(result) : refresh()).catch(() => {
        if (!disposed && !draft) feedback.textContent += ' · 刷新失败，请重新加载';
      });
    } catch (error) {
      if (disposed) return;
      const reasons = { PERMISSION_DENIED: '当前只读', REVISION_CONFLICT: '来源已过期',
        UNRESOLVED_SELECTION: '缺少坐标或无法解析选区', FRAME_MISMATCH: '坐标系不一致' };
      feedback.textContent = (reasons[error.message] ?? error.message) + ' · 已保留草稿，可修改或重试';
    } finally {
      if (!disposed) fieldset.disabled = false;
    }
  };
  $('#saveSelection').onclick = () => start('selection');
  $('#annotate').onclick = () => start('annotation');
  $('#measure').onclick = () => start('measurement');
  $('#repick').onclick = () => {
    draft.points = [];
    feedback.textContent = '草稿 · 尚未提交';
    renderInputs();
  };
  $('#cancel').onclick = () => finish('已取消草稿');
  const escape = event => {
    if (event.key === 'Escape' && draft && !$('fieldset').disabled && !$('dialog[open]')) finish('已取消草稿');
  };
  document.addEventListener('keydown', escape);
  return {
    select, refresh,
    dispose() {
      disposed = true;
      document.removeEventListener('keydown', escape);
      form.hidden = true;
      feedback.textContent = '';
    },
  };
}
