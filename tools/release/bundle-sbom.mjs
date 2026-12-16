import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { digest, json, read } from './common.mjs';

function owner(input) {
  for (let folder = dirname(resolve(input)); ; folder = dirname(folder)) {
    const path = join(folder, 'package.json');
    if (existsSync(path) && read(path).name) return folder;
    if (folder === dirname(folder)) throw Error('Cannot identify browser input ' + input);
  }
}

// A browser bundle embeds code selected by esbuild, including tree-shaken
// packages whose installation-only dependencies are absent from the output.
export function writeBundleSbom(directory, metafile, output) {
  const inputs = metafile.outputs[output].inputs;
  const included = new Map();
  for (const [input, { bytesInOutput }] of Object.entries(inputs)) {
    if (!bytesInOutput) continue;
    const folder = owner(input);
    included.set(folder, (included.get(folder) ?? 0) + bytesInOutput);
  }
  const notices = [];
  const components = [];
  for (const [folder, size] of included) {
    const { name, version, license } = read(join(folder, 'package.json'));
    const id = name + '@' + version;
    if (!version) throw Error('Missing version: ' + name);
    const component = { type: 'library', name, version, 'bom-ref': id,
      licenses: [{ license: { name: license ?? 'UNLICENSED' } }],
      properties: [{ name: 'esbuild:bytesInOutput', value: String(size) }] };
    if (folder === process.cwd()) component.hashes = [{ alg: 'SHA-256', content: digest(output) }];
    if (!name.startsWith('@open-ai4s/')) {
      const files = readdirSync(folder).filter(file => /^(license|copying|notice|copyrightnotice)(\..+)?$/i.test(file));
      if (!license || !files.length) throw Error('Missing third-party license or notice: ' + id);
      notices.push([id, license, ...files.sort().map(file => readFileSync(join(folder, file), 'utf8'))].join('\n'));
    }
    components.push(component);
  }
  components.sort((a,b) => a['bom-ref'].localeCompare(b['bom-ref'], 'en'));
  const embedded = components.filter(item => !item.hashes).map(item => item['bom-ref']);
  const dependencies = components.map(item => ({ ref: item['bom-ref'], dependsOn: item.hashes ? embedded : [] }));
  json(join(directory, 'sbom.json'), { bomFormat: 'CycloneDX', specVersion: '1.5', version: 1, components, dependencies });
  writeFileSync(join(directory, 'THIRD_PARTY_NOTICES.txt'), notices.sort().join('\n\n'));
}
