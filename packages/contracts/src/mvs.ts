import { z } from 'zod';

const vector = z.tuple([z.number(), z.number(), z.number()]);
const nonEmpty = z.string().trim().min(1);
// Relative local asset filename/path only; blocks URI schemes, absolute paths, traversal, and query/fragment.
const localUrl = z.string().regex(/^(?!.*\.\.)(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*$/);
// Standard MVS assembly instance ID ('ASM-*'), plus legacy Stage 1 ('1'|'2') for backward-compatible reads.
const instanceId = z.string().regex(/^(?:ASM-[A-Za-z0-9_-]+|[12])$/);

const camera = z.strictObject({
  kind: z.literal('camera'),
  params: z.strictObject({ position: vector, target: vector, up: vector }),
});
const color = z.strictObject({
  kind: z.literal('color'), params: z.strictObject({ color: z.string().regex(/^#[0-9a-fA-F]{6}$/) }),
});
const representation = z.strictObject({
  kind: z.literal('representation'), params: z.strictObject({ type: z.enum(['spacefill', 'cartoon']) }),
  children: z.tuple([color]),
});
const all = z.strictObject({
  kind: z.literal('component'), params: z.strictObject({ selector: z.literal('all') }),
  children: z.tuple([representation]),
});
const componentSelector = z.union([
  z.literal('all'),
  z.strictObject({
    instance_id: instanceId.optional(),
    label_asym_id: nonEmpty.optional(),
    auth_asym_id: nonEmpty.optional(),
    label_seq_id: z.int().optional(),
    auth_seq_id: z.int().optional(),
    label_comp_id: nonEmpty.optional(),
    auth_comp_id: nonEmpty.optional(),
  }),
]);
const labelled = z.strictObject({
  kind: z.literal('component'), params: z.strictObject({ selector: componentSelector }),
  children: z.tuple([z.strictObject({
    kind: z.literal('label'), params: z.strictObject({ text: nonEmpty }),
  })]),
});
const structure = z.strictObject({
  kind: z.literal('structure'),
  params: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('assembly'), assembly_id: nonEmpty, model_index: z.int().nonnegative().optional() }),
    z.strictObject({ type: z.literal('model'), model_index: z.int().nonnegative().optional() }),
  ]),
  children: z.tuple([all, labelled]),
});
const parse = z.strictObject({
  kind: z.literal('parse'), params: z.strictObject({ format: z.enum(['mmcif', 'pdb']) }), children: z.tuple([structure]),
});
const download = z.strictObject({
  kind: z.literal('download'), params: z.strictObject({ url: localUrl }), children: z.tuple([parse]),
});

// Local offline MVS tree: supports arbitrary local files, model/assembly structures, and general selectors.
export const mvs = z.strictObject({
  metadata: z.strictObject({ version: z.literal('1'), timestamp: z.iso.datetime({ offset: true }) }),
  root: z.strictObject({ kind: z.literal('root'), children: z.tuple([download, camera]) }),
});
