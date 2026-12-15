import { fail } from './assets.js';
import type { ArtifactRef, OperationOutput } from '@open-ai4s/contracts';

export type Identity = {
  actorId: string;
  actorType?: 'human' | 'agent';
  hostId?: string;
  sessionId?: string;
  can(permission: string, projectId?: string, ref?: ArtifactRef,
    destination?: { targetHostId: string; targetSessionId: string }): boolean;
};

export type CurrentIdentity = () => Identity | undefined;

export type ViewerGrant = {
  actorId: string;
  viewerId: string;
  projectId: string;
  scene: ArtifactRef;
  capture(signal: AbortSignal): Promise<Omit<OperationOutput<'viewer.snapshot'>, 'sources'> & {
    projectId: string; structure: ArtifactRef;
  }>;
};

export type DeliveryAdapter = {
  projectId: string;
  targetHostId: string;
  targetSessionId: string;
  lookupIdentity(actorId: string): Identity | undefined;
  state(): 'online' | 'offline' | 'deleted';
  hasReceived(deliveryId: string): boolean;
  receive(envelope: OperationOutput<'comment.send'>): void;
};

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

export function checkRead(identity: Identity, projectId: string, ref: ArtifactRef) {
  if (identity.can('artifact:read', projectId, ref) !== true) {
    fail('PERMISSION_DENIED', 'Access to this revision or its sources is unavailable.');
  }
}
