import { z } from 'zod';
import { artifactRef, assetRef, decision, kinds, project, receipt, sha256, text } from './schemas.js';
import { comment, delivery } from './comments.js';
import { draft, candidate } from './proposals.js';

const mode = z.enum(['full', 'share']);
const file = z.strictObject({ path: text, byteLength: z.int().nonnegative(), sha256 });
export const exportInput = z.strictObject({
  projectId: text, mode: mode.optional(), refs: z.array(artifactRef).optional(),
  includeComments: z.boolean().optional(), includeHistory: z.boolean().optional(),
});
export const projectManifest = z.strictObject({
  schemaVersion: z.literal(1), workspaceId: text, project, mode,
  roots: z.array(artifactRef), includeComments: z.boolean(), includeHistory: z.boolean(),
  artifacts: z.array(file.extend({ ref: artifactRef, kind: z.enum(kinds), dependencies: z.array(artifactRef), license: text })),
  assets: z.array(assetRef.extend({ path: text })), history: file,
});
export const projectHistory = z.strictObject({
  comments: z.array(comment), deliveries: z.array(delivery), drafts: z.array(draft), candidates: z.array(candidate),
  snapshots: z.array(delivery.pick({ deliveryId: true, commentId: true, selectionSnapshot: true })),
  decisions: z.array(decision), receipts: z.array(receipt),
  events: z.array(z.strictObject({
    projectId: text, sequence: z.int().positive(), operationId: text, receiptId: text.optional(),
    jobId: text.optional(), status: text.optional(),
  })),
});
export const exportOutput = z.strictObject({ packageId: sha256, sha256, manifest: projectManifest });
export type ProjectManifest = z.infer<typeof projectManifest>;
export type ProjectHistory = z.infer<typeof projectHistory>;
