import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'esbuild';

function pnpm(cwd, ...args) {
  execFileSync(process.execPath, [process.env.npm_execpath, ...args], { cwd, stdio: 'inherit' });
}

export async function install(root, evidence) {
  const settings = ['hoist: false', 'autoInstallPeers: false', 'packageImportMethod: copy', 'overrides:'];
  const units = ['packages/contracts', 'packages/core', 'apps/server', 'packages/sdk', 'apps/cli', 'packages/molecular-viewer'];
  for (const unit of units) {
    const cwd = '../../' + unit;
    const { name, version } = JSON.parse(await readFile(join(cwd, 'package.json')));
    const file = name.split('/')[1] + '.tgz';
    pnpm(cwd, 'pack', '--out', join(root, file));
    settings.push('  "' + name + '@' + version + '": file:../' + file);
  }
  const viewer = { '@open-ai4s/molecular-viewer': 'file:../molecular-viewer.tgz' };
  const sdk = { '@open-ai4s/sdk': 'file:../sdk.tgz' };
  const projects = {
    dom: viewer,
    react: { ...viewer, ...sdk, react: '19.3.1', 'react-dom': '19.3.1' },
    service: { ...sdk, '@open-ai4s/cli': 'file:../cli.tgz', '@open-ai4s/server': 'file:../server.tgz' },
  };
  for (const [name, dependencies] of Object.entries(projects)) {
    const cwd = join(root, name);
    await mkdir(cwd);
    await writeFile(join(cwd, 'package.json'), JSON.stringify({ private: true, type: 'module', dependencies }));
    await writeFile(join(cwd, 'pnpm-workspace.yaml'), settings.join('\n'));
    pnpm(cwd, 'install', '--prod', '--ignore-scripts', '--no-frozen-lockfile');
    if (evidence) await copyFile(join(cwd, 'pnpm-lock.yaml'), join(evidence, name + '-lock.yaml'));
    if (name === 'service') continue;
    const entry = name === 'react' ? 'react.jsx' : 'dom.js';
    for (const file of [entry, 'host.js', 'index.html']) await copyFile(file, join(cwd, file));
    await build({ absWorkingDir: cwd, entryPoints: [entry], bundle: true, platform: 'browser', outfile: 'bundle.js', minify: true });
  }
}
