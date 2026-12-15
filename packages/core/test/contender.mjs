import { createCore } from '@open-ai4s/core';
import { context, currentIdentity, sample } from './sample.mjs';

const workspace = process.argv[2];
process.on('disconnect', () => process.exit(1));
process.once('message', async () => {
  try {
    const core = await createCore({ workspace, currentIdentity });
    const input = await sample('first', '1HHO.cif');
    const receipt = core.store.commitImport(context, input);
    process.send({ status: 'owner', receipt });
  } catch (error) {
    if (error.code !== 'WORKSPACE_BUSY') throw error;
    process.send({ status: error.code });
  }
});
process.send('ready');
