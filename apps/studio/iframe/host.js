// The trusted host supplies one short-lived grant over its own authenticated channel.
export function mountEditor(container, editorUrl, grant, onEvent) {
  const origin = new URL(editorUrl).origin;
  const iframe = document.createElement('iframe');
  iframe.title = 'Open AI4S Studio';
  iframe.src = origin + '/';
  iframe.sandbox = 'allow-scripts allow-same-origin allow-modals allow-downloads allow-forms';
  iframe.referrerPolicy = 'no-referrer';
  const { sessionId, projectId, workspaceId } = grant;
  const scope = { sessionId, projectId, workspaceId };
  let ready = false;
  let expired;
  function receive(event) {
    const message = event.data;
    if (event.origin !== origin || event.source !== iframe.contentWindow || Date.now() >= grant.expiresAt ||
        !message || message.sessionId !== sessionId || message.projectId !== projectId || message.workspaceId !== workspaceId) return;
    const { type, detail } = message;
    if (type === 'ready' && detail?.structure?.id) ready = true;
    if (!ready) return;
    if (type === 'ready' || (type === 'selection.changed' && detail?.anchor?.objectIds?.length) ||
        (type === 'revision.committed' && detail?.receipt?.receiptId && detail?.refs?.length) ||
        (type === 'comment.created' && detail?.receipt?.receiptId && detail?.comment?.commentId)) onEvent(message);
  }
  addEventListener('message', receive);
  iframe.onload = () => {
    ready = false;
    if (Date.now() >= grant.expiresAt) {
      removeEventListener('message', receive);
      expired = document.createElement('p');
      expired.setAttribute('role', 'status');
      expired.textContent = '编辑会话已结束，请重新打开编辑器。';
      iframe.replaceWith(expired);
      return;
    }
    iframe.contentWindow.postMessage({ type: 'studio.open', grant }, origin);
  };
  container.replaceChildren(iframe);
  return {
    locate(ref) {
      if (!ready || Date.now() >= grant.expiresAt) throw Error('Editor session unavailable');
      iframe.contentWindow.postMessage({ type: 'selection.locate', ...scope, ref }, origin);
    },
    dispose() {
      removeEventListener('message', receive);
      ready = false;
      iframe.onload = null;
      iframe.contentWindow?.postMessage({ type: 'studio.close', ...scope }, origin);
      iframe.remove();
      expired?.remove();
    },
  };
}
