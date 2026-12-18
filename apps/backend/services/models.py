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
    return re.sub(r"\s+", " ", text).strip()


class ModelRegistry:
    """Lazy-load supported sklearn artifacts and their matching feature pipeline."""
    def __init__(self):
        self._loaded = {}
        self._vectorizer = None

    def available(self):
        entries = []
        for summary in sorted(MODELS_DIR.glob("*/*_summary.json")):
            try:
                info = json.loads(summary.read_text(encoding="utf-8"))
                model_id = info["model_name"]
                artifact = MODELS_DIR / summary.parent.name / f"{model_id}.joblib"
                if artifact.exists() and model_id.startswith("tfidf_"):
                    entries.append({"id": model_id, "name": model_id.replace("_", " ").title(),
                                    "accuracy": info.get("test", {}).get("accuracy"),
                                    "macro_f1": info.get("test", {}).get("macro_f1")})
            except (OSError, ValueError, KeyError):
                continue
        return entries

    def _load_vectorizer(self):
        """Rebuild the notebook's deterministic training feature space."""
        import pandas as pd
        from sklearn.model_selection import train_test_split
        from sklearn.feature_extraction.text import TfidfVectorizer
        from sklearn.pipeline import FeatureUnion
        data = pd.read_csv(MODELS_DIR.parent / "data" / "comments_fasttext.csv")
        labels = data["sentiment"]
        train_val, _ = train_test_split(data, test_size=0.15, random_state=42, stratify=labels)
        train, _ = train_test_split(train_val, test_size=(0.15 / 0.85), random_state=42, stratify=train_val["sentiment"])
        vectorizer = FeatureUnion([
            ("word", TfidfVectorizer(tokenizer=str.split, token_pattern=None, ngram_range=(1, 2), min_df=2, sublinear_tf=True)),
            ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), min_df=2, sublinear_tf=True)),
        ])
        vectorizer.fit([prepare_text(text).lower() for text in train["comment"]])
        return vectorizer

    def predict(self, model_ids: list[str], texts: list[str]):
        from joblib import load
        available = {item["id"] for item in self.available()}
        unknown = set(model_ids) - available
        if unknown:
            raise HTTPException(422, f"Unavailable model(s): {', '.join(sorted(unknown))}")
        if not model_ids or not texts:
            return {model_id: [] for model_id in model_ids}
        if self._vectorizer is None:
            self._vectorizer = self._load_vectorizer()
        features = self._vectorizer.transform([prepare_text(text).lower() for text in texts])
        output = {}
        for model_id in model_ids:
            if model_id not in self._loaded:
                directory = MODELS_DIR / model_id.rsplit("_", 1)[0]
                self._loaded[model_id] = load(directory / f"{model_id}.joblib")
            model = self._loaded[model_id]
            output[model_id] = model.predict(features).tolist()
        return output
