export function checkRegistry(kinds, operations) {
  const names = new Set();
  const versions = new Set();
  const ids = new Set(operations.map(operation => operation.id));
  for (const entry of kinds) {
    if (names.has(entry.kind)) throw new Error('Duplicate kind ' + entry.kind);
    names.add(entry.kind);
    for (const id of entry.operationIds) {
      if (!ids.has(id)) throw new Error('Unregistered operation ' + id);
    }
  }
  for (const operation of operations) {
    const key = operation.id + '@' + operation.version;
    if (versions.has(key)) throw new Error('Duplicate operation ' + key);
    versions.add(key);
    for (const kind of operation.kinds) {
      if (!names.has(kind)) throw new Error('Unregistered kind ' + kind);
    }
  }
}
