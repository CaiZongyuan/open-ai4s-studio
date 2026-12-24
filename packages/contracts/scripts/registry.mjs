export function checkRegistry(kinds, operations) {
  const names = new Set();
  const versions = new Set();
  const ids = new Set(operations.map(operation => operation.id));
  for (const entry of kinds) {
    if (names.has(entry.kind)) throw new Error('Duplicate kind ' + entry.kind);
    names.add(entry.kind);
    if (entry.supportedSchemaVersions !== undefined) {
      if (!Array.isArray(entry.supportedSchemaVersions) || !entry.supportedSchemaVersions.length) {
        throw new Error('Invalid supportedSchemaVersions for kind ' + entry.kind);
      }
      const seenVersions = new Set();
      for (const version of entry.supportedSchemaVersions) {
        if (!Number.isSafeInteger(version) || version < 1 || seenVersions.has(version)) {
          throw new Error('Invalid schemaVersion ' + version + ' for kind ' + entry.kind);
        }
        seenVersions.add(version);
      }
      if (!seenVersions.has(entry.schemaVersion)) {
        throw new Error('Default schemaVersion ' + entry.schemaVersion + ' missing from supportedSchemaVersions for kind ' + entry.kind);
      }
    }
    for (const id of entry.operationIds) {
      if (!ids.has(id)) throw new Error('Unregistered operation ' + id);
    }
  }
  for (const operation of operations) {
    if (typeof operation.version !== 'string' || !operation.version.trim()) {
      throw new Error('Invalid operation version for ' + operation.id);
    }
    const key = operation.id + '@' + operation.version;
    if (versions.has(key)) throw new Error('Duplicate operation ' + key);
    versions.add(key);
    for (const kind of operation.kinds) {
      if (!names.has(kind)) throw new Error('Unregistered kind ' + kind);
    }
  }
}
