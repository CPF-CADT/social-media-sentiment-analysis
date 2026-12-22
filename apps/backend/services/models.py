import json
import re

from fastapi import HTTPException

from apps.backend.config import MODELS_DIR


def prepare_text(text: str) -> str:
    import html
    import unicodedata
    try:
        import contractions
        fix = contractions.fix
    except ImportError:
        fix = lambda value: value
    text = unicodedata.normalize("NFKC", html.unescape(str(text))).replace("’", "'").replace("‘", "'")
    text = re.sub(r"https?://\S+|www\.\S+", " ", text)
    text = re.sub(r"\b(?:\d+:)?\d{1,2}:\d{2}\b", " ", text)
    text = re.sub(r"</?[A-Za-z][^>]*>", " ", text)
    return fix(re.sub(r"\s+", " ", text).strip())


class ModelRegistry:
    """Lazy-load supported sklearn artifacts and their matching feature pipeline."""
    def __init__(self, include_embeddings=False):
        self._loaded = {}
        self._vectorizer = None
        self._include_embeddings = include_embeddings

    def available(self):
        entries = []
        for summary in sorted(MODELS_DIR.glob("*/*_summary.json")):
            try:
                info = json.loads(summary.read_text(encoding="utf-8"))
                model_id = info["model_name"]
                artifact = MODELS_DIR / summary.parent.name / f"{model_id}.joblib"
                supported = model_id.startswith("tfidf_") or (
                    self._include_embeddings and model_id.startswith(("word2vec_", "fasttext_"))
                )
                if model_id.startswith("word2vec_") and not (MODELS_DIR / "word2vec_vectors.joblib").is_file():
                    continue
                if artifact.exists() and supported:
                    entries.append({"id": model_id, "name": model_id.replace("_", " ").title(),
                                    "accuracy": info.get("test", {}).get("accuracy"),
                                    "macro_f1": info.get("test", {}).get("macro_f1")})
            except (OSError, ValueError, KeyError):
                continue
        return entries

    def _load_vectorizer(self):
        from joblib import load

        path = MODELS_DIR / "tfidf_vectorizer.joblib"
        if not path.is_file():
            raise HTTPException(503, "The fitted TF-IDF vectorizer is missing. Run the TF-IDF training notebook.")
        return load(path)

    def predict(self, model_ids: list[str], texts: list[str], *, with_scores=False):
        from joblib import load
        available = {item["id"] for item in self.available()}
        unknown = set(model_ids) - available
        if unknown:
            raise HTTPException(422, f"Unavailable model(s): {', '.join(sorted(unknown))}")
        if not model_ids or not texts:
            return {model_id: [] for model_id in model_ids}
        prepared = [prepare_text(text).lower() for text in texts]
        features_by_family = {}
        output = {}
        for model_id in model_ids:
            family = model_id.split("_", 1)[0]
            if family not in features_by_family:
                if family == "tfidf":
                    if self._vectorizer is None:
                        self._vectorizer = self._load_vectorizer()
                    features_by_family[family] = self._vectorizer.transform(prepared)
                else:
                    from apps.backend.services.embeddings import transform

                    features_by_family[family] = transform(family, prepared)
            if model_id not in self._loaded:
                directory = MODELS_DIR / model_id
                self._loaded[model_id] = load(directory / f"{model_id}.joblib")
            model = self._loaded[model_id]
            features = features_by_family[family]
            if with_scores:
                scores = model.predict_proba(features)
                winners = scores.argmax(axis=1)
                output[model_id] = [
                    (str(model.classes_[winner]), float(row[winner]))
                    for row, winner in zip(scores, winners)
                ]
            else:
                output[model_id] = model.predict(features).tolist()
        return output
