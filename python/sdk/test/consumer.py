"""Run from the independent uv environment against an existing local service."""

import hashlib
import json
import sys
import time
from contextlib import closing
from pathlib import Path

from open_ai4s import Client, ServiceError


def rejected(action, status, code):
    try:
        action()
    except ServiceError as error:
        assert (error.status, error.code) == (status, code)
        assert error.detail["message"] == str(error)
        print("Rejected", error.status, error.code, str(error), error.missing)
        return error
    raise AssertionError("Expected service refusal")


def run(client):
    print("Python", sys.version.split()[0], "Core", client.health)
    project_id = client.call("project.create", {"name": "Preview"}, idempotency_key="project")["projectId"]
    scope = {"projectId": project_id}
    full_ops = client.operations(project_id)
    summary_ops = client.operations(project_id, detail="summary")
    assert [(op["id"], op["version"]) for op in summary_ops] == [(op["id"], op["version"]) for op in full_ops]
    assert all("inputSchema" not in op and "outputSchema" not in op for op in summary_ops)
    assert len(json.dumps(summary_ops)) < len(json.dumps(full_ops)) * 0.25
    ws_ops = client.workspace(project_id, include_operations=True)
    assert ws_ops["availableOperations"] == summary_ops
    directory = {item["id"]: item for item in full_ops}
    assert directory["result.import"] == client.describe(project_id, "result.import")
    rejected(lambda: client.invoke("result.inspect", scope, version="9.9.9"), 404, "NOT_FOUND")
    print("Available operations", len(directory), "summary bytes", len(json.dumps(summary_ops)), "vs full", len(json.dumps(full_ops)),
          "result.import", directory["result.import"]["version"])
    with closing(client.events(project_id, after=0)) as events:
        first = next(events)
    assert first["operationId"] == "project.create"
    rejected(lambda: client.upload(project_id, bytes(512 * 1024 + 1)), 413, "LIMIT_EXCEEDED")
    source = Path("1HHO.cif").read_bytes()
    handle = client.call("structure.import", {
        **scope, "format": "mmCIF", "name": "1HHO", "uploadId": client.upload(project_id, source)
    }, idempotency_key="archive", background=True)
    deadline = time.monotonic() + 10
    while True:
        job = client.job(project_id, handle["jobId"])
        if job["status"] not in ("queued", "running"):
            break
        if time.monotonic() >= deadline:
            raise TimeoutError("Import did not finish")
        time.sleep(0.02)
    assert job["status"] == "succeeded"
    source_ref = job["receipt"]["resultRefs"][0]
    structure = client.artifact(project_id, source_ref)
    assert structure["assets"][0]["sha256"] == hashlib.sha256(source).hexdigest()
    print("Import job", handle["jobId"], "receipt", job["receipt"]["receiptId"], "revision", source_ref)
    data = Path("table.json").read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    manifest = {
        "schemaVersion": 1, "title": "Archived 1HHO fields", "sourceKind": "database", "inputs": [source_ref],
        "producer": {"name": "Archive example", "version": "2.3"},
        "sourceUri": "https://files.rcsb.org/download/1HHO.cif",
        "files": [{"assetId": digest, "sha256": digest, "byteLength": len(data), "mediaType": "application/json"}],
        "metrics": [{"key": "resolution", "label": "Resolution", "unit": "Å", "direction": "none",
                     "definition": "_refine.ls_d_res_high", "uncertainty": "unknown"}],
        "limitations": ["Entry-wide field only"],
    }
    request = {**scope, "manifest": manifest, "uploadIds": [client.upload(project_id, data)]}
    saved = client.invoke("result.import", request, idempotency_key="table")
    assert saved == client.invoke("result.import", request, idempotency_key="table")
    fixed = {**scope, **saved["output"]}
    result = client.call("result.inspect", fixed)
    assert result == client.artifact(project_id, fixed["ref"])["payload"]
    assert result["manifest"] == manifest
    assert client.asset(project_id, digest) == data
    assert result["rows"][0]["values"]["raw"] == "002.10"
    assert {"key": "raw", "semantics": "unknown"} in result["fields"]
    assert saved["receipt"]["warnings"] == ["UNLINKED_ROWS", "UNKNOWN_FIELDS"]
    stale = {**fixed["ref"], "revision": 2}
    error = rejected(lambda: client.artifact(project_id, stale), 404, "NOT_FOUND")
    assert error.missing == ["ref"]
    cursor = first["sequence"]
    received = []
    with closing(client.events(project_id, after=cursor)) as events:
        for event in events:
            received.append(event)
            if event["sequence"] == saved["receipt"]["eventSequence"]:
                break
    assert received == client.call("events.subscribe", {**scope, "after": cursor})["events"]
    assert received[-1]["receiptId"] == saved["receipt"]["receiptId"]
    print("Resumed cursor", cursor, "through", received[-1]["sequence"], "result", fixed["ref"])
    print("Receipt", saved["receipt"]["receiptId"], saved["receipt"]["warnings"], "unit", manifest["metrics"][0]["unit"])
    return {"request": request, "saved": saved, "fixed": fixed, "result": result, "events": received}


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Verification requires Python assertions")
    if sys.argv[1] == "protocol":
        rejected(lambda: Client({"url": sys.argv[2], "workspaceId": "fixture", "token": "fixture"}), 426, "INVALID_INPUT")
    else:
        rejected(lambda: Client.discover("missing", "discovery"), 0, "UNREACHABLE")
        with Client.discover("workspace", "discovery") as client:
            if sys.argv[1] == "revoked":
                record = json.loads(Path("readback.json").read_text(encoding="utf-8"))
                rejected(lambda: client.call("result.inspect", record["fixed"]), 403, "PERMISSION_DENIED")
                rejected(lambda: client.invoke("result.import", record["request"], idempotency_key="table"), 403, "PERMISSION_DENIED")
            else:
                record = run(client)
                active = client.events(record["fixed"]["projectId"], after=0)
                assert next(active)["sequence"] == 1
                client.close()
                assert next(active, None) is None
                Path("readback.json").write_text(json.dumps(record, indent=2), encoding="utf-8")
