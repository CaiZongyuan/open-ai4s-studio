const origin = document.querySelector('meta[name=studio-host]')?.content;
const controller = new AbortController();
let grant;
let ready = false;
let connect;
const handshake = new Promise(resolve => { connect = resolve; });

export function endSession() {
  if (!origin || controller.signal.aborted) return;
  controller.abort();
  grant = undefined;
  window.dispatchEvent(new Event('studio-ended'));
}

export function notify(type, detail) {
  if (!grant || controller.signal.aborted || Date.now() >= grant.expiresAt) return;
  if (type === 'ready') ready = true;
  if (!ready) return;
  const { sessionId, workspaceId, projectId } = grant;
  parent.postMessage({ type, sessionId, workspaceId, projectId, detail }, origin);
}

function receive(event) {
  if (event.origin !== origin || event.source !== parent || parent === window || controller.signal.aborted) return;
  const message = event.data;
  if (!message || typeof message !== 'object' || Array.isArray(message)) return;
  if (!grant) {
    if (message.type !== 'studio.open' || Object.keys(message).length !== 2) return;
    const scope = message.grant;
    if (!scope || !['sessionId', 'workspaceId', 'projectId', 'secret'].every(key => typeof scope[key] === 'string' && scope[key]) ||
        !Number.isSafeInteger(scope.expiresAt) ||
        !['read', 'edit'].includes(scope.access) || Object.keys(scope).length !== 6) return;
    if (scope.expiresAt <= Date.now()) return endSession();
    grant = scope;
    const expiry = setTimeout(endSession, grant.expiresAt - Date.now());
    const verify = setInterval(async () => {
      try {
        const response = await fetch('/active', { method: 'POST', ...await frameRequest() });
        if (response.status === 403) endSession();
      } catch { /* The next request checks the grant again after a connection interruption. */ }
    }, 1000);
    controller.signal.addEventListener('abort', () => {
      clearTimeout(expiry);
      clearInterval(verify);
    }, { once: true });
    connect();
    return;
  }
  if (message.sessionId !== grant.sessionId || message.workspaceId !== grant.workspaceId ||
      message.projectId !== grant.projectId || Date.now() >= grant.expiresAt) return;
  if (message.type === 'studio.close' && Object.keys(message).length === 4) return endSession();
  const ref = message.ref;
  if (message.type !== 'selection.locate' || !ready || Object.keys(message).length !== 5 ||
      !ref || Object.keys(ref).length !== 2 || typeof ref.id !== 'string' || !ref.id ||
      !Number.isSafeInteger(ref.revision) || ref.revision < 1) return;
  window.dispatchEvent(new CustomEvent('studio-locate', { detail: ref }));
}

if (origin) {
  addEventListener('message', receive, { signal: controller.signal });
  addEventListener('pagehide', endSession, { once: true });
}

export async function frameRequest() {
  if (!origin) return;
  await handshake;
  if (!grant || Date.now() >= grant.expiresAt) throw Error('PERMISSION_DENIED');
  return { signal: controller.signal, headers: { 'x-editor-session': grant.sessionId, 'x-editor-grant': grant.secret } };
}

export function confirmScope(session) {
  if (!origin) return;
  if (!grant || session.workspaceId !== grant.workspaceId || session.projects.length !== 1 ||
      session.projects[0].projectId !== grant.projectId) {
    endSession();
    throw Error('PERMISSION_DENIED');
  }
}
