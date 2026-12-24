"""Synchronous, protocol-1 client for the local Open AI4S Core Service."""

import hashlib
import json
import os
import re
from contextlib import contextmanager
from http.client import HTTPConnection, HTTPException
from pathlib import Path
from urllib.parse import quote, urlencode


class ServiceError(Exception):
    def __init__(self, status: int, detail: dict):
        super().__init__(detail["message"])
        self.status = status
        self.detail = detail
        self.code = detail["code"]
        self.missing = detail.get("missing", [])
        self.conflict = detail.get("conflict")


class Client:
    def __init__(self, connection: dict, *, timeout: float = 15):
        match = re.fullmatch(r"http://127\.0\.0\.1:(\d+)", connection["url"])
        if not match or not 0 < int(match[1]) <= 65535:
            raise ValueError("Expected a loopback Core Service address")
        self.workspace_id = connection["workspaceId"]
        self._port = int(match[1])
        self._headers = {
            "Authorization": "Bearer " + connection["token"],
            "X-AI4S-Workspace": self.workspace_id,
            "X-AI4S-Protocol": "1",
        }
        self._timeout = timeout
        self._closed = False
        self._responses = set()
        with self._request("health") as response:
            self.health = json.load(response)
        protocol = self.health["protocol"]
        if not protocol["min"] <= 1 <= protocol["max"]:
            raise ServiceError(426, {"code": "INVALID_INPUT", "message": "Protocol 1 required.", "missing": ["protocol"]})

    @classmethod
    def discover(cls, workspace, discovery_dir=None, **kwargs):
        """Connect to an existing local service using the host discovery directory."""
        canonical = str(Path(workspace).resolve())
        if os.name == "nt":
            canonical = canonical.lower()
        directory = Path(discovery_dir) if discovery_dir else Path.home() / ".open-ai4s" / "services"
        key = hashlib.sha256(canonical.encode()).hexdigest()
        path = directory / (key + ".json")
        try:
            descriptor = json.loads(path.read_text(encoding="utf-8"))
        except FileNotFoundError as error:
            raise ServiceError(0, {"code": "UNREACHABLE", "message": "Start Core Service and retry."}) from error
        return cls(descriptor, **kwargs)

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()

    def close(self):
        self._closed = True
        for response in self._responses.copy():
            response.close()
        self._responses.clear()

    @contextmanager
    def _request(self, path, body=None):
        if self._closed:
            raise RuntimeError("Client is closed")
        conn = HTTPConnection("127.0.0.1", self._port, timeout=self._timeout)
        headers = {} if path == "health" else self._headers.copy()
        headers["Connection"] = "close"
        if body is not None:
            headers["Content-Type"] = "application/octet-stream" if isinstance(body, bytes) else "application/json"
            if not isinstance(body, bytes):
                body = json.dumps(body, allow_nan=False, ensure_ascii=False).encode()
        try:
            conn.request("GET" if body is None else "POST", "/v1/" + path, body, headers)
            with conn.getresponse() as response:
                if response.status != 200:
                    raise ServiceError(response.status, json.load(response)["error"])
                self._responses.add(response)
                try:
                    yield response
                finally:
                    self._responses.discard(response)
        except (OSError, HTTPException) as error:
            raise ServiceError(0, {"code": "UNREACHABLE", "message": "Reconnect and retry with the same key or cursor."}) from error
        finally:
            conn.close()

    def operations(self, project_id=None, *, detail=None):
        params = {}
        if project_id is not None:
            params["projectId"] = project_id
        if detail is not None:
            params["detail"] = detail
        query = "?" + urlencode(params) if params else ""
        with self._request("operations" + query) as response:
            return json.load(response)["operations"]

    def workspace(self, project_id=None, *, include_operations=False):
        payload = {}
        if project_id is not None:
            payload["projectId"] = project_id
        if include_operations:
            payload["includeOperations"] = True
        return self.call("workspace.inspect", payload)

    def invoke(self, operation_id: str, data: dict, *, version=None, idempotency_key=None, background=False):
        """Return the original JSON envelope including output and receipt."""
        body = {"input": data, "background": background}
        if version is not None:
            body["version"] = version
        if idempotency_key is not None:
            body["idempotencyKey"] = idempotency_key
        with self._request("operations/" + quote(operation_id, safe=""), body) as response:
            return json.load(response)

    def call(self, operation_id: str, data: dict, **options):
        return self.invoke(operation_id, data, **options)["output"]

    def describe(self, project_id, operation_id, version=None):
        payload = {"id": operation_id}
        if project_id is not None:
            payload["projectId"] = project_id
        if version is not None:
            payload["version"] = version
        return self.call("operation.describe", payload)

    def artifact(self, project_id, ref):
        return self.call("artifact.get", {"projectId": project_id, "ref": ref})

    def upload(self, project_id: str, data: bytes) -> str:
        with self._request("uploads?" + urlencode({"projectId": project_id}), bytes(data)) as response:
            return json.load(response)["uploadId"]

    def asset(self, project_id: str, asset_id: str) -> bytes:
        path = "assets/" + quote(asset_id, safe="") + "?" + urlencode({"projectId": project_id})
        with self._request(path) as response:
            return response.read()

    def job(self, project_id, job_id):
        return self.call("job.get", {"projectId": project_id, "jobId": job_id})

    def events(self, project_id: str, *, after: int):
        """Read SSE events. Resume with the last processed sequence in this project."""
        query = urlencode({"projectId": project_id, "after": after})
        with self._request("events?" + query) as response:
            while not self._closed:
                line = response.readline()
                if not line:
                    return
                if line.startswith(b"data:"):
                    event = json.loads(line[5:])
                    if event["projectId"] != project_id or event["sequence"] <= after:
                        raise ValueError("Unexpected project or event sequence")
                    after = event["sequence"]
                    yield event
