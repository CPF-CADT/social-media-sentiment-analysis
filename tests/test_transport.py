"""Fail on missing client operations or a stale generated projection."""
from pathlib import Path
import json
import re


def test_transport_inventory():
    client = Path("frontend/src/api")
    assert (client / "generated.ts").read_bytes() == Path("contracts/api-types.ts").read_bytes()
    code = (client / "httpTransport.ts").read_text(encoding="utf8")
    spec = json.loads(Path("contracts/openapi.json").read_text())
    expected = {(method.upper(), path.removeprefix("/api/v1"))
                for path, methods in spec["paths"].items() for method in methods
                if path.startswith("/api/v1/") and not path.endswith(("/health/live", "/file"))}
    calls = set()
    for match in re.finditer(r"requestJson(?:<\w+>)?\(['`](/[^'`]+)['`],\s*\{([^}]*)", code):
        path = re.sub(r"\$\{[^}]+\}", "{id}", match.group(1))
        method = re.search(r"method: '(\w+)'", match.group(2))
        calls.add((method.group(1) if method else "GET", path))
    assert expected == calls, (expected - calls, calls - expected)
