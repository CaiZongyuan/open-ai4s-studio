import { z } from 'zod';
import { artifactRef, molecularAnchor, text } from './schemas.js';

const message = z.string().trim().min(1);
const content = z.strictObject({
  target: artifactRef, anchor: molecularAnchor, scene: artifactRef.optional(), message,
});
const audience = {
  targetHostId: message, targetSessionId: message, expiresAt: z.iso.datetime({ offset: true }).optional(),
};
const editScope = z.strictObject({
  kinds: z.array(z.enum(['annotation', 'scene', 'evidence'])).min(1),
  refs: z.array(artifactRef).min(1),
});
const snapshot = z.strictObject({
  snapshotId: text, capturedAt: z.iso.datetime(), anchor: molecularAnchor, scene: artifactRef.optional(),
});
export const comment = content.extend({
  schemaVersion: z.literal(1), projectId: text, commentId: text, authorId: text,
  parentCommentId: text.optional(), deliveryId: text.optional(), createdAt: z.iso.datetime().optional(),
});
export const delivery = z.strictObject({
  ...audience, deliveryId: text, commentId: text, senderId: text,
  status: z.enum(['pending', 'delivered', 'acknowledged', 'cancelled', 'expired', 'failed']),
  intent: z.enum(['ask', 'edit']), editScope: editScope.optional(), selectionSnapshot: snapshot,
  statusReason: text.optional(), receivedAt: z.iso.datetime().optional(),
  acknowledgedAt: z.iso.datetime().optional(), receiverId: text.optional(),
});
export const createComment = content.extend({ projectId: text });
export const sendComment = z.strictObject({
  projectId: text, ...audience, comment: content.optional(), commentId: text.optional(),
  intent: z.enum(['ask', 'edit']), editScope: editScope.optional(),
});
export const listComments = z.strictObject({ projectId: text, commentId: text.optional(), deliveryId: text.optional() });
export const deliveryRef = z.strictObject({ projectId: text, deliveryId: text });
export const reply = deliveryRef.extend({ message });
