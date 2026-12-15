"""Check an independently installed Python wheel without external dependencies."""

import json
import sys
from importlib.metadata import distribution
from pathlib import Path
from open_ai4s import Client, ServiceError

if not __debug__:
    raise RuntimeError("Verification requires assertions")
unit = distribution("open-ai4s")
assert unit.version == sys.argv[1] and unit.metadata["License"] == "UNLICENSED" and not unit.requires
print("Python", sys.version.split()[0], unit.version, "runtime dependencies: none")
request = json.loads(Path("input.json").read_text(encoding="utf8"))
workspace, directory = sys.argv[2:4]
if len(sys.argv) == 5:
    try:
        with Client.discover(workspace, directory) as client:
            client.invoke("result.import", request["input"], idempotency_key="incompatible")
    except ServiceError as error:
        assert error.status == 426 and error.missing == ["protocol"]
    else:
        raise AssertionError("Protocol 2 accepted")
else:
    data = request["input"]
    project = data["projectId"]
    ref = request["ref"]
    scope = {"projectId": project}
    with Client.discover(workspace, directory) as client:
        result = client.invoke("result.import", data, idempotency_key="existing")
        artifact = client.artifact(project, ref)
        payload = client.call("result.inspect", {**scope, "ref": ref})
        events = client.call("events.subscribe", {**scope, "after": 0})
        operations = client.operations(project)
        for name, args, code in [
            ("viewer.snapshot", scope, "VIEWER_UNAVAILABLE"),
            ("artifact.get", {**scope, "ref": {**ref, "revision": 2}}, "NOT_FOUND"),
        ]:
            try:
                client.call(name, args)
            except ServiceError as error:
                assert error.code == code
            else:
                raise AssertionError(name)
        Path("proof.json").write_text(json.dumps(dict(result=result, artifact=artifact, payload=payload,
                                                     events=events, operations=operations)), encoding="utf8")
