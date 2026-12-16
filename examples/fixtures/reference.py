"""Independent Gemmi cross-check for the frozen M0 archive files."""

import argparse
import json
from pathlib import Path

import gemmi


if not __debug__:
    raise RuntimeError("Run without Python optimization to enable validation")

ROOT = Path(__file__).resolve().parent
manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
parser = argparse.ArgumentParser()
parser.add_argument("--export", type=Path, help="New private reference file for reviewers")
args = parser.parse_args()


def atom_sites(path):
    structure = gemmi.read_structure(str(path))
    assert len(structure) == 1 and structure[0].num == manifest["model"]
    sites = {}
    for chain in structure[0]:
        for residue in chain:
            for atom in residue:
                key = (chain.name, str(residue.seqid), residue.name, atom.name, atom.altloc.strip("\0"))
                assert key not in sites, (path.name, key)
                sites[key] = list(atom.pos)
    return sites


assert manifest["coordinateUnit"] == "Å"
reference = {}
for file in manifest["files"]:
    path = ROOT / "data" / file["name"]
    sites = atom_sites(path)
    entry = manifest["entries"][file["accession"]]
    assert len(sites) == entry["atomSites"], path.name
    if file["format"] == "mmCIF":
        block = gemmi.cif.read_file(str(path)).sole_block()
        assert block.name == file["accession"]
        history = block.find(
            "_pdbx_audit_revision_history.", ["major_revision", "minor_revision", "revision_date"]
        )
        major, minor, date = history[-1]
        assert (major + "." + minor, date) == (entry["revision"], entry["revisionDate"])
        authors = [gemmi.cif.as_string(name) for name in block.find_values("_audit_author.name")]
        assert authors == entry["authors"]
        for result in entry.get("results", []):
            assert float(block.find_value(result["field"])) == result["value"]
    reference[path.name] = sites
    print(path.name, len(sites), "unique author sites, coordinates in Angstroms")

assert reference["1HHO.cif"] == reference["1HHO.pdb"]
pdb = (ROOT / "data/1HHO.pdb").read_text(encoding="ascii")
assert "RESOLUTION.    2.10 ANGSTROMS." in pdb
assert "R VALUE            (WORKING SET) : 0.223" in pdb
results = manifest["entries"]["1HHO"]["results"]
assert [(r["value"], r["unit"]) for r in results] == [(2.1, "Å"), (0.223, "1")]
assert sorted(key[-1] for key in reference["1AKE.cif"] if key[-1]) == ["A"] * 12 + ["B"] * 12
print("OK 1HHO author sites and coordinates match across formats, results agree, 1AKE has 24 alternate sites")

if args.export:
    with args.export.open("x", encoding="utf-8") as output:
        for name, sites in reference.items():
            for key, xyz in sorted(sites.items()):
                print(json.dumps([name, *key, *xyz]), file=output)
