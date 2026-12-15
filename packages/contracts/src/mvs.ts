import { z } from 'zod';

const vector = z.tuple([z.number(), z.number(), z.number()]);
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
const labelled = z.strictObject({
  kind: z.literal('component'), params: z.strictObject({ selector: z.strictObject({
    instance_id: z.enum(['1', '2']), label_asym_id: z.literal('B'),
  }) }),
  children: z.tuple([z.strictObject({
    kind: z.literal('label'), params: z.strictObject({ text: z.string().trim().min(1) }),
  })]),
});
const assembly = z.strictObject({
  kind: z.literal('structure'), params: z.strictObject({ type: z.literal('assembly'), assembly_id: z.literal('1') }),
  children: z.tuple([all, labelled]),
});
const parse = z.strictObject({
  kind: z.literal('parse'), params: z.strictObject({ format: z.literal('mmcif') }), children: z.tuple([assembly]),
});
const download = z.strictObject({
  kind: z.literal('download'), params: z.strictObject({ url: z.literal('1HHO.cif') }), children: z.tuple([parse]),
});

// Only the verified M0 single-source tree is portable. Unknown children or URIs fail closed.
export const mvs = z.strictObject({
  metadata: z.strictObject({ version: z.literal('1'), timestamp: z.iso.datetime({ offset: true }) }),
  root: z.strictObject({ kind: z.literal('root'), children: z.tuple([download, camera]) }),
});
