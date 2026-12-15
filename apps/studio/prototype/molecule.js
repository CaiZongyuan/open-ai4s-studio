// Display-only trace for the Studio prototype. Coordinates rounded from PDB 1HHO.
import * as T from 'three';
import data from './1hho.json';

export const chains = ['A', 'B'];
export const hues = { A: '#0bb4ac', B: '#7664df', H: '#f49b19' };
export const heme = (id) => (id === 'A' ? 143 : 147);
const codes = 'ALA ARG ASN ASP CYS GLN GLU GLY HIS ILE LEU LYS MET PHE PRO SER THR TRP TYR VAL'.split(' ');
export function label({ id, n }) {
  const code = n === heme(id) ? 'HEM' : codes['ARNDCQEGHILKMFPSTWYV'.indexOf(data[id].sequence[n - 1])];
  return code + ' ' + n;
}
const vec = (x, y, z) => new T.Vector3(x, y, z);
const atoms = (id) => data[id].heme.map(([x, y, z]) => vec(x, y, z));
const traces = Object.fromEntries(chains.map((id) => [id, data[id].trace.map((p) => vec(...p))]));
const all = [...traces.A, ...traces.B];
const center = new T.Box3().setFromPoints(all).getCenter(vec());
export const point = ({ id, n }) => (n === heme(id) ? atoms(id).at(-1) : traces[id][n - 1]);
export const defaultPose = { x: 0.23, y: 3.24, z: -0.22, zoom: 1, dx: 0, dy: 0 };
const geometries = {};
const facets = 16,
  steps = 12;
function ribbon(id, thin) {
  const cacheKey = id + thin;
  if (geometries[cacheKey]) return geometries[cacheKey];
  const trace = traces[id];
  const coords = trace.map((p, i) => {
    if (!i || i === trace.length - 1) return p;
    return p
      .clone()
      .multiplyScalar(0.72)
      .addScaledVector(trace[i - 1], 0.14)
      .addScaledVector(trace[i + 1], 0.14);
  });
  const path = new T.CatmullRomCurve3(coords);
  const geo = new T.BufferGeometry();
  const vertices = [],
    faces = [],
    colors = [];
  const total = (trace.length - 1) * steps;
  const pt = (t) => path.getPoint(T.MathUtils.clamp(t, 0, 1));
  let across = vec(0, 1, 0);
  for (let i = 0; i <= total; i++) {
    const t = i / total;
    const p = pt(t);
    const tangent = pt(t + 0.0002)
      .sub(pt(t - 0.0002))
      .normalize();
    const axis = pt(t + (2 * steps) / total).sub(pt(t - (2 * steps) / total));
    axis.addScaledVector(tangent, -axis.dot(tangent)).normalize();
    if (axis.dot(across) < 0) axis.negate();
    across.lerp(axis, 0.33).addScaledVector(tangent, -across.dot(tangent)).normalize();
    const normal = vec().crossVectors(tangent, across).normalize();
    const residue = 1 + i / steps;
    let amount = 0;
    for (const [a, b] of data[id].helix) {
      if (b - a < 4) continue;
      amount = Math.max(amount, T.MathUtils.smoothstep(Math.min(residue - a, b - residue), -1.1, 0.6));
    }
    if (thin) amount = 0;
    const radius = thin ? 0.32 : 0.37;
    const width = radius + 1.28 * amount;
    const height = radius - 0.15 * amount;
    let occlusion = 0;
    for (const other of all) {
      const d = p.distanceToSquared(other);
      if (d < 95) occlusion += (1 - d / 95) ** 2;
    }
    const ambient = Math.max(0.4, 1.22 - occlusion * 0.043);
    for (let j = 0; j < facets; j++) {
      const theta = (j * Math.PI * 2) / facets;
      const a = Math.cos(theta),
        b = Math.sin(theta);
      const power = 1 - amount * 0.4;
      const pos = p
        .clone()
        .addScaledVector(across, Math.sign(a) * Math.abs(a) ** power * width)
        .addScaledVector(normal, Math.sign(b) * Math.abs(b) ** power * height);
      vertices.push(...pos.toArray());
      const c = ambient * (1 + Math.max(0, b) * amount * 0.2);
      colors.push(c, c, c);
      if (!i) continue;
      const k = i * facets + j,
        next = i * facets + ((j + 1) % facets);
      faces.push(k - facets, next - facets, k, k, next - facets, next);
    }
  }
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  geometries[cacheKey] = geo;
  return geo;
}

function model() {
  const group = new T.Group();
  const sphere = new T.SphereGeometry(1, 16, 12);
  const cylinder = new T.CylinderGeometry(1, 1, 1, 12);
  const material = (color, opts = {}) =>
    new T.MeshPhongMaterial({ color, shininess: 36, specular: 0x303030, ...opts });
  function ball(position, r, mat, parent) {
    const mesh = new T.Mesh(sphere, mat);
    mesh.position.copy(position);
    mesh.scale.setScalar(r);
    parent.add(mesh);
    return mesh;
  }
  for (const id of chains) {
    const color = id === 'A' ? 0x14c4b6 : 0x8070ee;
    const surface = material(color, { vertexColors: true, side: T.DoubleSide });
    for (const mode of ['丝带', '骨架']) {
      const strand = new T.Mesh(ribbon(id, mode === '骨架'), surface);
      strand.userData = { id, mode };
      group.add(strand);
    }
    const beads = new T.Group();
    const beadMat = material(color);
    traces[id].forEach((p, i) => {
      const bead = ball(p, 2.38, beadMat, beads);
      bead.userData = { id, n: i + 1 };
    });
    beads.userData = { id, mode: '空间填充' };
    group.add(beads);
    const compound = new T.Group();
    const ps = atoms(id);
    const gold = material(0xffa312, { specular: 0x686868 });
    const rust = material(0xff6234);
    const iron = material(0xbf5322);
    for (const [a, b] of data[id].bonds) {
      const mesh = new T.Mesh(cylinder, gold);
      mesh.position.lerpVectors(ps[a], ps[b], 0.5);
      mesh.scale.set(0.21, ps[a].distanceTo(ps[b]), 0.21);
      mesh.quaternion.setFromUnitVectors(vec(0, 1, 0), ps[b].clone().sub(ps[a]).normalize());
      compound.add(mesh);
    }
    ps.forEach((p, i) => {
      const sym = data[id].heme[i][3];
      ball(p, sym === 'FE' ? 0.86 : 0.43, sym === 'O' ? rust : sym === 'FE' ? iron : gold, compound);
    });
    compound.userData = { id, ligand: true };
    compound.children.forEach((node) => (node.userData = { id, n: heme(id) }));
    group.add(compound);
  }
  return group;
}

// Render only on interaction. The same view transform also drives DOM labels and picking.
export function mountMolecule(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-40, 40, 30, -30, 0.1, 400);
  camera.position.z = 160;
  const root = new T.Group();
  const structure = model();
  const marker = new T.Mesh(new T.SphereGeometry(1.23, 24, 16), new T.MeshPhongMaterial({ color: 0xffab1b }));
  root.add(structure, marker);
  scene.add(root, new T.HemisphereLight(0xffffff, 0xc6c6ed, 1.18));
  function light(pos, intensity) {
    const source = new T.DirectionalLight(0xffffff, intensity);
    source.position.copy(pos);
    scene.add(source);
  }
  light(vec(-4, 6, 5), 2.1);
  light(vec(2, 1, -3), 1.55);
  let width,
    height,
    unit,
    visible = [];
  const ray = new T.Raycaster();
  function paint(pose, { shown, mode, selection, mini = false }) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    if (w !== width || h !== height) {
      width = w;
      height = h;
      renderer.setPixelRatio(Math.max(1.35, Math.min(2, window.devicePixelRatio)));
      renderer.setSize(w, h, false);
    }
    unit = Math.min(width / 66, (height - (mini ? 0 : 60)) / (mini ? 54 : 50)) * pose.zoom;
    camera.left = -w / (2 * unit);
    camera.right = -camera.left;
    camera.top = h / (2 * unit);
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    const q = new T.Quaternion().setFromEuler(new T.Euler(pose.x, pose.y, pose.z, 'XYZ'));
    root.quaternion.copy(q);
    root.position.copy(center).negate().applyQuaternion(q);
    root.position.x += pose.dx / unit;
    root.position.y += -pose.dy / unit + (mini ? 0 : 24 / unit);
    visible = [];
    structure.children.forEach((node) => {
      const { id, mode: style, ligand } = node.userData;
      node.visible = ligand ? shown.H && shown[id] : shown[id] && style === mode;
      if (node.visible) visible.push(node);
    });
    marker.visible = selection.n !== heme(selection.id) && shown[selection.id];
    marker.position.copy(point(selection));
    if (pose.focus) {
      const target = point(pose.focus).clone().sub(center).applyQuaternion(q);
      root.position.x -= target.x;
      root.position.y -= target.y;
    }
    renderer.render(scene, camera);
  }
  function project(p) {
    const v = p.clone().applyMatrix4(root.matrixWorld).project(camera);
    return { x: (v.x + 1) * width * 0.5, y: (1 - v.y) * height * 0.5 };
  }
  function pick(x, y) {
    ray.setFromCamera({ x: (2 * x) / width - 1, y: 1 - (2 * y) / height }, camera);
    const hit = ray.intersectObjects(visible, true)[0];
    if (!hit) return;
    const { id, n } = hit.object.userData;
    return { id, n: n || Math.round(hit.faceIndex / (facets * 2 * steps)) + 1 };
  }
  return {
    paint,
    project,
    pick,
    dispose() {
      scene.traverse((obj) => {
        if (obj.isMesh) {
          obj.geometry.dispose();
          obj.material.dispose();
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
