"""Call from the original trusted notebook kernel. Never fits a model."""
import hashlib
import json
import re
import shutil
from pathlib import Path
from importlib.metadata import version


def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def export(ns, name):
    import joblib
    import numpy as np
    import pandas as pd
    if not re.fullmatch(r"provisional-fasttext-[A-Za-z0-9._-]{1,55}", name):
        raise ValueError("Use provisional-fasttext-<revision>")
    root = Path(ns["PROJECT_ROOT"])
    source = root / "models/fasttext_svm"
    classifier = source / "fasttext_svm.joblib"
    vectors = ns["ft"].wv
    test = ns["test"]
    original = pd.read_csv(source / "fasttext_svm_test_predictions.csv", dtype={"comment_id": str})
    if len(test) != 4161 or list(test["comment_id"]) != list(original["comment_id"]):
        raise ValueError("Unexpected notebook split")
    model = joblib.load(classifier)
    matrix = ns["sentence_vectors"]([ns["tokenize"](s) for s in test["comment"]], vectors)
    np.testing.assert_allclose(matrix, ns["X_test"], atol=1e-7)
    scores = model.predict_proba(matrix)
    np.testing.assert_array_equal(model.classes_[scores.argmax(axis=1)], original["predicted"])
    np.testing.assert_allclose(scores.max(axis=1), original["confidence"], atol=1e-7)
    texts = ["I really enjoyed this video.", "I can't stand it!", "Is this at 3:55?", "unseenwordxyz"]
    probe = ns["sentence_vectors"]([ns["tokenize"](s) for s in texts], vectors)
    out = root / "models/registry" / name
    out.mkdir(parents=True, exist_ok=False)
    shutil.copyfile(classifier, out / "classifier.joblib")
    vectors.save(str(out / "vectors.ft"), separately=[])
    (out / "parity.json").write_text(json.dumps(dict(texts=texts, scores=model.predict_proba(probe).tolist())))
    libs = ("numpy", "scipy", "scikit-learn", "joblib", "gensim", "contractions",
            "textsearch", "pyahocorasick", "anyascii")
    versions = {k: version(k) for k in libs}
    (out / "requirements.lock").write_text("".join(f"{k}=={v}\n" for k,v in versions.items()))
    files = {p.name: sha(p) for p in out.iterdir()}
    info = dict(version=name, name="Provisional FastText SVM", architecture="fasttext-svm-v1",
                languages=["en"], library_versions=versions, files=files,
                pretrained={"fasttext": files["vectors.ft"]}, snapshot_sha256={"vectors": files["vectors.ft"]},
                artifact_sha256=files["classifier.joblib"], label_order=model.classes_.tolist(),
                training_dataset_sha256=sha(ns["DATA_PATH"]),
                research_sha256=sha(root / "notebooks/fasttext_logistic_svm.ipynb"))
    path = out / "manifest.json"
    path.write_text(json.dumps(info, sort_keys=True, indent=2))
    print(path, sha(path))
