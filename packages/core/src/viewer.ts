import { randomUUID } from 'node:crypto';
import type { Artifact, ArtifactRef, OperationInput, OperationOutput } from '@open-ai4s/contracts';
import { requireIdentity, type CurrentIdentity, type ViewerGrant } from './access.js';
import { fail } from './assets.js';
import { resolveSelection } from './selection.js';
import type { openStore } from './store.js';

type Input = OperationInput<'viewer.snapshot'>;
type Image = OperationOutput<'viewer.snapshot'>;

function unavailable(): never {
  fail('VIEWER_UNAVAILABLE', 'Connect an authorized viewer for this scene and retry.', ['viewerId']);
}

export function viewerBridge(storage: ReturnType<typeof openStore>, currentIdentity?: CurrentIdentity) {
  const grants = new Map<string, ViewerGrant & { controller: AbortController; generation: string }>();
  function attach(input: ViewerGrant) {
    const { actorId, projectId, viewerId, capture } = input;
    if (!actorId || !projectId || !viewerId || typeof capture !== 'function') fail('INVALID_INPUT', 'Incomplete viewer grant.');
    const controller = new AbortController();
    const grant = { actorId, projectId, viewerId, capture, scene: { ...input.scene }, controller, generation: randomUUID() };
    grants.get(viewerId)?.controller.abort();
    grants.set(viewerId, grant);
    return () => {
      controller.abort();
      if (grants.get(viewerId) === grant) grants.delete(viewerId);
    };
  }

  function generation(viewerId?: string) {
    return viewerId ? grants.get(viewerId)?.generation : undefined;
  }

  function snapshot(input: Input, actorId: string, epoch: string | undefined, refs?: ArtifactRef[]): Promise<Image> {
    const { projectId, viewerId, maxBytes = 1048576, maxPixels = 2073600 } = input;
    if (!maxPixels || maxBytes > 1048576) fail('LIMIT_EXCEEDED', 'Check pixel and byte limits.', ['maxPixels', 'maxBytes']);
    const grant = viewerId && grants.get(viewerId);
    if (!grant || epoch !== grant.generation || grant.projectId !== projectId || grant.actorId !== actorId) unavailable();
    const { scene, controller, capture } = grant;
    const stored = storage.readRevision(projectId, scene);
    if (!('kind' in stored) || stored.kind !== 'scene') unavailable();
    const sources = [scene, ...stored.sources];
    const structure = stored.payload.structure;
    let structureDoc: Artifact;
    try {
      structureDoc = storage.readArtifactDocument(projectId, structure);
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'NOT_FOUND' &&
          'missing' in error && Array.isArray(error.missing) && error.missing.includes('provenance')) {
        unavailable();
      }
      throw error;
    }
    if (structureDoc.kind !== 'structure') unavailable();
    const { instance } = structureDoc.payload;
    if (refs?.some(ref => sources.some(source => source.id === ref.id && source.revision !== ref.revision))) unavailable();
    const check = () => {
      if (controller.signal.aborted) unavailable();
      const user = requireIdentity(currentIdentity);
      if (user.actorId !== actorId || !user.can('project:read', projectId) || !user.can('viewer:snapshot', projectId) ||
          !user.can('artifact:read', projectId) || sources.some(ref => !user.can('artifact:read', projectId, ref))) {
        fail('PERMISSION_DENIED', 'View access has changed.');
      }
    };
    check();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
    const stopped = new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    return Promise.race([Promise.resolve().then(() => capture(signal)), stopped]).catch(unavailable).then(frame => {
      check();
      if (frame.projectId !== projectId || frame.viewerId !== viewerId ||
          frame.scene.id !== scene.id || frame.scene.revision !== scene.revision) unavailable();
      if (frame.structure.id !== structure.id || frame.structure.revision !== structure.revision || frame.frameId !== instance.frameId) unavailable();
      if (frame.selection) {
        if (frame.selection.instance.frameId !== instance.frameId) unavailable();
        resolveSelection(storage, { projectId, anchor: frame.selection });
      }
      const { structure: _, projectId: scope, ...pixels } = frame;
      const image = { ...pixels, sources };
      if (image.width * image.height > maxPixels || Buffer.byteLength(JSON.stringify(image)) > maxBytes) {
        fail('LIMIT_EXCEEDED', 'Reduce the capture size or raise the budget.', ['maxPixels', 'maxBytes']);
      }
      return image;
    });
  }
  function clear() {
    for (const grant of grants.values()) grant.controller.abort();
    grants.clear();
  }
  return { attach, snapshot, generation, clear };
}
