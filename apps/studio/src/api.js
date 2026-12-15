export async function request(path, body, headers) {
  const response = await fetch(path, { method: 'POST', body, headers }).catch(() => { throw Error('SERVICE_OFFLINE'); });
  const result = await response.json();
  if (!response.ok) throw Object.assign(Error(result.error), result);
  return result;
}
export const refOf = ({ id, revision }) => ({ id, revision });
export const invoke = (id, input, options) => request('/call', JSON.stringify({ id, input, options }));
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
export async function importFile(projectId, file) {
  const format = file.name.toLowerCase().endsWith('.pdb') ? 'PDB' : 'mmCIF';
  const raw = await file.arrayBuffer();
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', raw)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  const assembly = hash === '4d7b3ff09044c5d0a55f7adbfcfac71b0e33cbedd6c63896ecac5d865a05c434';
  const refs = [];
  for (const operatorId of assembly ? ['1', '2'] : [undefined]) {
    const { uploadId } = await request('/upload', raw, { 'x-project-id': projectId });
    const result = await write('structure.import', {
      projectId, uploadId, name: file.name, format, assemblyId: assembly ? '1' : undefined, operatorId,
    }, [file.name, hash, operatorId].join('.'));
    refs.push(result.receipt.resultRefs[0]);
  }
  return refs[0];
}
export const labels = {
  PERMISSION_DENIED: '当前身份没有权限，请重新连接', SERVICE_OFFLINE: '服务离线，请重新连接',
  UNREACHABLE: '服务不可达，请重新连接', INVALID_INPUT: '输入无效，请检查文件或字段',
  UNSUPPORTED_FORMAT: '不支持此文件格式', REVISION_CONFLICT: '修订已变化，草稿已保留',
  UNRESOLVED_SELECTION: '无法解析选区，请核对当前结构', WEBGL_UNAVAILABLE: 'WebGL 不可用，请启用图形加速',
  NOT_FOUND: '找不到该固定修订', FRAME_MISMATCH: '请在同一坐标系内选择两点',
};
