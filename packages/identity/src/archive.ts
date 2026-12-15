// These exact archives have single-line atom_site rows in the same column order.
// Widening this list requires independent comparison and a review of the grammar.
export const archives = [
  { name: '1HHO.cif', format: 'mmCIF', sha256: '4d7b3ff09044c5d0a55f7adbfcfac71b0e33cbedd6c63896ecac5d865a05c434' },
  { name: '1HHO.pdb', format: 'PDB', sha256: 'f2d60a04ac027f55f20295790197fa31b290fe8ddaca6c1287ce373fcb040ed1' },
  { name: '1AKE.cif', format: 'mmCIF', sha256: '01f41b1b42318a1a5df7f650dbab881677aa0e8d825f7c42dd26ae16a94c0948' },
] as const;

export type Atom = Readonly<{
  objectId: string;
  atomRecordId: string;
  modelNumber: string;
  group: 'ATOM' | 'HETATM';
  authAsymId: string;
  authSeqId: string;
  authCompId: string;
  authAtomId: string;
  labelAsymId?: string;
  labelSeqId?: number;
  labelCompId?: string;
  labelAtomId?: string;
  insertionCode?: string;
  altLoc?: string;
  xyz: readonly number[];
}>;

type Source = Omit<Atom, 'objectId'>;

function cifRow(line: string): Source {
  const fields = line.trim().split(/\s+/);
  return {
    group: fields[0] === 'ATOM' ? 'ATOM' : 'HETATM',
    atomRecordId: fields[1],
    labelAtomId: fields[3],
    altLoc: fields[4] === '.' ? undefined : fields[4],
    labelCompId: fields[5],
    labelAsymId: fields[6],
    labelSeqId: fields[8] === '.' ? undefined : Number(fields[8]),
    insertionCode: fields[9] === '?' ? undefined : fields[9],
    xyz: fields.slice(10, 13).map(Number),
    authSeqId: fields[16],
    authCompId: fields[17],
    authAsymId: fields[18],
    authAtomId: fields[19],
    modelNumber: fields[20],
  };
}

function pdbRow(line: string): Source {
  return {
    group: line.startsWith('ATOM') ? 'ATOM' : 'HETATM',
    atomRecordId: line.slice(6, 11).trim(),
    authAtomId: line.slice(12, 16).trim(),
    altLoc: line[16].trim() || undefined,
    authCompId: line.slice(17, 20).trim(),
    authAsymId: line[21],
    authSeqId: line.slice(22, 26).trim(),
    insertionCode: line[26].trim() || undefined,
    xyz: [30, 38, 46].map(start => Number(line.slice(start, start + 8))),
    modelNumber: '1',
  };
}

export function readAtoms(text: string, format: 'mmCIF' | 'PDB', namespace: string) {
  const parse = format === 'mmCIF' ? cifRow : pdbRow;
  const atoms: Atom[] = [];
  for (const line of text.split('\n')) {
    if (!line.startsWith('ATOM ') && !line.startsWith('HETATM ')) continue;
    const site = parse(line);
    Object.freeze(site.xyz);
    atoms.push(Object.freeze({ ...site, objectId: namespace + '.' + site.atomRecordId }));
  }
  return Object.freeze(atoms);
}
