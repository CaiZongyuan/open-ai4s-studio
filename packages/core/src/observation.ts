import { randomUUID } from 'node:crypto';
import type { Artifact, ArtifactRef, OperationInput, OperationOutput } from '@open-ai4s/contracts';
import type { Identity } from './access.js';
import { fail } from './assets.js';

type Request = OperationInput<'observation.bundle'>;
type Bundle = OperationOutput<'observation.bundle'>;
type Item = Bundle['items'][number];
type Baseline = {
  observationId: string;
  createdAt: string;
  actorId: string;
  projectId: string;
  refs: ArtifactRef[];
  visual: boolean;
  viewerId?: string;
};

const maxPageBytes = 1024 * 1024;
const maxPageSize = 50;
const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));

export function snapshot(input: OperationInput<'viewer.snapshot'>): OperationOutput<'viewer.snapshot'> {
  if (input.maxPixels === 0 || (input.maxBytes ?? 0) > maxPageBytes) {
    fail('LIMIT_EXCEEDED', 'Provide a positive pixel budget and at most 1 MiB.', ['maxPixels', 'maxBytes']);
  }
  fail('VIEWER_UNAVAILABLE', 'Connect an authorized viewer and retry.', ['viewerId']);
}

export function observations(
  list: (projectId: string) => ArtifactRef[],
  get: (input: OperationInput<'artifact.get'>) => Artifact,
  version: string,
) {
  // A cursor holds only a position and immutable references. Recheck grants on every read.
  const pages = new Map<string, { baseline: Baseline; offset: number }>();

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
    };
    return { baseline, offset: 0 };
  }

  function observe(baseline: Baseline, offset: number, identity: Identity, input: Request): Item {
    const { projectId, viewerId } = baseline;
    const ref = baseline.refs[offset];
    const operationId = ref ? 'artifact.get' : 'viewer.snapshot';
    const permission = ref ? 'artifact:read' : 'viewer:snapshot';
    const common = { operationId, operationVersion: version } as const;
    if (identity.can(permission, projectId, ref) !== true) {
      return { ...common, status: 'denied', code: 'PERMISSION_DENIED', evidence: [], reason: 'Request access and retry.' };
    }
    try {
      if (ref) return { ...common, status: 'ok', evidence: [ref], artifact: get({ projectId, ref }) };
      const image = snapshot({ projectId, viewerId, maxBytes: input.maxBytes, maxPixels: input.maxPixels });
      return { ...common, status: 'ok', image, evidence: image.sources };
    } catch (error) {
      if (!(error instanceof Error && 'code' in error)) throw error;
      const { code, message: reason } = error;
      if (code === 'NOT_FOUND') return { ...common, status: 'missing', code, evidence: [ref], reason };
      if (code === 'VIEWER_UNAVAILABLE') return { ...common, status: 'unavailable', code, evidence: [], reason };
      if (code === 'LIMIT_EXCEEDED') return { ...common, status: 'limit', code, evidence: [], reason };
      throw error;
    }
  }

  function bundle(input: Request, identity: Identity): Bundle {
    const { pageSize = 20, maxBytes = 65536 } = input;
    if (pageSize > maxPageSize || maxBytes > maxPageBytes) {
      fail('LIMIT_EXCEEDED', 'Use at most 50 items and 1 MiB per page.', ['pageSize', 'maxBytes']);
    }
    const { baseline, offset } = start(input, identity.actorId);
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
      const item = observe(baseline, i, identity, input);
      items.push(item);
      if (bytes(page()) <= maxBytes) continue;
      items.pop();
      if (items.length) break;
      items.push({
        operationId: item.operationId, operationVersion: version, evidence: item.evidence,
        status: 'limit', code: 'LIMIT_EXCEEDED', reason: 'Retry the reference with a larger byte budget.',
      });
      break;
    }
    const result = page();
    if (bytes(result) > maxBytes) fail('LIMIT_EXCEEDED', 'Increase the byte budget for the page envelope.', ['maxBytes']);
    if (result.nextCursor) {
      pages.set(cursor, { baseline, offset: offset + items.length });
      if (pages.size > 128) pages.delete(pages.keys().next().value!);
    }
    return result;
  }
  return { bundle, clear: () => pages.clear() };
}
