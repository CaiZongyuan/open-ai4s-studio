// This process exposes only the two preregistered actions inside an isolated session.
import { createInterface } from 'node:readline';
const text = { type: 'string' };
const target = { type: 'string', enum: ['143', '147'] };
function tool(name, description, properties) {
  return { name, description, inputSchema: {
    type: 'object', properties, required: Object.keys(properties), additionalProperties: false,
  } };
}
const tools = [
  tool('read', 'Open the chosen public HEM display group and return the available record.', { target }),
  tool('submit', 'Submit a fixed display provenance annotation for review.', {
    target, count: { type: 'integer' }, source: text, revision: { type: 'integer' }, instance: text, unit: text,
    digest: text, gap: text, evidence: text, limitation: text, annotation: text,
  }),
];
const reply = (id, result) => console.log(JSON.stringify({ jsonrpc: '2.0', id, result }));
for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) continue;
  if (method === 'initialize') reply(id, { protocolVersion: params.protocolVersion,
    capabilities: { tools: {} }, serverInfo: { name: 'display', version: '1' } });
  else if (method === 'tools/list') reply(id, { tools });
  else if (method === 'tools/call') {
    const response = await fetch(process.env.AI4S_BENCH, {
      method: 'POST', body: JSON.stringify(params), signal: AbortSignal.timeout(20000),
    });
    reply(id, { isError: !response.ok, content: [{ type: 'text', text: await response.text() }] });
  } else if (method === 'ping') reply(id, {});
  else console.log(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Unsupported method' } }));
}
