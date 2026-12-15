import { MVSData } from 'molstar/lib/extensions/mvs/mvs-data.js';
import { fovAdjustedPosition, fovNormalizedCameraPosition } from 'molstar/lib/mol-util/camera.js';
import { Vec3 } from 'molstar/lib/mol-math/linear-algebra.js';
import { decode, encode, type Scene } from './mvs';
import { mountViewer } from './viewer';

const open = document.querySelector<HTMLButtonElement>('#open')!;
const save = document.querySelector<HTMLButtonElement>('#save')!;
const status = document.querySelector('output')!;
const details = document.getElementById('details')!;
const title = document.querySelector('strong')!;
let viewer: Awaited<ReturnType<typeof mountViewer>> | undefined;

function download(scene: Scene) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([MVSData.toMVSJ(encode(scene), 2)], { type: 'application/json' }));
  link.download = 'saved.mvsj';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  status.textContent = '已导出当前视角 · 请与 1HHO.cif 一起保管';
}

function vector(v: Vec3): [number, number, number] {
  return [v[0], v[1], v[2]];
}

open.onclick = async () => {
  const file = document.querySelector<HTMLInputElement>('#scene')!.files?.[0];
  const asset = document.querySelector<HTMLInputElement>('#asset')!.files?.[0];
  open.disabled = save.disabled = true;
  save.onclick = null;
  viewer?.dispose();
  viewer = undefined;
  status.textContent = '正在校验…';
  title.textContent = details.textContent = '';
  try {
    if (!file) throw new Error('请选择 MVSJ');
    const scene = decode(await file.text());
    title.textContent = scene.label;
    details.textContent = '可恢复相机、标签和颜色 ' + scene.color + '。需要原始结构才能重建选区和三维表示。';
    if (!asset) throw new Error('ASSET_MISSING · 缺少 1HHO.cif');
    const loaded = await mountViewer(document.querySelector('main')!, new Uint8Array(await asset.arrayBuffer()),
      () => {}, error => { status.textContent = error.message; }, parseInt(scene.color.slice(1), 16));
    viewer = loaded;
    const index = loaded.indexes.get(scene.operator)!;
    const ids = index.atoms.filter(atom => atom.labelAsymId === 'B').map(atom => atom.objectId);
    const selected = loaded.select(index.anchor(ids, 'chain'));
    const canvas = loaded.plugin.canvas3d!;
    const camera = canvas.camera;
    const target = Vec3.create(...scene.camera.target);
    const position = fovAdjustedPosition(target, Vec3.create(...scene.camera.position), camera.state.mode, camera.state.fov);
    camera.setState({ target, position, up: Vec3.create(...scene.camera.up) }, 0);
    canvas.requestDraw();
    await new Promise(requestAnimationFrame);
    details.textContent = '装配 1 · 操作符 ' + scene.operator + ' · B 链 · ' + ids.length + ' 个原子位置 · 空间填充 ' + scene.color;
    status.textContent = '场景已恢复 · 结构摘要通过';
    save.disabled = false;
    save.onclick = () => {
      const { position, target, up, mode, fov } = camera.state;
      download({ ...scene, camera: {
        position: vector(fovNormalizedCameraPosition(target, position, mode, fov)), target: vector(target), up: vector(up),
      } });
    };
    window.dispatchEvent(new CustomEvent('scene-ready', { detail: { loaded, selected } }));
  } catch (error) {
    viewer?.dispose();
    viewer = undefined;
    const descriptions: Record<string, string> = {
      UNSUPPORTED_SOURCE: '结构摘要不符，请重新选择原始文件',
      EXTERNAL_URI_BLOCKED: '已阻止外部地址，仅接受本地 1HHO.cif',
      UNSUPPORTED_MVS: '当前支持空间填充和指定链的标签，请检查场景字段',
    };
    const code = (error as Error).message;
    status.textContent = descriptions[code] ? code + ' · ' + descriptions[code] : code;
  } finally {
    open.disabled = false;
  }
};
