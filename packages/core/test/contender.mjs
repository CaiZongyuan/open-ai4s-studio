import { createCore } from '@open-ai4s/core';
import { context, currentIdentity, sample } from './sample.mjs';

const workspace = process.argv[2];
// Retain the writer through GC until SIGKILL, closing only if the parent disappears.
let core;
process.once('disconnect', async () => {
  await core?.close();
  process.exit(1);
});
process.once('message', async () => {
  try {
    core = await createCore({ workspace, currentIdentity });
    const input = await sample('first', '1HHO.cif');
    const receipt = core.store.commitImport(context, input);
    setImmediate(reportOwner, receipt);
  } catch (error) {
    if (error.code !== 'WORKSPACE_BUSY') throw error;
    process.send({ status: error.code });
  }
});
function reportOwner(receipt) {
  global.gc();
  setImmediate(() => process.send({ status: 'owner', receipt }));
}

process.send('ready');
