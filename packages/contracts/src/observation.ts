import { z } from 'zod';
import { artifact, artifactRef, errorCode, molecularAnchor, text } from './schemas.js';

const limits = {
  maxBytes: z.int().positive().optional(),
  maxPixels: z.int().nonnegative().optional(),
};
export const snapshotInput = z.strictObject({
  projectId: text, viewerId: text.optional(), ...limits,
});
export const snapshot = z.strictObject({
  viewerId: text, renderer: text, rendererVersion: text, scene: artifactRef,
  sources: z.array(artifactRef).min(1), frameId: text, camera: z.record(text, z.json()),
  selection: molecularAnchor.optional(), createdAt: z.iso.datetime({ offset: true }),
  width: z.int().positive(), height: z.int().positive(), mediaType: z.enum(['image/png', 'image/jpeg']),
  base64: z.base64(),
});
export const bundleInput = snapshotInput.extend({
  refs: z.array(artifactRef).optional(), visual: z.boolean().optional(),
  cursor: text.optional(), pageSize: z.int().positive().optional(),
});
const item = z.strictObject({
  operationId: z.enum(['artifact.get', 'viewer.snapshot']), operationVersion: text,
  evidence: z.array(artifactRef), status: z.enum(['ok', 'missing', 'denied', 'unavailable', 'limit']),
  artifact: artifact.optional(), image: snapshot.optional(), code: errorCode.optional(), reason: text.optional(),
});
export const bundle = z.strictObject({
  observationId: text, createdAt: z.iso.datetime({ offset: true }),
  items: z.array(item), nextCursor: text.optional(), completeness: z.enum(['complete', 'partial']), warnings: z.array(text),
});
