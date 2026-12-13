"""Resolve revisions separately from fetching reviewed assets."""
import ast
import json
import re
import sys
from pathlib import Path
from urllib.request import urlopen


def names():
    tree = ast.parse(Path("utils/sentiment_predictor.py").read_text(encoding="utf8"))
    values = {node.targets[0].id: ast.literal_eval(node.value)
              for node in tree.body if isinstance(node, ast.Assign)
              and getattr(node.targets[0], "id", "") in {"SENTIMENT", "EMOTION", "ENCODERS"}}
    return [values["SENTIMENT"], values["EMOTION"], *values["ENCODERS"]]


def main():
    command, path = sys.argv[1:]
    path = Path(path)
    if command == "resolve":
        pins = {}
        for repo in names():
            with urlopen("https://huggingface.co/api/models/" + repo, timeout=30) as response:
                data = json.load(response)
            if not re.fullmatch("[a-f0-9]{40}", data["sha"]):
                raise ValueError(repo)
            pins[repo] = data["sha"]
            print(repo, data["sha"], flush=True)
        with path.open("x") as stream:
            json.dump(pins, stream, indent=2)
        return
    if command != "fetch":
        raise ValueError("Use resolve or fetch followed by the pins file")
    from huggingface_hub import snapshot_download
    from inference_service.predictor import WEIGHTS,snapshot_hashes
    pins = json.loads(path.read_text())
    if set(pins) != set(names()):
        raise ValueError("Unexpected model set")
    for repo, revision in pins.items():
        if not re.fullmatch("[a-f0-9]{40}", revision) or WEIGHTS[repo]["revision"]!=revision:
            raise ValueError(repo)
        weight=WEIGHTS[repo]["file"]
        root = Path(snapshot_download(repo, revision=revision, max_workers=2,
                    allow_patterns=["*.json", "*.txt", weight],
                    ignore_patterns=["onnx/*", "openvino/*"]))
        if not (root / weight).is_file():
            raise ValueError("Missing weights for " + repo)
        snapshot_hashes({repo:revision})


if __name__ == "__main__":
    main()
