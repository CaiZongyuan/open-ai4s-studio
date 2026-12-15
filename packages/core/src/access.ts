import { fail } from './assets.js';
import type { ArtifactRef } from '@open-ai4s/contracts';

export type Identity = {
  actorId: string;
  can(permission: string, projectId?: string, ref?: ArtifactRef,
    destination?: { targetHostId: string; targetSessionId: string }): boolean;
};

export type CurrentIdentity = () => Identity | undefined;

export function requireIdentity(currentIdentity?: CurrentIdentity) {
  const identity = currentIdentity?.();
  if (typeof identity?.actorId !== 'string' || !identity.actorId.trim() || typeof identity.can !== 'function') {
    fail('PERMISSION_DENIED', 'A current host identity is required.');
  }
  return identity;
}

export function authorize(identity: Identity, permission: string, projectId?: string) {
  if (identity.can(permission, projectId) !== true) {
    fail('PERMISSION_DENIED', 'The current identity lacks permission.');
  }
}
