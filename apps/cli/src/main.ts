#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { text } from 'node:stream/consumers';
import { parseArgs } from 'node:util';
import { connectWorkspace } from '@open-ai4s/sdk';
import { discoverService, startService } from '@open-ai4s/server';

const help = `sci-artifact [command] --workspace <directory> [--discovery-dir <directory>] [--json]

  serve
  workspace inspect [--project <id>] [--include-operations]
  project list
  project create --name <name>
  structure import <file.cif|file.pdb> --project <id> [--name <name>] [--model <id>] [--assembly <id>] [--operator <id>] [--parser-version <ver>] [--license <license>] [--redistribution <allowed|restricted>] [--source <source>]
  selection get --project <id> --id <id> --revision <number>
  operation list [--project <id>] [--detail <full|summary>|--summary]
  operation describe <operation> [--project <id>] [--version <version>]
  operation call <operation> --input <file|-> [--version <version>]

Use --input - for JSON from stdin. Default workspace is the current directory.
Writes reuse a key derived from the operation and input. Use --idempotency-key <key>
to distinguish intentional duplicate writes. Exit codes: 0 success, 2 invalid input,
3 busy workspace, 4 access denied, 1 other failure.`;

const string = { type: 'string' } as const;
function usage(message: string): never {
  throw Object.assign(new Error(message), { code: 'INVALID_INPUT' });
}

function required(value: string | undefined, name: string) {
  if (!value?.trim()) usage('Provide ' + name + '. See sci-artifact --help.');
  return value;
}

async function readInput(path: string) {
  try {
    const source = path === '-' ? await text(process.stdin) : await readFile(path, 'utf8');
    return JSON.parse(source.replace(/^\uFEFF/, ''));
  } catch {
    usage('Expected readable JSON input.');
  }
}

function write(value: unknown, json: boolean) {
  console.log(JSON.stringify(value, null, json ? undefined : 2));
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' }, json: { type: 'boolean', default: false },
      workspace: string, 'discovery-dir': string, project: string, name: string,
      input: string, version: string, 'idempotency-key': string, id: string, revision: string,
      model: string, assembly: string, operator: string, 'parser-version': string,
      license: string, redistribution: string, source: string,
      detail: string, summary: { type: 'boolean', default: false }, 'include-operations': { type: 'boolean', default: false },
    },
  });
  if (values.help || !positionals.length) {
    if (values.json) write({ help }, true);
    else console.log(help);
    return;
  }
  const [group, action, argument] = positionals;
  const command = positionals.slice(0, 2).join(' ');
  const needsArgument = ['operation call', 'operation describe', 'structure import'].includes(command);
  if (positionals.length > (needsArgument ? 3 : 2)) usage('Unexpected argument.');
  const location = { workspace: values.workspace ?? process.cwd(), discoveryDir: values['discovery-dir'] };
  const requestedVersion = values.version;
  const scope = values.project ? { projectId: values.project } : {};
  let id = group + '.' + action;
  let input: unknown;
  let upload: { bytes: Uint8Array; projectId: string } | undefined;
  switch (command) {
    case 'serve':
    case 'project list':
      input = {};
      break;
    case 'workspace inspect':
      input = values['include-operations'] ? { ...scope, includeOperations: true } : { ...scope };
      break;
    case 'project create':
      input = { name: required(values.name, '--name') };
      break;
    case 'operation list': {
      if (values.summary && values.detail !== undefined && values.detail !== 'summary') {
        usage('Choose either --summary or --detail.');
      }
      const detail = values.summary ? 'summary' : values.detail;
      input = { ...scope, ...(detail !== undefined ? { detail } : {}) };
      break;
    }
    case 'operation describe':
      input = { ...scope, id: required(argument, 'operation ID'), ...(requestedVersion !== undefined ? { version: requestedVersion } : {}) };
      break;
    case 'operation call':
      id = required(argument, 'operation ID');
      input = await readInput(required(values.input, '--input'));
      if (values.project !== undefined) {
        if (!input || typeof input !== 'object' || Array.isArray(input)) usage('Expected an input object.');
        if ('projectId' in input && input.projectId !== values.project) usage('Input project does not match --project.');
        input = { ...input, projectId: values.project };
      }
      break;
    case 'selection get': {
      const revision = Number(values.revision);
      if (!Number.isSafeInteger(revision) || revision < 1) usage('Provide a positive revision.');
      input = { projectId: required(values.project, '--project'), ref: { id: required(values.id, '--id'), revision } };
      break;
    }
    case 'structure import': {
      const path = required(argument, 'structure file');
      const projectId = required(values.project, '--project');
      const ext = extname(path).toLowerCase();
      if (!['.pdb', '.cif', '.mmcif'].includes(ext)) usage('Choose a .pdb, .cif or .mmcif file.');
      const bytes = await readFile(path).catch(() => usage('Could not read the structure file.'));
      upload = { projectId, bytes };
      input = {
        projectId,
        name: values.name ?? basename(path),
        format: ext === '.pdb' ? 'PDB' : 'mmCIF',
        ...(values.model !== undefined ? { modelId: values.model } : {}),
        ...(values.assembly !== undefined ? { assemblyId: values.assembly } : {}),
        ...(values.operator !== undefined ? { operatorId: values.operator } : {}),
        ...(values['parser-version'] !== undefined ? { parserVersion: values['parser-version'] } : {}),
        ...(values.license !== undefined ? { license: values.license } : {}),
        ...(values.redistribution !== undefined ? { redistribution: values.redistribution } : {}),
        ...(values.source !== undefined ? { source: values.source } : {}),
      };
      break;
    }
    default: usage('Unknown command. See sci-artifact --help.');
  }

  let started = false;
  const client = await connectWorkspace(location, {
    discoverService,
    async startService(options) {
      const service = await startService(options);
      started = true;
      return service;
    },
  });
  try {
    if (command === 'serve') {
      await client.operations.invokeDynamic('workspace.inspect', {});
      const service = await discoverService(location);
      write({ url: service?.url, workspaceId: client.workspaceId }, values.json);
      if (!started) return;
      await new Promise<void>(resolve => {
        process.once('SIGINT', resolve);
        process.once('SIGTERM', resolve);
        process.once('disconnect', resolve);
      });
      return;
    }
    if (upload) input = { ...(input as object), ...await client.uploads.stage(upload) };
    const idempotencyKey = values['idempotency-key'] ?? createHash('sha256')
      .update(JSON.stringify([id, requestedVersion ?? '1.0.0', input])).digest('hex');
    const result = await client.operations.invokeDynamic(id, input, {
      version: command === 'operation describe' ? undefined : requestedVersion, idempotencyKey,
    });
    write(result, values.json);
  } finally {
    await client.close();
  }
}

main().catch(error => {
  const invalidArgs = String(error.code).startsWith('ERR_PARSE_ARGS');
  const code = invalidArgs ? 'INVALID_INPUT' : error.code ?? 'SERVICE_UNAVAILABLE';
  const message = code === 'WORKSPACE_BUSY' ? 'Ask the host to mount its service or release the workspace, then retry.' : error.message;
  const detail = { code, message, missing: error.missing ?? [], conflict: error.conflict, decision: error.decision };
  console.error(process.argv.includes('--json') ? JSON.stringify({ error: detail }) : code + ' ' + message);
  const exits: Record<string, number> = { INVALID_INPUT: 2, WORKSPACE_BUSY: 3, PERMISSION_DENIED: 4 };
  process.exitCode = exits[code] ?? 1;
});
