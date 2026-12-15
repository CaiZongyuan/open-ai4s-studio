"""Independent offline check of measured work against the original mmCIF records."""
import hashlib
import json
import sys
from pathlib import Path

import gemmi

if not __debug__:
    raise RuntimeError('Verification requires Python assertions')

spec = json.loads(Path(__file__).with_name('workloads.json').read_text())
records = {}
for source, info in spec['inputs'].items():
    path = Path(sys.argv[1]) / (source + '.cif')
    assert hashlib.sha256(path.read_bytes()).hexdigest() == info['sha256']
    model, = gemmi.read_structure(str(path))
    records[source] = {atom.serial for chain in model for residue in chain for atom in residue}
    assert len(records[source]) == model.count_atom_sites() == info['atoms']
    print(source, len(records[source]), 'unique records')

rows = [json.loads(line) for line in Path(sys.argv[2]).read_text(encoding='utf8').splitlines()[1:]]
for tier, sources in spec['tiers'].items():
    selected = [row for row in rows if row['tier'] == tier]
    assert sum('frames' in row for row in selected) >= 3
    for cache in ('cold', 'warm'):
        samples = [row for row in selected if row['cache'] == cache]
        assert len(samples) >= 20 and len({row['round'] for row in samples}) == len(samples)
    for row in selected:
        assert 'failure' not in row and not row['errors'] and not row['lost'] and row['disposed']
        assert row['count'] == sum(len(records[source]) for source in sources)
        for target in [row['target'], row.get('clicked', row['target'])]:
            assert target['source'] == sources[target['slot']]
            assert target['record'] in records[target['source']]
    print(tier, len(selected), 'load and pick checks passed')
