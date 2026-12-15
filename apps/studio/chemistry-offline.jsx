import React from 'react';
import { createRoot } from 'react-dom/client';
import { Chemistry } from './src/chemistry';

const { doc, base64 } = window.display;
createRoot(document.querySelector('main')).render(<>
  <h1>离线二维记录</h1>
  <Chemistry docs={[doc]} readAsset={async () => Uint8Array.fromBase64(base64)} />
</>);
