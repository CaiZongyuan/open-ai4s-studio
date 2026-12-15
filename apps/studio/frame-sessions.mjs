import { randomBytes, randomUUID } from 'node:crypto';

// A dedicated embedded Studio listener serves one current grant. The host owns rotation.
export function frameSessions(origin, current) {
  const parent = new URL(origin);
  if (origin !== parent.origin || !['https:', 'http:'].includes(parent.protocol)) throw Error('Expected a host origin');
  let active;
  let generation = 0;
  const valid = grant => !!grant && grant === active && grant.expiresAt > Date.now() &&
    grant.workspaceId === current().workspaceId;
  function revoke() { generation++; active = undefined; }
  async function issue({ workspaceId, projectId, scene, expiresAt, access = 'read' }) {
    const client = current();
    if (workspaceId !== client.workspaceId || !['read', 'edit'].includes(access) ||
        !Number.isSafeInteger(expiresAt) || expiresAt <= Date.now() || expiresAt > Date.now() + 900000) {
      throw Error('Invalid editor scope or expiration');
    }
    const attempt = ++generation;
    const project = await client.projects.inspect({ projectId });
    if (scene) {
      const item = await client.artifacts.get({ projectId, ref: scene });
      if (item.kind !== 'scene') throw Error('Expected a fixed scene');
    }
    if (generation !== attempt || current() !== client || expiresAt <= Date.now()) throw Error('Session request expired');
    const grant = { sessionId: randomUUID(), workspaceId, projectId, expiresAt, access,
      secret: randomBytes(32).toString('base64url') };
    active = { ...grant, project: { projectId, name: project.name }, scene: scene && { ...scene } };
    return grant;
  }
  function authorize(headers) {
    if (!valid(active) || headers['x-editor-grant'] !== active.secret || headers['x-editor-session'] !== active.sessionId) return;
    return active;
  }
  return { issue, revoke, authorize, valid };
}
