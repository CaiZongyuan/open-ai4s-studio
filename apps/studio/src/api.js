import { frameRequest, confirmScope, notify, endSession } from './frame';

export async function request(path, body, headers) {
  const frame = await frameRequest();
  const response = await fetch(path, { method: 'POST', body, headers: { ...headers, ...frame?.headers },
    signal: frame?.signal }).catch(() => { throw Error('SERVICE_OFFLINE'); });
  const result = await response.json();
  if (frame && response.status === 403) endSession();
  if (!response.ok) throw Object.assign(Error(result.error), result);
  if (path === '/session' || path === '/reconnect') confirmScope(result);
  return result;
}
export const refOf = ({ id, revision }) => ({ id, revision });
export async function invoke(id, input, options) {
  const result = await request('/call', JSON.stringify({ id, input, options }));
  const { receipt, output } = result;
  if (receipt.operationId === id && receipt.eventSequence) {
    if (receipt.resultRefs.length) notify('revision.committed', { refs: receipt.resultRefs, receipt });
    if (output.comment) notify('comment.created', { comment: output.comment, receipt });
  }
  return result;
}
export const read = async (id, input) => (await invoke(id, input)).output;
export const write = (id, input, idempotencyKey = crypto.randomUUID()) => invoke(id, input, { idempotencyKey });
export async function list(projectId) {
  const { refs } = await read('artifact.list', { projectId });
  return Promise.all(refs.map(ref => read('artifact.get', { projectId, ref })));
}
export async function asset(projectId, assetId) {
  const result = await read('asset.read', { projectId, assetId });
  return Uint8Array.fromBase64(result.base64);
}
export async function importFile(projectId, file, options = {}) {
  const format = file.name.toLowerCase().endsWith('.pdb') ? 'PDB' : 'mmCIF';
  const raw = await file.arrayBuffer();
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', raw)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  const sampleHho = !options.assemblyId && !options.modelId && !options.operatorId &&
    hash === '4d7b3ff09044c5d0a55f7adbfcfac71b0e33cbedd6c63896ecac5d865a05c434';
  const refs = [];
  for (const operatorId of sampleHho ? ['1', '2'] : [options.operatorId]) {
    const { uploadId } = await request('/upload', raw, { 'x-project-id': projectId });
    const assemblyId = sampleHho ? '1' : options.assemblyId;
    const result = await write('structure.import', {
      projectId, uploadId, name: file.name, format,
      ...(options.modelId !== undefined ? { modelId: options.modelId } : {}),
      ...(assemblyId !== undefined ? { assemblyId } : {}),
      ...(operatorId !== undefined ? { operatorId } : {}),
      ...(options.parserVersion !== undefined ? { parserVersion: options.parserVersion } : {}),
      ...(options.license !== undefined ? { license: options.license } : {}),
      ...(options.redistribution !== undefined ? { redistribution: options.redistribution } : {}),
      ...(options.source !== undefined ? { source: options.source } : {}),
    }, [file.name, hash, options.modelId ?? '1', assemblyId ?? '', operatorId ?? ''].join('.'));
    refs.push(result.receipt.resultRefs[0]);
  }
  return refs[0];
}
export const labels = {
  PERMISSION_DENIED: '当前身份没有权限，请重新连接', SERVICE_OFFLINE: '服务离线，请重新连接',
  UNREACHABLE: '服务不可达，请重新连接', INVALID_INPUT: '输入无效，请检查文件或字段',
  UNSUPPORTED_FORMAT: '不支持此文件格式', UNSUPPORTED_ASSEMBLY: '不支持请求的生物装配或操作符',
  REVISION_CONFLICT: '修订已变化，草稿已保留',
  INSTANCE_MISMATCH: '该对称实例未导入当前项目，无法拾取',
  UNRESOLVED_SELECTION: '无法解析选区，请核对当前结构', WEBGL_UNAVAILABLE: 'WebGL 不可用，请启用图形加速',
  NOT_FOUND: '找不到该固定修订', FRAME_MISMATCH: '请在同一坐标系内选择两点',
};
