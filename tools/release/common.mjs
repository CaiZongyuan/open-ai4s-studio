import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

export const repo = resolve(import.meta.dirname, '../..');
export const read = file => JSON.parse(readFileSync(file, 'utf8'));
export const digest = file => createHash('sha256').update(readFileSync(file)).digest('hex');
export const json = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n');

export function pack(directory, paths) {
  return paths.map(path => {
    const cwd = resolve(repo, path);
    const { name, version, license = 'UNLICENSED' } = read(join(cwd, 'package.json'));
    const file = basename(name) + '.tgz';
    const target = resolve(directory, file);
    if (existsSync(target)) throw Error('Archive already exists: ' + file);
    execFileSync(process.execPath, [process.env.npm_execpath, 'pack', '--out', target], { cwd, stdio: 'inherit' });
    return { name, version, license, file, sha256: digest(target) };
  });
}

function installed(cwd, dependency) {
  for (let parent = cwd; ; parent = dirname(parent)) {
    const candidate = join(parent, 'node_modules', dependency);
    if (existsSync(join(candidate, 'package.json'))) return realpathSync(candidate);
    if (dirname(parent) === parent) throw Error('Missing dependency ' + dependency);
  }
}

// Map a bundle's consumer package name to the dependency names it embeds.
// Resolve each edge from that consumer to preserve pnpm's installed versions.
export function writeSbom(directory, paths, bundled = {}) {
  const components = new Map();
  const notices = [];
  const unused = new Set(Object.keys(bundled));
  function visit(cwd) {
    const manifest = read(join(cwd, 'package.json'));
    const { name, version, dependencies = {} } = manifest;
    const id = name + '@' + version;
    if (components.has(id)) return id;
    const internal = name.startsWith('@open-ai4s/');
    const license = manifest.license ?? (internal ? 'UNLICENSED' : undefined);
    if (!license || !version) throw Error('Incomplete package metadata: ' + id);
    const component = { type: 'library', 'bom-ref': id, name, version,
      licenses: [{ license: { name: license } }], requires: [] };
    components.set(id, component);
    if (!internal) {
      const notice = readdirSync(cwd).find(file => /^(license|licence|copying)(\..+)?$/i.test(file));
      if (!notice) throw Error('Missing license file: ' + id);
      notices.push([id, license, readFileSync(join(cwd, notice), 'utf8')].join('\n'));
    }
    unused.delete(name);
    const embedded = Object.hasOwn(bundled, name) ? bundled[name] : [];
    const direct = new Set([...Object.keys(dependencies), ...embedded]);
    for (const dependency of [...direct].sort()) {
      component.requires.push(visit(installed(cwd, dependency)));
    }
    return id;
  }
  for (const path of paths) visit(realpathSync(resolve(repo, path)));
  if (unused.size) throw Error('Unknown bundle consumers: ' + [...unused].join(', '));
  const all = [...components.values()];
  const sbom = { bomFormat: 'CycloneDX', specVersion: '1.5', version: 1,
    components: all.map(({ requires, ...entry }) => entry),
    dependencies: all.map(entry => ({ ref: entry['bom-ref'], dependsOn: entry.requires })) };
  json(join(directory, 'sbom.json'), sbom);
  writeFileSync(join(directory, 'THIRD_PARTY_NOTICES.txt'), notices.join('\n\n'));
  return sbom;
}
