"""Private, original notebook export only. No training dependencies in the API."""
import html
import json
import os
import re
import unicodedata
from importlib.metadata import version
from .package import digest
from .predictor import ordered, outcome, language

LIBS = ("numpy", "scipy", "scikit-learn", "joblib", "gensim", "contractions",
        "textsearch", "pyahocorasick", "anyascii")


def tokenize(text):
    import contractions
    text = unicodedata.normalize("NFKC", html.unescape(str(text))).replace("’", "'").replace("‘", "'")
    text = re.sub(r"https?://\S+|www\.\S+", " ", text)
    text = re.sub(r"\b(?:\d+:)?\d{1,2}:\d{2}\b", " ", text)
    text = re.sub(r"</?[A-Za-z][^>]*>", " ", text)
    text = contractions.fix(re.sub(r"\s+", " ", text).strip()).lower()
    return re.findall(r"[a-z]+(?:'[a-z]+)?|[!?]", text)


def features(texts, vectors):
    import numpy as np
    rows = [np.mean([vectors[w] for w in tokenize(t) if w in vectors]
                    or [np.zeros(200, dtype=np.float32)], axis=0) for t in texts]
    x = np.array(rows, dtype=np.float32)
    return x / np.maximum(np.linalg.norm(x, axis=1, keepdims=True), 1e-9)


class FastTextAdapter:
    def __init__(self, classifier, vectors):
        self.model, self.vectors = classifier, vectors

    def embed(self, texts):
        return features(texts, self.vectors).tolist()

    def predict_one(self, text):
        return self.predict_detailed([text])[0]

    def predict_detailed(self, texts, cache=False):
        import langid
        if not isinstance(texts, list) or not 1 <= len(texts) <= 256 or any(
                not isinstance(t, str) or len(t) > 5000 for t in texts):
            raise ValueError("Invalid input")
        states = [language(t, lambda s: langid.classify(s)[0]) for t in texts]
        valid = [t for t, state in zip(texts, states) if not state]
        scores = iter(self.model.predict_proba(features(valid, self.vectors)) if valid else [])
        return [outcome(state) if state else ordered(self.model.classes_, next(scores)) for state in states]

    def close(self):
        self.model = self.vectors = None


def load_private(root, name, pin):
    from urllib.parse import urlsplit
    if (os.getenv("APP_ENV") != "test" or os.getenv("YOUTUBE_APPROVED") != "false"
            or urlsplit(os.getenv("ORIGIN", "")).hostname != "127.0.0.1"
            or not pin or digest(root / "manifest.json") != pin):
        raise ValueError("Private stack and approved manifest required")
    info = json.loads((root / "manifest.json").read_text())
    if (info["version"] != name or info["architecture"] != "fasttext-svm-v1"
            or info["library_versions"] != {k: version(k) for k in LIBS}
            or info["artifact_sha256"] != info["files"]["classifier.joblib"]
            or info["snapshot_sha256"] != {"vectors": info["files"]["vectors.ft"]}):
        raise ValueError("Package mismatch")
    required = {"classifier.joblib", "vectors.ft", "parity.json", "requirements.lock"}
    if name.startswith("provisional-fasttext-repro-"):
        required.add("evaluation.json")
    if set(info["files"]) != required:
        raise ValueError("Missing package file")
    for file, expected in info["files"].items():
        if (root / file).is_symlink() or digest(root / file) != expected:
            raise ValueError("Invalid file")
    import joblib
    import numpy as np
    from gensim.models.fasttext import FastTextKeyedVectors
    from sklearn.calibration import CalibratedClassifierCV
    from sklearn.svm import LinearSVC
    model = joblib.load(root / "classifier.joblib")
    vectors = FastTextKeyedVectors.load(str(root / "vectors.ft"))
    if (not isinstance(model, CalibratedClassifierCV) or not isinstance(model.estimator, LinearSVC)
            or model.n_features_in_ != 200 or vectors.vector_size != 200):
        raise ValueError("Unexpected model")
    adapter = FastTextAdapter(model, vectors)
    parity = json.loads((root / "parity.json").read_text())
    scores = model.predict_proba(features(parity["texts"], vectors))
    np.testing.assert_allclose(scores, parity["scores"], atol=1e-7, rtol=1e-6)
    if adapter.predict_one("I really enjoyed this video.")["status"] != "scored":
        raise ValueError("Warmup failed")
    return adapter, dict(info, manifest_sha256=pin)
