import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

export const repo = resolve(import.meta.dirname, '../..');
export const read = file => JSON.parse(readFileSync(file, 'utf8'));
export const digest = file => createHash('sha256').update(readFileSync(file)).digest('hex');
export const json = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n');

// Core embeds @open-ai4s/identity and the tree-shaken pure-JS Mol* readers in dist/ingest.js.
export const coreBundled = {
  '@open-ai4s/core': { metafile: 'dist/ingest.meta.json', output: 'dist/ingest.js' },
};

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

function packageOwner(baseDir, input) {
  for (let folder = dirname(resolve(baseDir, input)); ; folder = dirname(folder)) {
    const path = join(folder, 'package.json');
    if (existsSync(path) && read(path).name) return realpathSync(folder);
    if (folder === dirname(folder)) throw Error('Cannot identify bundled input ' + input);
  }
}

function readBundledPackages(cwd, spec) {
  const { metafile, output } = spec;
  let parsed;
  if (typeof metafile === 'string') {
    const metafilePath = resolve(cwd, metafile);
    if (!existsSync(metafilePath)) {
      throw Error('Missing bundle metafile: ' + metafilePath + '; build the package before writing SBOM.');
    }
    parsed = read(metafilePath);
  } else {
    parsed = metafile;
  }
  const outputEntry = parsed?.outputs?.[output];
  if (!outputEntry?.inputs) {
    throw Error('Missing output ' + output + ' in bundle metafile for ' + cwd);
  }
  const included = new Map();
  for (const [input, { bytesInOutput }] of Object.entries(outputEntry.inputs)) {
    if (!bytesInOutput) continue;
    const folder = packageOwner(cwd, input);
    if (folder === cwd) continue;
    included.set(folder, (included.get(folder) ?? 0) + bytesInOutput);
  }
  return [...included.entries()];
}

// Map a bundle's consumer package name to either a dependency name list or an esbuild metafile
// descriptor ({ metafile, output }) describing the exact tree-shaken packages embedded in output.
export function writeSbom(directory, paths, bundled = {}) {
  const components = new Map();
  const visitedRuntime = new Set();
  const noticed = new Set();
  const notices = [];
  const unused = new Set(Object.keys(bundled));

  function register(cwd, bytesInOutput) {
    const manifest = read(join(cwd, 'package.json'));
    const { name, version } = manifest;
    const id = name + '@' + version;
    const internal = name.startsWith('@open-ai4s/');
    const license = manifest.license ?? (internal ? 'UNLICENSED' : undefined);
    if (!license || !version) throw Error('Incomplete package metadata: ' + id);
    let component = components.get(id);
    if (!component) {
      component = { type: 'library', 'bom-ref': id, name, version,
        licenses: [{ license: { name: license } }], requires: [] };
      components.set(id, component);
    }
    if (bytesInOutput !== undefined) {
      const properties = component.properties ?? (component.properties = []);
      if (!properties.some(prop => prop.name === 'esbuild:bytesInOutput')) {
        properties.push({ name: 'esbuild:bytesInOutput', value: String(bytesInOutput) });
      }
    }
    if (!internal && !noticed.has(id)) {
      const licenseFiles = readdirSync(cwd)
        .filter(file => /^(license|licence|copying|notice|copyrightnotice)(\..+)?$/i.test(file))
        .sort();
      if (!licenseFiles.length) throw Error('Missing license file: ' + id);
      notices.push([id, license, ...licenseFiles.map(file => readFileSync(join(cwd, file), 'utf8'))].join('\n'));
      noticed.add(id);
    }
    return { id, name, manifest, component };
  }

  function addRequirement(component, targetId) {
    if (!component.requires.includes(targetId)) component.requires.push(targetId);
  }

  function visit(cwd) {
    const { id, name, manifest, component } = register(cwd);
    if (visitedRuntime.has(id)) return id;
    visitedRuntime.add(id);
    unused.delete(name);

    const { dependencies = {} } = manifest;
    const embeddedSpec = Object.hasOwn(bundled, name) ? bundled[name] : undefined;
    const embeddedDeps = Array.isArray(embeddedSpec) ? embeddedSpec : [];
    const direct = new Set([...Object.keys(dependencies), ...embeddedDeps]);
    for (const dependency of [...direct].sort()) {
      addRequirement(component, visit(installed(cwd, dependency)));
    }

    if (embeddedSpec && !Array.isArray(embeddedSpec)) {
      const entries = readBundledPackages(cwd, embeddedSpec)
        .map(([folder, bytes]) => ({ ...register(folder, bytes), bytes }))
        .sort((a, b) => a.id.localeCompare(b.id, 'en'));
      for (const entry of entries) addRequirement(component, entry.id);
    }

    component.requires.sort((a, b) => a.localeCompare(b, 'en'));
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
