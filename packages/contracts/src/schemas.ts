import { z } from 'zod';
import { mvs } from './mvs.js';

export const text = z.string().min(1);
export const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
export const revision = z.int().positive();
export const format = z.enum(['mmCIF', 'PDB']);
export const artifactRef = z.strictObject({ id: text, revision });
export const scopedRef = z.strictObject({ workspaceId: text, projectId: text, ref: artifactRef });
export const assetRef = z.strictObject({ assetId: text, sha256, byteLength: z.int().nonnegative(), mediaType: text });
export const project = z.strictObject({ projectId: text, name: text });
export const receipt = z.strictObject({
  receiptId: text, operationId: text, operationVersion: text, requestDigest: sha256,
  resultRefs: z.array(artifactRef), warnings: z.array(text), eventSequence: z.int().nonnegative().optional(),
});
export const instance = z.strictObject({
  structure: artifactRef, sha256, modelId: text, assemblyId: text.optional(), operatorId: text.optional(),
  instanceId: text, frameId: text, unit: z.literal('angstrom'),
});
export const molecularAnchor = z.strictObject({
  kind: z.literal('molecular-object'), parserVersion: text, instance, objectIds: z.array(text).min(1),
  granularity: z.enum(['atom', 'residue', 'chain', 'component']),
});
export const structure = z.strictObject({
  format, parserVersion: text, indexVersion: text, instance, atomCount: z.int().positive(),
});
export const selection = z.strictObject({ anchor: molecularAnchor });
export const annotation = z.strictObject({ anchor: molecularAnchor, text, label: text });
const endpoint = z.union([molecularAnchor, artifactRef]);
export const endpoints = z.strictObject({ from: endpoint, to: endpoint });
export const measurement = z.strictObject({
  from: molecularAnchor, to: molecularAnchor,
  value: z.number().nonnegative(), unit: z.literal('angstrom'), frameId: text, algorithmVersion: text,
});
export const scene = z.strictObject({
  structure: artifactRef, selection: artifactRef.optional(), annotations: z.array(artifactRef),
  measurements: z.array(artifactRef), display: z.record(text, z.json()),
  mvs: mvs.optional(), comparison: artifactRef.optional(),
});
const schemaVersionNumber = z.int().positive();
const provenance = z.strictObject({
  actorId: text, createdAt: z.iso.datetime({ offset: true }), operationId: text, operationVersion: text,
  engineVersion: text.optional(), inputs: z.array(artifactRef), parametersHash: sha256, externalRunId: text.optional(),
});
const artifactEnvelopeBase = z.strictObject({
  schemaVersion: schemaVersionNumber, ...artifactRef.shape, name: text,
  sources: z.array(artifactRef), assets: z.array(assetRef), restoredFrom: artifactRef.optional(),
  provenance,
});
export function versionedEnvelope<const V extends number>(version: V) {
  return artifactEnvelopeBase.extend({ schemaVersion: z.literal(version) });
}
const envelope = versionedEnvelope(1);

const display = z.strictObject({
  accession: text, source: text, version: text, numbering: text,
  rows: z.array(z.strictObject({
    rowId: text, number: text, label: text, chain: text.optional(), conformer: text.optional(), stereo: text.optional(),
    position: z.tuple([z.number(), z.number()]).optional(),
  })).min(1),
});
const sequence = display.extend({ kind: z.literal('sequence'), features: z.array(z.strictObject({
  rowId: text, label: text,
})).optional() });
const chemical = display.extend({ kind: z.literal('chemical'), edges: z.array(z.strictObject({
  from: text, to: text, label: text,
})).optional() });
export const displayFile = z.discriminatedUnion('kind', [sequence, chemical]);
export const pair = z.strictObject({ rowId: text, objectId: text });
export const mapping = z.strictObject({
  from: artifactRef, to: artifactRef, direction: z.literal('resource-to-structure'), source: text, method: text,
  pairs: z.array(pair), coverage: z.strictObject({ matched: z.int().nonnegative(), total: z.int().positive() }),
  rows: z.array(z.discriminatedUnion('status', [
    pair.extend({ status: z.literal('unique') }),
    z.strictObject({ rowId: text, status: z.literal('missing'), reason: z.enum(['no-pair', 'unknown-object']) }),
    z.strictObject({ rowId: text, status: z.literal('ambiguous'), reason: z.enum(['duplicate-row', 'multiple-pairs', 'reverse-collision']) }),
  ])),
});

export const comparisonRecord = z.strictObject({
  from: artifactRef, to: artifactRef, source: text, method: text, version: text,
  objectIds: z.array(text).min(1), pairs: z.array(pair),
  transform: z.strictObject({
    direction: z.enum(['from-to', 'unknown']).optional(), unit: text.optional(),
    fromFrame: text.optional(), toFrame: text.optional(), matrix: z.array(z.number()).length(16),
  }).optional(),
});
export const comparison = comparisonRecord.extend({
  fromDigest: sha256, toDigest: sha256, rows: mapping.shape.rows,
  coverage: mapping.shape.coverage.extend({ missing: z.int().nonnegative(), ambiguous: z.int().nonnegative() }),
  mode: z.enum(['side-by-side', 'overlay']), reasons: z.array(text),
});

export const decision = z.strictObject({
  candidateId: text, digest: sha256, reviewerId: text, decidedAt: z.iso.datetime(),
  status: z.enum(['accepted', 'rejected']), reason: text.optional(), resultRef: artifactRef.optional(),
});
const researchRecord = z.strictObject({
  observation: z.strictObject({
    observationId: text, createdAt: z.iso.datetime(), observerId: text,
    completeness: z.enum(['complete', 'partial']), warnings: z.array(text),
    items: z.array(z.strictObject({
      operationId: text, operationVersion: text, status: text, evidence: z.array(artifactRef),
      digest: sha256.optional(), code: text.optional(), reason: text.optional(),
    })),
  }),
  review: z.strictObject({
    deliveryId: text, commentId: text, snapshotId: text, baseline: artifactRef, proposalAuthor: text,
    submittedAt: z.iso.datetime(), decision, receipts: z.array(receipt), externalRunId: text.optional(),
  }).optional(),
  unavailable: z.array(z.strictObject({ field: text, code: z.enum(['NOT_FOUND', 'PERMISSION_DENIED']) })),
});

export const evidenceClass = z.enum(['experimental', 'computational', 'database', 'literature', 'human-annotation', 'unknown']);
export const resultManifest = z.strictObject({
  schemaVersion: z.literal(1), sourceKind: evidenceClass, title: text,
  inputs: z.array(artifactRef).min(1), files: z.array(assetRef).min(1),
  producer: z.strictObject({ name: text, version: text.optional(), externalRunId: text.optional() }),
  sourceUri: text.optional(), methodReference: text.optional(), mapping: artifactRef.optional(),
  metrics: z.array(z.strictObject({
    key: text, label: text, definition: text, unit: text.optional(),
    direction: z.enum(['higher', 'lower', 'none']).optional(), value: z.number().optional(), uncertainty: text.optional(),
  })),
  limitations: z.array(text).optional(),
});
export type ResultManifest = z.infer<typeof resultManifest>;
export const resultFile = z.array(z.strictObject({
  rowId: text, targetRowId: text.optional(),
  values: z.record(text, z.union([z.string(), z.number(), z.boolean(), z.null()])),
})).min(1);
export const result = z.strictObject({
  manifest: resultManifest,
  fields: z.array(z.strictObject({ key: text, semantics: z.enum(['declared', 'unknown']) })),
  rows: z.array(resultFile.element.extend({
    assetId: text, link: z.discriminatedUnion('status', [
      z.strictObject({ status: z.literal('unique'), objectId: text }),
      z.strictObject({ status: z.enum(['missing', 'ambiguous']), reason: text }),
    ]),
  })),
});

const citation = z.string().trim().min(1);
export const evidenceInput = z.strictObject({
  result: artifactRef, rowId: text, fieldKey: text.optional(), anchor: molecularAnchor.optional(),
  sourceKind: evidenceClass, source: citation, sourceVersion: citation.optional(),
  retrievedAt: z.union([z.iso.date(), z.iso.datetime({ offset: true })]).optional(),
  interpretation: citation, limitations: z.array(citation),
});
export const evidence = evidenceInput.extend({
  file: assetRef, resultSourceKind: evidenceClass, producer: resultManifest.shape.producer,
  link: result.shape.rows.element.shape.link,
  field: result.shape.fields.element.extend({
    value: resultFile.element.shape.values.valueType, metric: resultManifest.shape.metrics.element.optional(),
  }).optional(),
});

export type SchemaReadAdapter<T = Artifact> = (document: unknown) => T;
export type KindSchemaSpec<K extends string = string, T = unknown> = {
  readonly kind: K;
  readonly defaultSchemaVersion: number;
  readonly supportedSchemaVersions: readonly number[];
  readonly migration: string;
  readonly versions: Readonly<Record<number, z.ZodType<T>>>;
  readonly readAdapters?: Readonly<Record<number, SchemaReadAdapter<T>>>;
};

export type ArtifactSchemaParseResult<T = Artifact> =
  | { success: true; data: T }
  | { success: false; error: z.ZodError; reason: 'invalid-envelope' | 'unknown-kind' | 'unsupported-version' | 'invalid-payload' };

export type ArtifactSchemaRegistry<T = Artifact> = {
  readonly specs: readonly KindSchemaSpec<string, T>[];
  get(kind: string): KindSchemaSpec<string, T> | undefined;
  defaultVersion(kind: string): number;
  supportedVersions(kind: string): readonly number[];
  supports(kind: string, schemaVersion: number): boolean;
  schemaFor(kind: string, schemaVersion?: number): z.ZodType<T>;
  safeParse(value: unknown): ArtifactSchemaParseResult<T>;
  parse(value: unknown): T;
  safeRead(value: unknown): ArtifactSchemaParseResult<T>;
  read(value: unknown): T;
  extend<U = T>(overrides: readonly KindSchemaSpec<string, U>[]): ArtifactSchemaRegistry<T | U>;
};

const headerSchema = z.object({
  kind: text,
  schemaVersion: schemaVersionNumber,
});

function validateKindSpec<K extends string, T>(spec: KindSchemaSpec<K, T>) {
  if (!spec.kind.trim()) throw new Error('Artifact kind must be non-empty');
  if (!spec.supportedSchemaVersions.length) throw new Error('Kind ' + spec.kind + ' must declare supported schema versions');
  const seen = new Set<number>();
  for (const version of spec.supportedSchemaVersions) {
    if (!Number.isSafeInteger(version) || version < 1) {
      throw new Error('Invalid schemaVersion ' + version + ' for kind ' + spec.kind);
    }
    if (seen.has(version)) throw new Error('Duplicate schemaVersion ' + version + ' for kind ' + spec.kind);
    seen.add(version);
    if (!spec.versions[version]) throw new Error('Missing schema for ' + spec.kind + '@v' + version);
  }
  if (!seen.has(spec.defaultSchemaVersion)) {
    throw new Error('Default schemaVersion ' + spec.defaultSchemaVersion + ' unsupported for kind ' + spec.kind);
  }
  function checkDeclared(record: Readonly<Record<number, unknown>>, label: string) {
    for (const key of Object.keys(record)) {
      if (!seen.has(Number(key))) throw new Error('Undeclared schemaVersion ' + key + ' in ' + label + ' for kind ' + spec.kind);
    }
  }
  checkDeclared(spec.versions, 'versions');
  if (spec.readAdapters) checkDeclared(spec.readAdapters, 'readAdapters');
}

function schemaIssue(path: string[], message: string) {
  return new z.ZodError([{ code: 'custom', path, message }]);
}

export function createArtifactSchemaRegistry<T = Artifact>(
  specs: readonly KindSchemaSpec<string, T>[],
): ArtifactSchemaRegistry<T> {
  const byKind = new Map<string, KindSchemaSpec<string, T>>();
  const frozenSpecs: KindSchemaSpec<string, T>[] = [];
  for (const spec of specs) {
    if (byKind.has(spec.kind)) throw new Error('Duplicate kind schema ' + spec.kind);
    validateKindSpec(spec);
    const normalized: KindSchemaSpec<string, T> = {
      ...spec,
      supportedSchemaVersions: [...spec.supportedSchemaVersions].sort((a, b) => a - b),
      versions: { ...spec.versions },
      ...(spec.readAdapters ? { readAdapters: { ...spec.readAdapters } } : {}),
    };
    byKind.set(spec.kind, normalized);
    frozenSpecs.push(normalized);
  }

  function requireSpec(kind: string) {
    const spec = byKind.get(kind);
    if (!spec) throw new Error('Unknown artifact kind ' + kind);
    return spec;
  }

  function safeParse(value: unknown): ArtifactSchemaParseResult<T> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return { success: false, error: schemaIssue([], 'Expected artifact object.'), reason: 'invalid-envelope' };
    }
    const header = headerSchema.safeParse(value);
    if (!header.success) {
      const hasKindIssue = header.error.issues.some(issue => issue.path[0] === 'kind');
      const hasVersionIssue = header.error.issues.some(issue => issue.path[0] === 'schemaVersion');
      const reason = hasKindIssue ? 'unknown-kind' : hasVersionIssue ? 'unsupported-version' : 'invalid-envelope';
      return { success: false, error: header.error, reason };
    }
    const { kind, schemaVersion } = header.data;
    const spec = byKind.get(kind);
    if (!spec) {
      return { success: false, error: schemaIssue(['kind'], 'Unknown artifact kind ' + kind), reason: 'unknown-kind' };
    }
    const schema = spec.versions[schemaVersion];
    if (!schema) {
      return {
        success: false,
        error: schemaIssue(['schemaVersion'], 'Unsupported schemaVersion ' + schemaVersion + ' for kind ' + kind),
        reason: 'unsupported-version',
      };
    }
    const parsed = schema.safeParse(value);
    if (!parsed.success) return { success: false, error: parsed.error, reason: 'invalid-payload' };
    return { success: true, data: parsed.data };
  }

  function parse(value: unknown): T {
    const result = safeParse(value);
    if (!result.success) throw result.error;
    return result.data;
  }

  function safeRead(value: unknown): ArtifactSchemaParseResult<T> {
    const parsed = safeParse(value);
    if (!parsed.success) return parsed;
    const { kind, schemaVersion } = parsed.data as { kind: string; schemaVersion: number };
    const adapter = byKind.get(kind)?.readAdapters?.[schemaVersion];
    if (!adapter) return parsed;
    const adapted = adapter(structuredClone(parsed.data));
    return safeParse(adapted);
  }

  function read(value: unknown): T {
    const result = safeRead(value);
    if (!result.success) throw result.error;
    return result.data;
  }

  return {
    specs: frozenSpecs,
    get: kind => byKind.get(kind),
    defaultVersion: kind => requireSpec(kind).defaultSchemaVersion,
    supportedVersions: kind => requireSpec(kind).supportedSchemaVersions,
    supports: (kind, version) => Boolean(byKind.get(kind)?.versions[version]),
    schemaFor(kind, version) {
      const spec = requireSpec(kind);
      const target = version ?? spec.defaultSchemaVersion;
      const schema = spec.versions[target];
      if (!schema) throw new Error('Unsupported schemaVersion ' + target + ' for kind ' + kind);
      return schema;
    },
    safeParse,
    parse,
    safeRead,
    read,
    extend<U = T>(overrides: readonly KindSchemaSpec<string, U>[]): ArtifactSchemaRegistry<T | U> {
      const merged = new Map<string, KindSchemaSpec<string, T | U>>(
        frozenSpecs.map(spec => [spec.kind, spec as KindSchemaSpec<string, T | U>]),
      );
      for (const spec of overrides) merged.set(spec.kind, spec as KindSchemaSpec<string, T | U>);
      return createArtifactSchemaRegistry([...merged.values()]);
    },
  };
}

const builtInArtifactSchemas = [
  envelope.extend({ kind: z.literal('structure'), payload: structure }),
  envelope.extend({ kind: z.literal('selection'), payload: selection }),
  envelope.extend({ kind: z.literal('annotation'), payload: annotation }),
  envelope.extend({ kind: z.literal('measurement'), payload: measurement }),
  envelope.extend({ kind: z.literal('scene'), payload: scene }),
  envelope.extend({ kind: z.literal('sequence'), payload: sequence }),
  envelope.extend({ kind: z.literal('chemical'), payload: chemical }),
  envelope.extend({ kind: z.literal('mapping'), payload: mapping }),
  envelope.extend({ kind: z.literal('comparison'), payload: comparison }),
  envelope.extend({ kind: z.literal('research-record'), payload: researchRecord }),
  envelope.extend({ kind: z.literal('result'), payload: result }),
  envelope.extend({ kind: z.literal('evidence'), payload: evidence }),
] as const;

export const artifact = z.discriminatedUnion('kind', builtInArtifactSchemas);
export const kinds = artifact.options.map(schema => schema.shape.kind.value);
export const artifactSchemas: ArtifactSchemaRegistry<Artifact> = createArtifactSchemaRegistry<Artifact>(
  builtInArtifactSchemas.map(schema => ({
    kind: schema.shape.kind.value,
    defaultSchemaVersion: 1,
    supportedSchemaVersions: [1],
    migration: 'preserve-v1',
    versions: { 1: schema as unknown as z.ZodType<Artifact> },
  })),
);
export const errorCode = z.enum([
  'INVALID_INPUT', 'NOT_FOUND', 'PERMISSION_DENIED', 'UNSUPPORTED_FORMAT', 'UNSUPPORTED_ASSEMBLY',
  'UNRESOLVED_SELECTION', 'AMBIGUOUS_MAPPING', 'FRAME_MISMATCH', 'WORKSPACE_BUSY', 'REVISION_CONFLICT',
  'CANDIDATE_ALREADY_DECIDED', 'LIMIT_EXCEEDED', 'VIEWER_UNAVAILABLE', 'CANCELLED',
]);
export const operationError = z.strictObject({
  code: errorCode, message: text, missing: z.array(text),
  decision: decision.optional(),
  conflict: z.strictObject({ currentRef: artifactRef, expectedRevision: revision, requestDigest: sha256 }).optional(),
});

export type ArtifactRef = z.infer<typeof artifactRef>;
export type ScopedRef = z.infer<typeof scopedRef>;
export type AssetRef = z.infer<typeof assetRef>;
export type Project = z.infer<typeof project>;
export type Receipt = z.infer<typeof receipt>;
export type MolecularAnchor = z.infer<typeof molecularAnchor>;
export type Artifact = z.infer<typeof artifact>;
export type OperationError = z.infer<typeof operationError>;
