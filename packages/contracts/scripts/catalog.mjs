import { writeFileSync } from 'node:fs';
import { z } from 'zod';
import { artifact, operationError, operations, receipt, scopedRef } from '../dist/index.js';
import { checkRegistry } from './registry.mjs';
import { examples } from './examples.mjs';

const definitions = operations.map(({ input, output, ...description }) => ({
  ...description,
  inputSchema: z.toJSONSchema(input),
  outputSchema: z.toJSONSchema(output),
}));
const kinds = artifact.options.map(schema => {
  const kind = schema.shape.kind.value;
  return {
    kind,
    schemaVersion: schema.shape.schemaVersion.value,
    migration: 'preserve-v1',
    operationIds: definitions.filter(item => item.kinds.includes(kind)).map(item => item.id),
    schema: z.toJSONSchema(schema),
  };
});
checkRegistry(kinds, definitions);
const samples = operations.map(({ id, version, input }) => ({ id, version, input: input.parse(examples[id]) }));
const catalog = {
  kinds, operations: definitions, samples, scopedRef: z.toJSONSchema(scopedRef),
  receipt: z.toJSONSchema(receipt), operationError: z.toJSONSchema(operationError),
};
writeFileSync(new URL('../dist/catalog.json', import.meta.url), JSON.stringify(catalog));
