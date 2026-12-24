import { randomUUID } from 'node:crypto';
import type { Artifact, ArtifactRef, OperationInput, OperationOutput } from '@open-ai4s/contracts';
import { requireIdentity, type CurrentIdentity, type Identity } from './access.js';
import { digest, fail } from './assets.js';
import type { viewerBridge } from './viewer.js';

type Request = OperationInput<'observation.bundle'>;
type Bundle = OperationOutput<'observation.bundle'>;
type Item = Bundle['items'][number];
type Evidence = Extract<Artifact, { kind: 'research-record' }>['payload']['observation'];
type Baseline = {
  observationId: string;
  createdAt: string;
  actorId: string;
  projectId: string;
  refs: ArtifactRef[];
  visual: boolean;
  viewerId?: string;
  epoch?: string;
};

const maxPageBytes = 1024 * 1024;
const maxPageSize = 50;
const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));

export function observations(
  list: (projectId: string) => ArtifactRef[],
  get: (input: OperationInput<'artifact.get'>) => Artifact,
  versionOf: string | ((operationId: string) => string),
  bridge: ReturnType<typeof viewerBridge>,
  currentIdentity?: CurrentIdentity,
) {
  const resolveVersion = typeof versionOf === 'function' ? versionOf : () => versionOf;
  // A cursor holds only a position and immutable references. Recheck grants on every read.
  const pages = new Map<string, { baseline: Baseline; offset: number }>();
  const evidence = new Map<string, { projectId: string; observation: Evidence }>();

  function recorded(projectId: string, observationId: string, actorId: string) {
    const cached = evidence.get(observationId);
    if (!cached || cached.projectId !== projectId || cached.observation.observerId !== actorId) {
      fail('NOT_FOUND', 'Observe the fixed inputs again before archiving.', ['observationId']);
    }
    return cached.observation;
  }

  function start(input: Request, actorId: string) {
    if (input.cursor) {
      const page = pages.get(input.cursor);
      if (!page || page.baseline.actorId !== actorId || page.baseline.projectId !== input.projectId) {
        fail('NOT_FOUND', 'Restart the observation in the original project.', ['cursor']);
      }
      if (input.refs || input.visual !== undefined || input.viewerId !== undefined) {
        fail('INVALID_INPUT', 'Only pagination and budgets can change on continuation.', ['cursor']);
      }
      return page;
    }
    const refs = input.refs ?? list(input.projectId);
    if (refs.length > 4096) fail('LIMIT_EXCEEDED', 'Request at most 4096 references.', ['refs']);
    const baseline: Baseline = {
      observationId: randomUUID(), createdAt: new Date().toISOString(), actorId,
      projectId: input.projectId, refs, visual: input.visual ?? false, viewerId: input.viewerId,
      epoch: bridge.generation(input.viewerId),
    };
    return { baseline, offset: 0 };
  }

  function observe(baseline: Baseline, offset: number, identity: Identity, capture: () => OperationOutput<'viewer.snapshot'>): Item {
    const { projectId } = baseline;
    const ref = baseline.refs[offset];
    const operationId = ref ? 'artifact.get' : 'viewer.snapshot';
    const permission = ref ? 'artifact:read' : 'viewer:snapshot';
    const common = { operationId, operationVersion: resolveVersion(operationId) } as const;
    if (identity.can(permission, projectId, ref) !== true) {
      return { ...common, status: 'denied', code: 'PERMISSION_DENIED', evidence: [], reason: 'Request access and retry.' };
    }
    try {
      if (ref) return { ...common, status: 'ok', evidence: [ref], artifact: get({ projectId, ref }) };
      const image = capture();
      return { ...common, status: 'ok', image, evidence: image.sources };
    } catch (error) {
      if (!(error instanceof Error && 'code' in error)) throw error;
      const { code, message: reason } = error;
      if (code === 'NOT_FOUND') return { ...common, status: 'missing', code, evidence: ref ? [ref] : [], reason };
      if (code === 'PERMISSION_DENIED') return { ...common, status: 'denied', code, evidence: [], reason };
      if (code === 'VIEWER_UNAVAILABLE') return { ...common, status: 'unavailable', code, evidence: [], reason };
      if (code === 'LIMIT_EXCEEDED') return { ...common, status: 'limit', code, evidence: [], reason };
      throw error;
    }
  }

  function bundle(input: Request, identity: Identity) {
    const { pageSize = 20, maxBytes = 65536 } = input;
    if (pageSize > maxPageSize || maxBytes > maxPageBytes) {
      fail('LIMIT_EXCEEDED', 'Use at most 50 items and 1 MiB per page.', ['pageSize', 'maxBytes']);
    }
    const { baseline, offset } = start(input, identity.actorId);
    const { projectId, viewerId, actorId, epoch, refs } = baseline;
    if (baseline.visual && offset + pageSize > refs.length && identity.can('viewer:snapshot', projectId)) {
      const finish = (capture: () => OperationOutput<'viewer.snapshot'>) => {
        const user = requireIdentity(currentIdentity);
        if (actorId !== user.actorId || !user.can('project:read', projectId) || !user.can('artifact:read', projectId)) {
          fail('PERMISSION_DENIED', 'Observation scope changed.');
        }
        return assemble(baseline, offset, user, pageSize, maxBytes, capture);
      };
      try {
        return bridge.snapshot({ projectId, viewerId, maxBytes, maxPixels: input.maxPixels }, actorId, epoch, refs)
          .then(image => finish(() => image), error => finish(() => { throw error; }));
      } catch (error) { return finish(() => { throw error; }); }
    }
    return assemble(baseline, offset, identity, pageSize, maxBytes, () => fail('VIEWER_UNAVAILABLE', 'No live view.'));
  }

  function assemble(baseline: Baseline, offset: number, identity: Identity, pageSize: number, maxBytes: number,
    capture: () => OperationOutput<'viewer.snapshot'>): Bundle {
    const { observationId, createdAt } = baseline;
    const total = baseline.refs.length + Number(baseline.visual);
    const cursor = randomUUID();
    const items: Item[] = [];
    function page(): Bundle {
      const warnings = items.flatMap(item => item.code ? [item.code] : []);
      const more = offset + items.length < total;
      return {
        observationId, createdAt, items, warnings,
        completeness: more || warnings.length ? 'partial' : 'complete',
        ...(more ? { nextCursor: cursor } : {}),
      };
    }
    for (let i = offset; i < Math.min(total, offset + pageSize); i++) {
      const item = observe(baseline, i, identity, capture);
      items.push(item);
      if (bytes(page()) <= maxBytes) continue;
      items.pop();
      if (items.length) break;
      items.push({
        operationId: item.operationId, operationVersion: item.operationVersion, evidence: item.evidence,
        status: 'limit', code: 'LIMIT_EXCEEDED', reason: 'Retry the reference with a larger byte budget.',
      });
      break;
    }
    const result = page();
    if (bytes(result) > maxBytes) fail('LIMIT_EXCEEDED', 'Increase the byte budget for the page envelope.', ['maxBytes']);
    const previous = evidence.get(observationId)?.observation.items ?? [];
    if (previous.length === offset) {
      const summaries = items.map(({ artifact, image, ...item }) => ({
        ...structuredClone(item), digest: artifact || image ? digest(JSON.stringify(artifact ?? image)) : undefined,
      }));
      const combined = [...previous, ...summaries];
      const warnings = combined.flatMap(item => item.code ? [item.code] : []);
      if (result.nextCursor) warnings.push('MORE_PAGES');
      evidence.set(observationId, { projectId: baseline.projectId, observation: {
        observationId, createdAt, observerId: baseline.actorId, items: combined,
        completeness: warnings.length ? 'partial' : 'complete', warnings,
      } });
      if (evidence.size > 128) evidence.delete(evidence.keys().next().value!);
    }
    if (result.nextCursor) {
      pages.set(cursor, { baseline, offset: offset + items.length });
      if (pages.size > 128) pages.delete(pages.keys().next().value!);
    }
    return result;
  }
  return { bundle, recorded, clear() { pages.clear(); evidence.clear(); } };
}
