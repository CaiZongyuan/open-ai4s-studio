"""Independent Gemmi oracle for Stage 2 AIDD fixtures (bundled, benchmark-fetch, and negatives)."""

import argparse
import json
import math
from pathlib import Path

import gemmi


if not __debug__:
    raise RuntimeError("Run without Python optimization to enable validation")

ROOT = Path(__file__).resolve().parent
manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--export", type=Path, help="New JSONL reference file for downstream cross-checks")
parser.add_argument("--benchmark-dir", type=Path, help="Directory containing fetched benchmark-fetch mmCIF files")
args = parser.parse_args()


def read_structure_sites(path: Path, expected_models: list[int]):
    structure = gemmi.read_structure(str(path))
    actual_models = [model.num for model in structure]
    assert actual_models == expected_models, (path.name, actual_models, expected_models)

    sites = {}
    chains = [chain.name for chain in structure[0]]
    ins_residues = 0
    alt_atoms = 0
    nonpoly = set()

    for model_index, model in enumerate(structure):
        for chain in model:
            for residue in chain:
                if model_index == 0:
                    if residue.seqid.icode != " ":
                        ins_residues += 1
                    if residue.entity_type == gemmi.EntityType.NonPolymer:
                        nonpoly.add(residue.name)
                for atom in residue:
                    alt = atom.altloc.strip("\0")
                    if model_index == 0 and alt:
                        alt_atoms += 1
                    xyz = [atom.pos.x, atom.pos.y, atom.pos.z]
                    assert all(math.isfinite(v) for v in xyz), (path.name, "non-finite xyz", xyz)
                    key = (model.num, chain.name, str(residue.seqid), residue.name, atom.name, alt)
                    assert key not in sites, (path.name, "duplicate key", key)
                    sites[key] = xyz

    return {
        "structure": structure,
        "sites": sites,
        "chains": chains,
        "insertionCodeResidues": ins_residues,
        "altLocAtoms": alt_atoms,
        "nonPolymerLigands": sorted(nonpoly),
    }


def extract_atom_site_records(block):
    fields = [
        "id",
        "group_PDB",
        "label_asym_id",
        "label_entity_id",
        "label_seq_id",
        "label_comp_id",
        "label_atom_id",
        "label_alt_id",
        "auth_asym_id",
        "auth_seq_id",
        "auth_comp_id",
        "auth_atom_id",
        "pdbx_PDB_ins_code",
        "pdbx_PDB_model_num",
        "Cartn_x",
        "Cartn_y",
        "Cartn_z",
    ]
    return [tuple(gemmi.cif.as_string(v) for v in row) for row in block.find("_atom_site.", fields)]


def verify_mmcif_metadata(path: Path, file_meta: dict, entry: dict, structure):
    block = gemmi.cif.read_file(str(path)).sole_block()
    assert block.name == file_meta["accession"], (path.name, block.name, file_meta["accession"])

    history = list(
        block.find("_pdbx_audit_revision_history.", ["major_revision", "minor_revision", "revision_date"])
    )
    major, minor, rev_date = history[-1]
    assert (f"{major}.{minor}", rev_date) == (entry["revision"], entry["revisionDate"]), (
        path.name,
        (f"{major}.{minor}", rev_date),
        (entry["revision"], entry["revisionDate"]),
    )

    authors = [gemmi.cif.as_string(name) for name in block.find_values("_audit_author.name")]
    assert authors == entry["authors"], (path.name, "authors mismatch")

    has_refine = (
        block.find_value("_refine.ls_d_res_high") is not None
        or block.find_value("_refine.ls_R_factor_R_work") is not None
    )
    assert has_refine == entry["hasExperimentalRefine"], (path.name, "hasExperimentalRefine mismatch")

    asm_gen = [
        (gemmi.cif.as_string(r[0]), gemmi.cif.as_string(r[1]))
        for r in block.find("_pdbx_struct_assembly_gen.", ["assembly_id", "oper_expression"])
    ]
    oper_ids = {gemmi.cif.as_string(v) for v in block.find_values("_pdbx_struct_oper_list.id")}
    assert len(asm_gen) == len(entry["assemblies"]), (path.name, asm_gen, entry["assemblies"])
    for expected_asm, (actual_id, actual_expr) in zip(entry["assemblies"], asm_gen):
        assert actual_id == expected_asm["assemblyId"], (path.name, actual_id, expected_asm)
        assert actual_expr == expected_asm["operExpression"], (path.name, actual_expr, expected_asm)
        for op in expected_asm["operators"]:
            assert op in oper_ids, (path.name, "missing operator", op)

    if "plddt" in entry:
        qa_rows = list(block.find("_ma_qa_metric_local.", ["label_seq_id", "metric_value"]))
        qa_by_seq = {int(r[0]): float(r[1]) for r in qa_rows}
        vals = list(qa_by_seq.values())
        assert len(vals) == entry["plddt"]["residues"], path.name
        assert min(vals) == entry["plddt"]["min"] and max(vals) == entry["plddt"]["max"], path.name
        assert float(block.find_value("_ma_qa_metric_global.metric_value")) == entry["plddt"]["global"]
        for residue in structure[0][0]:
            expected_plddt = qa_by_seq[residue.seqid.num]
            for atom in residue:
                assert math.isclose(atom.b_iso, expected_plddt, abs_tol=1e-2), (path.name, residue.seqid)
        usage = [
            (gemmi.cif.as_string(r[0]), gemmi.cif.as_string(r[1]))
            for r in block.find("_pdbx_data_usage.", ["name", "url"])
        ]
        assert (entry["license"], entry["licenseUrl"]) in usage, (path.name, "missing CC-BY-4.0 usage record")

    return block


def verify_structure_file(path: Path, file_meta: dict):
    entry = manifest["entries"][file_meta["accession"]]
    parsed = read_structure_sites(path, file_meta["models"])
    sites = parsed["sites"]
    assert len(sites) == file_meta["atomSites"] == entry["atomSites"], (path.name, len(sites))
    assert parsed["insertionCodeResidues"] == entry["insertionCodeResidues"], path.name
    assert parsed["altLocAtoms"] == entry["altLocAtoms"], path.name
    assert parsed["nonPolymerLigands"] == entry["nonPolymerLigands"], (
        path.name,
        parsed["nonPolymerLigands"],
        entry["nonPolymerLigands"],
    )
    if "chains" in entry:
        assert parsed["chains"] == entry["chains"], (path.name, parsed["chains"], entry["chains"])
    if "chainCount" in entry:
        assert len(parsed["chains"]) == entry["chainCount"], (path.name, len(parsed["chains"]))

    block = None
    if file_meta["format"] == "mmCIF":
        block = verify_mmcif_metadata(path, file_meta, entry, parsed["structure"])
    elif file_meta["format"] == "PDB":
        revdat_lines = [
            line for line in path.read_text(encoding="ascii").splitlines() if line.startswith("REVDAT")
        ]
        assert revdat_lines, (path.name, "missing REVDAT")
        rev_tokens = revdat_lines[0].split()
        assert f"REVDAT {rev_tokens[1]}" == file_meta["version"], (path.name, revdat_lines[0], file_meta["version"])

    print(
        f"OK {path.name}: {len(sites)} sites, {len(file_meta['models'])} model(s), "
        f"{len(parsed['chains'])} chain(s), ins={parsed['insertionCodeResidues']}, alt={parsed['altLocAtoms']}"
    )
    return sites, block


def verify_pae_json(path: Path, file_meta: dict):
    entry = manifest["entries"][file_meta["accession"]]
    payload = json.loads(path.read_text(encoding="utf-8"))
    assert isinstance(payload, list) and len(payload) == 1, path.name
    matrix = payload[0]["predicted_aligned_error"]
    max_pae = payload[0]["max_predicted_aligned_error"]
    rows, cols = file_meta["matrixShape"]
    assert len(matrix) == rows and all(len(row) == cols for row in matrix), path.name
    assert rows == cols == entry["plddt"]["residues"], path.name
    assert max_pae == file_meta["maxPredictedAlignedError"] == entry["pae"]["maxPredictedAlignedError"]
    assert all(math.isfinite(val) for row in matrix for val in row), path.name
    print(f"OK {path.name}: {rows}x{cols} finite PAE matrix, max={max_pae}")


def verify_negatives():
    for neg in manifest["negatives"]:
        path = ROOT / "negatives" / neg["name"]
        violation = neg["violation"]
        if violation == "truncated-cif-syntax":
            raised = False
            try:
                gemmi.cif.read_file(str(path))
            except (ValueError, RuntimeError) as exc:
                raised = True
                print(f"OK negative {neg['name']}: Gemmi rejected syntax ({exc})")
            assert raised, f"{neg['name']} unexpectedly parsed without error"
        elif violation == "missing-or-nan-coords":
            structure = gemmi.read_structure(str(path))
            non_finite = sum(
                1
                for m in structure
                for c in m
                for r in c
                for a in r
                if not all(math.isfinite(v) for v in (a.pos.x, a.pos.y, a.pos.z))
            )
            assert non_finite == 3, (neg["name"], non_finite)
            print(f"OK negative {neg['name']}: Gemmi exposed {non_finite} non-finite coordinate rows")
        elif violation == "hybrid36-serial":
            atom_lines = [
                line for line in path.read_text(encoding="ascii").splitlines() if line.startswith(("ATOM  ", "HETATM"))
            ]
            serial_fields = [line[6:11].strip() for line in atom_lines]
            assert any(not field.isdigit() for field in serial_fields), (neg["name"], serial_fields)
            structure = gemmi.read_structure(str(path))
            decoded_serials = [a.serial for m in structure for c in m for r in c for a in r]
            assert max(decoded_serials) >= 100000, (neg["name"], decoded_serials)
            print(f"OK negative {neg['name']}: Hybrid-36 serials {serial_fields} decoded to {decoded_serials} (>99,999)")
        elif violation == "column-overflow-and-truncation":
            raised = False
            try:
                gemmi.read_structure(str(path))
            except RuntimeError as exc:
                raised = True
                print(f"OK negative {neg['name']}: Gemmi rejected truncated/overflow PDB ({exc.args[0].splitlines()[0]})")
            assert raised, f"{neg['name']} unexpectedly parsed without error"
        elif violation == "non-finite-or-missing-coords":
            atom_lines = [
                line for line in path.read_text(encoding="ascii").splitlines() if line.startswith(("ATOM  ", "HETATM"))
            ]
            raw_bad = 0
            for line in atom_lines:
                for start in (30, 38, 46):
                    token = line[start : start + 8].strip()
                    try:
                        val = float(token)
                        if not math.isfinite(val):
                            raw_bad += 1
                    except ValueError:
                        raw_bad += 1
            assert raw_bad >= 3, (neg["name"], raw_bad)
            print(f"OK negative {neg['name']}: detected {raw_bad} malformed/NaN/blank PDB coordinate fields")
        else:
            raise AssertionError(f"Unhandled negative violation type: {violation}")


assert manifest["coordinateUnit"] == "Å"
reference = {}
cif_blocks = {}

for file_meta in manifest["files"]:
    if file_meta["tier"] != "bundled":
        continue
    path = ROOT / "data" / file_meta["name"]
    if file_meta["format"] == "PAE-JSON":
        verify_pae_json(path, file_meta)
    else:
        sites, block = verify_structure_file(path, file_meta)
        reference[file_meta["name"]] = sites
        if block is not None:
            cif_blocks[file_meta["name"]] = block

# Cross-format multi-model parity: 1E0L.cif == 1E0L.pdb across all 10 models
assert reference["1E0L.cif"] == reference["1E0L.pdb"], "1E0L cross-format mismatch"
print("OK cross-format parity: 1E0L.cif == 1E0L.pdb across all 10 models (5,970 sites)")

# Column-reordered mmCIF semantic parity: 2ZC9.reordered.cif == 2ZC9.cif
orig_tags = list(cif_blocks["2ZC9.cif"].find_loop("_atom_site.id").get_loop().tags)
reord_tags = list(cif_blocks["2ZC9.reordered.cif"].find_loop("_atom_site.id").get_loop().tags)
assert reord_tags != orig_tags, "2ZC9.reordered.cif columns are not reordered"
assert set(reord_tags) == set(orig_tags), "2ZC9.reordered.cif column set differs"
assert reference["2ZC9.reordered.cif"] == reference["2ZC9.cif"], "2ZC9 reordered structure mismatch"
assert extract_atom_site_records(cif_blocks["2ZC9.reordered.cif"]) == extract_atom_site_records(cif_blocks["2ZC9.cif"])
print("OK reordered-column parity: 2ZC9.reordered.cif differs in column order and matches 2ZC9.cif 100%")

# Verify negative fixture suite
verify_negatives()

# Optional benchmark-fetch tier verification
if args.benchmark_dir:
    for file_meta in manifest["files"]:
        if file_meta["tier"] != "benchmark-fetch":
            continue
        path = args.benchmark_dir / file_meta["name"]
        sites, _ = verify_structure_file(path, file_meta)
        reference[file_meta["name"]] = sites

if args.export:
    with args.export.open("x", encoding="utf-8") as output:
        for name, sites in reference.items():
            for key, xyz in sorted(sites.items()):
                print(json.dumps([name, *key, *xyz]), file=output)
    print(f"OK exported {sum(len(s) for s in reference.values())} reference rows to {args.export}")
