import { createViewer, decodeMVS, type ViewerPorts, type MVSView, type StructureSource } from '@open-ai4s/molecular-viewer';

export async function mount(element: HTMLElement, ports: ViewerPorts, source: StructureSource, document: string) {
  const viewer = createViewer(element, ports);
  const scene: MVSView = decodeMVS(document);
  await viewer.load(source);
  viewer.setCamera(scene.camera);
  viewer.dispose();
}
