import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { digest, json, read, repo } from '../common.mjs';

if (process.argv.length !== 4) throw Error('Expected M5_DIR NEW_DIR');
const source = resolve(process.argv[2]);
const target = resolve(process.argv[3]);
if (existsSync(target)) throw Error('Destination must be new');
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim();
const pins = {
  61: '34fa3dff4839d278ab4e631fa09be441c2e177fe11c16ff0e280a9a15f639d26',
  62: '64804ccf0372e6409eb6a48d93f575d55ccc30109bdf7bbc6aeb68dcd1be4139',
  63: '4b5df63e96dd4ab671b25b51851952c5e3b24aab45cd1a9c7f0f195ad8880093',
  64: 'bdaf3637360df85a91ee84d2ff0956ef7bee5287605fae69d6f6f1bdfb52c389',
  65: '7fde4e4f8c4b8bc7f17bb2bb3e5f1884916c63533e566963e38140f051838a8a',
};
const routes = {
  61: '独立 Library、HTTP Service、双向接管、协作、迁移、两种包',
  62: 'TS、Python、CLI 同一引用与协议冲突',
  63: '离线最小宿主、恢复固定选区、切换和回收',
  64: '案例 A/B/C、两种包的历史评论、iframe 授权和回执',
  65: 'Skill 安装、提案与两套真实宿主的历史回执',
  66: '外部 SDK、Studio 和迁入副本的固定引用',
};
mkdirSync(dirname(target), { recursive: true });
const temp = mkdtempSync(join(dirname(target), '.suite-'));
const files = {};
function include(path, original) {
  const destination = join(temp, path);
  mkdirSync(dirname(destination), { recursive: true });
  copyFileSync(original, destination);
  files[path] = digest(destination);
}
try {
  const candidates = {};
  for (const [id, hash] of Object.entries(pins)) {
    const dir = join(source, id, id === '64' ? '26711fa' : 'pm-integrated');
    const path = id + '/manifest.json';
    include(path, join(dir, 'manifest.json'));
    assert.equal(files[path], hash, '#' + id + ' changed. Revalidate consumers before updating pins.');
    const manifest = read(join(temp, path));
    for (const item of Object.keys(manifest.files)) include(id + '/' + item, join(dir, item));
    const report = id === '64' ? 'evidence/report.txt' : 'report.txt';
    if (!manifest.files[report]) include(id + '/' + report, join(dir, report));
    candidates[id] = { revision: manifest.revision, units: manifest.units, sha256: hash, report: id + '/' + report };
  }
  for (const name of ['README.md', 'verify.mjs', 'replay.mjs', 'transfer.mjs']) include(name, join(import.meta.dirname, name));
  for (const name of ['README.md', 'chart.png', 'protocol.md', 'render.jsonl', 'switch.jsonl', 'proof.json', 'hosts.json', 'A.json', 'B.json', 'C.json']) {
    include('benchmarks/m5/' + name, join(repo, 'docs/benchmarks/m5', name));
  }
  for (const name of ['m5-handoff-benchmark.md', 'm5-harnesses.md']) include('docs/research/' + name, join(repo, 'docs/research', name));
  include('metrics.csv', join(source, '60/pm-review/metrics.csv'));
  include('prior-videos.json', join(source, 'prior-videos.json'));
  json(join(temp, 'package.json'), { private: true, scripts: { replay: 'node replay.mjs' } });
  files['package.json'] = digest(join(temp, 'package.json'));
  const ci = { 56: 49659825014, 58: 49665247973, 59: 49670908611, 60: 49671596817,
    61: 49672602848, 62: 49675186463, 63: 49676942473, 64: 49679100032, 65: 49676942283 };
  const actions = Object.fromEntries(Object.entries(ci).map(([id, run]) => [id,
    'https://github.com/CaiZongyuan/open-ai4s-studio/actions/runs/' + run]));
  const references = {
    56: { revision: 'dda5d28b4c5c22ae16d1666d45bff7af27fdca92', task: '两台 Linux 运行器的离线恢复' },
    58: { revision: 'e0439c7fa062e1c325df5a5bc14c1012b90ff5e7', task: '两套真实宿主人工审阅' },
    59: { revision: '29ba52b1c856e0d7c23a0ef40b2992a4b14fb4d7', task: '性能、失败与部署限制' },
    60: { revision: '8b90dd5a37adc1aed33a0f38d3d0d98fc4edcce7', task: '三条路径人工计时、重复劳动和解释复核' },
  };
  json(join(temp, 'manifest.json'), { revision, version: '1.0.0-rc.1', candidates, routes, actions, references, files,
    license: 'UNLICENSED', researcherReview: 'pending', formalRelease: 'pending' });
  execFileSync(process.execPath, ['verify.mjs'], { cwd: temp, stdio: 'inherit' });
  renameSync(temp, target);
  console.log('Suite manifest SHA-256', digest(join(target, 'manifest.json')), target);
} catch (error) {
  rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
  throw error;
}
