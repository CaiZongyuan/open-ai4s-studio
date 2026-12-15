import { z } from 'zod';
import { artifactRef, decision, molecularAnchor, revision, sha256, text } from './schemas.js';

const message = z.string().trim().min(1);
const change = z.union([
  z.strictObject({ action: z.literal('create'), kind: z.literal('annotation'), name: message, label: message, text: message }),
  z.strictObject({ action: z.literal('update'), kind: z.literal('annotation'), target: artifactRef, text: message }),
  z.strictObject({ action: z.literal('update'), kind: z.literal('scene'), target: artifactRef, display: z.record(text, z.json()) }),
]);
export const createDraft = z.strictObject({ projectId: text, deliveryId: text, change });
const draftRef = z.strictObject({ projectId: text, draftId: text, expectedRevision: revision });
export const applyDraft = draftRef.extend({ change });
export const submitDraft = draftRef.extend({ digest: sha256 });
export const draft = createDraft.extend({
  draftId: text, revision, authorId: text, snapshotId: text,
  baseline: artifactRef, anchor: molecularAnchor, references: z.array(artifactRef),
  before: z.union([z.null(), text, z.record(text, z.json())]),
  validation: z.strictObject({ scope: z.literal('verified'), baseline: z.literal('verified'), anchor: z.literal('verified') }),
  digest: sha256,
});
export const candidate = draft.extend({
  candidateId: text, submittedAt: z.iso.datetime(), status: z.enum(['submitted', 'accepted', 'rejected']),
  decision: decision.optional(),
});
