import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';

export const hash = text => createHash('sha256').update(text).digest('hex');
export async function receive(cli, location, pin) {
  const common = ['--workspace', location.workspace, '--discovery-dir', location.discoveryDir, '--json'];
  async function call(args) {
    try {
      const { stdout } = await promisify(execFile)(process.execPath, [cli, ...args, ...common], { timeout: 15000 });
      return JSON.parse(stdout).output;
    } catch (error) {
      throw Error(JSON.parse(error.stderr).error.code);
    }
  }
  const { workspaceId } = await call(['workspace', 'inspect']);
  if (workspaceId !== pin.workspaceId) throw Error('WORKSPACE_MISMATCH');
  const { anchor } = await call(['selection', 'get', '--project', pin.projectId, '--id', pin.ref.id,
    '--revision', String(pin.ref.revision)]);
  return anchor;
}

export function summary(anchor) {
  return { revision: anchor.instance.structure.revision, instance: anchor.instance.instanceId,
    count: anchor.objectIds.length, digest: hash(JSON.stringify(anchor.objectIds)), sha256: anchor.instance.sha256 };
}
