import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'ai4s-cli-'));
const units = ['packages/contracts', 'packages/core', 'packages/sdk', 'apps/server', 'apps/cli'];
const pnpm = process.env.npm_execpath;
const settings = ['hoist: false', 'autoInstallPeers: false', 'packageImportMethod: copy', 'overrides:'];

function install(folder, names) {
  const cwd = join(root, folder);
  mkdirSync(cwd);
  const dependencies = Object.fromEntries(names.map(name => ['@open-ai4s/' + name, 'file:../' + name + '.tgz']));
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ private: true, dependencies }));
  writeFileSync(join(cwd, 'pnpm-workspace.yaml'), settings.join('\n'));
  execFileSync(process.execPath, [pnpm, 'install', '--prod', '--no-frozen-lockfile', '--ignore-scripts'], {
    cwd, stdio: 'inherit',
  });
  return cwd;
}

try {
  for (const unit of units) {
    const cwd = '../../' + unit;
    const { name, version } = JSON.parse(readFileSync(join(cwd, 'package.json')));
    const file = name.split('/')[1] + '.tgz';
    execFileSync(process.execPath, [pnpm, 'pack', '--out', join(root, file)], { cwd, stdio: 'inherit' });
    settings.push('  "' + name + '@' + version + '": file:../' + file);
  }
  const client = install('terminal', ['cli']);
  const host = install('host', ['core', 'server', 'contracts']);
  execFileSync(process.execPath, [pnpm, 'exec', 'sci-artifact', '--help'], { cwd: client, stdio: 'inherit' });
  copyFileSync('../../examples/fixtures/data/1HHO.cif', join(client, '1HHO.cif'));
  copyFileSync('test/commands.mjs', join(host, 'commands.mjs'));
  execFileSync(process.execPath, ['--no-global-search-paths', 'commands.mjs'], {
    cwd: host, stdio: 'inherit', timeout: 120000,
    env: { PATH: dirname(process.execPath), SystemRoot: process.env.SystemRoot },
  });
} finally {
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
