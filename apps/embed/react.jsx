import React, { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { connect } from '@open-ai4s/sdk';
import { mount } from './host.js';

async function open(index) {
  const { connection, projectId, ref } = await window.authorizedProject(index);
  const sdk = await connect(connection);
  try {
    const { payload, assets } = await sdk.artifacts.get({ projectId, ref });
    const { instance, parserVersion, format } = payload;
    const bytes = await sdk.assets.read({ projectId, assetId: assets[1].assetId });
    const { atoms } = JSON.parse(new TextDecoder().decode(bytes));
    const heme = atoms.filter(a => a.authAsymId === 'A' && a.authSeqId === '143').map(a => a.objectId);
    const { operations } = await sdk.operations.list({ projectId });
    const writable = operations.some(entry => entry.id === 'annotation.create');
    return {
      projectId, instance, parserVersion, heme, source: { ...ref, format, parserVersion, modelId: instance.modelId, sha256: instance.sha256 },
      read: () => sdk.assets.read({ projectId, assetId: assets[0].assetId }),
      resolve: async anchor => (await sdk.selections.resolve({ projectId, anchor })).anchor,
      async history() {
        const { refs } = await sdk.artifacts.list({ projectId, kind: 'annotation' });
        return Promise.all(refs.map(ref => sdk.artifacts.get({ projectId, ref })));
      },
      commit: writable ? (draft, idempotencyKey) => sdk.operations.invoke('annotation.create',
        { projectId, ...draft }, { idempotencyKey }) : undefined,
      close: () => sdk.close(),
    };
  } catch (error) {
    await sdk.close();
    throw error;
  }
}

function EmbeddedViewer() {
  const host = useRef(null);
  useEffect(() => mount(host.current, open), []);
  return <div ref={host} />;
}

document.querySelector('#host').textContent = 'React 宿主 · SDK';
const root = createRoot(document.querySelector('#root'));
root.render(<EmbeddedViewer />);
document.querySelector('#unmount').onclick = () => root.unmount();
