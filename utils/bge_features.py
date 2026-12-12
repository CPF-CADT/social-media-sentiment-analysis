"""Frozen BGE sentence embeddings for scikit-learn classification pipelines."""
from functools import lru_cache
from pathlib import Path

import joblib
import numpy as np
from sklearn.base import BaseEstimator, TransformerMixin
from sklearn.utils.validation import check_is_fitted


@lru_cache(maxsize=2)
def _load_encoder(model_name, revision, device, max_length, model_cache_dir):
    from sentence_transformers import SentenceTransformer

    encoder = SentenceTransformer(
        model_name, revision=revision, device=device,
        cache_folder=model_cache_dir, trust_remote_code=False,
    )
    encoder.max_seq_length = max_length
    return encoder


def _encode_documents(documents, model_name, revision, device, max_length,
                      model_cache_dir, batch_size):
    encoder = _load_encoder(model_name, revision, device, max_length, model_cache_dir)
    # No retrieval instruction: comments are being classified, not used as queries.
    return np.asarray(encoder.encode(
        list(documents), batch_size=batch_size, convert_to_numpy=True,
        normalize_embeddings=True, show_progress_bar=True, prompt='',
    ), dtype=np.float32)


class FrozenBGEVectorizer(TransformerMixin, BaseEstimator):
    """Encode text with pretrained BGE; fit() never updates encoder weights.

    Cached embeddings depend on exact text and encoder settings, not on labels.
    Cache sharing across splits is safe here because the encoder remains frozen.
    """

    def __init__(self, model_name='BAAI/bge-small-en-v1.5', revision=None,
                 batch_size=32, max_length=512, device='cpu', cache_dir=None,
                 model_cache_dir=None):
        self.model_name = model_name
        self.revision = revision
        self.batch_size = batch_size
        self.max_length = max_length
        self.device = device
        self.cache_dir = cache_dir
        self.model_cache_dir = model_cache_dir

    def _source(self):
        local_path = getattr(self, 'encoder_path_', None)
        if local_path is not None and Path(local_path).is_dir():
            return local_path, None
        return self.model_name, self.revision

    def _encoder(self):
        model_name, revision = self._source()
        return _load_encoder(model_name, revision, self.device, self.max_length,
                             self.model_cache_dir)

    def fit(self, X, y=None):
        self.n_features_out_ = int(self._encoder().get_sentence_embedding_dimension())
        if self.n_features_out_ != 384:
            raise ValueError('bge-small-en-v1.5 should produce 384-dimensional embeddings.')
        return self

    def transform(self, X):
        check_is_fitted(self, 'n_features_out_')
        documents = tuple(str(text) for text in X)
        if not documents:
            return np.empty((0, self.n_features_out_), dtype=np.float32)
        model_name, revision = self._source()
        encode = joblib.Memory(location=self.cache_dir, verbose=0).cache(_encode_documents)
        result = encode(documents, model_name, revision, self.device, self.max_length,
                        self.model_cache_dir, self.batch_size)
        if result.shape != (len(documents), self.n_features_out_) or not np.isfinite(result).all():
            raise ValueError('BGE returned invalid embeddings.')
        return result

    def export_encoder(self, directory):
        """Save frozen weights beside the SVM so loading can work offline."""
        directory = Path(directory).resolve()
        directory.mkdir(parents=True, exist_ok=True)
        self._encoder().save(str(directory))
        self.encoder_path_ = str(directory)
        return self.encoder_path_
