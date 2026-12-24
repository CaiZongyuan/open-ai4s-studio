import { writeFileSync } from 'node:fs';
import { z } from 'zod';
import { artifactSchemas, operationError, operations, receipt, scopedRef } from '../dist/index.js';
import { checkRegistry } from './registry.mjs';
import { examples } from './examples.mjs';

export function buildCatalog({
  operationList = operations,
  schemaRegistry = artifactSchemas,
  exampleMap = examples,
} = {}) {
  const definitions = operationList.map(({ input, output, ...description }) => ({
    ...description,
    inputSchema: z.toJSONSchema(input),
    outputSchema: z.toJSONSchema(output),
  }));
  const kinds = schemaRegistry.specs.map(spec => {
    const versionSchemas = Object.fromEntries(
      spec.supportedSchemaVersions.map(version => [String(version), z.toJSONSchema(spec.versions[version])]),
    );
    return {
      kind: spec.kind,
      schemaVersion: spec.defaultSchemaVersion,
      supportedSchemaVersions: [...spec.supportedSchemaVersions],
      migration: spec.migration,
      operationIds: [...new Set(definitions.filter(item => item.kinds.includes(spec.kind)).map(item => item.id))],
      schema: versionSchemas[String(spec.defaultSchemaVersion)],
      ...(spec.supportedSchemaVersions.length > 1 ? { schemas: versionSchemas } : {}),
    };
  });
  checkRegistry(kinds, definitions);
  const samples = operationList.map(({ id, version, input }) => {
    const sample = Object.hasOwn(exampleMap, id + '@' + version) ? exampleMap[id + '@' + version] : exampleMap[id];
    return { id, version, input: input.parse(sample) };
  });
  return {
    kinds, operations: definitions, samples, scopedRef: z.toJSONSchema(scopedRef),
    receipt: z.toJSONSchema(receipt), operationError: z.toJSONSchema(operationError),
  };
}

if (import.meta.main) {
  const catalog = buildCatalog();
  writeFileSync(new URL('../dist/catalog.json', import.meta.url), JSON.stringify(catalog));
}
