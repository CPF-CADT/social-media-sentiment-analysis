"""Mini-batch multinomial logistic regression for sparse TF-IDF features."""

import numpy as np
from scipy import sparse
from sklearn.base import BaseEstimator, ClassifierMixin
from sklearn.metrics import f1_score


class MiniBatchLogisticRegression(ClassifierMixin, BaseEstimator):
    def __init__(
        self,
        batch_size=256,
        max_epochs=30,
        learning_rate=0.5,
        l2=1e-4,
        patience=4,
        min_delta=1e-4,
        random_state=42,
    ):
        self.batch_size = batch_size
        self.max_epochs = max_epochs
        self.learning_rate = learning_rate
        self.l2 = l2
        self.patience = patience
        self.min_delta = min_delta
        self.random_state = random_state

    def fit(self, X, y, X_val, y_val):
        if self.batch_size < 1 or self.max_epochs < 1 or self.patience < 1:
            raise ValueError("batch_size, max_epochs, and patience must be positive")
        if self.learning_rate <= 0 or self.l2 < 0 or self.min_delta < 0:
            raise ValueError("learning_rate must be positive; l2 and min_delta cannot be negative")

        X = sparse.csr_matrix(X, dtype=np.float64)
        X_val = sparse.csr_matrix(X_val, dtype=np.float64)
        y = np.asarray(y)
        y_val = np.asarray(y_val)
        if X.shape[0] != len(y) or X_val.shape[0] != len(y_val):
            raise ValueError("Feature and label row counts must match")
        if X.shape[1] != X_val.shape[1]:
            raise ValueError("Training and validation feature counts must match")
        if X.shape[0] == 0 or X_val.shape[0] == 0:
            raise ValueError("Training and validation sets must be nonempty")

        self.classes_ = np.unique(y)
        if len(self.classes_) < 2 or not np.isin(y_val, self.classes_).all():
            raise ValueError("Training needs at least two classes and must include validation classes")
        y_index = np.searchsorted(self.classes_, y)
        n_samples, self.n_features_in_ = X.shape
        n_classes = len(self.classes_)
        self.coef_ = np.zeros((n_classes, self.n_features_in_), dtype=np.float64)
        self.intercept_ = np.zeros(n_classes, dtype=np.float64)
        rng = np.random.default_rng(self.random_state)
        self.history_ = []
        self.best_val_macro_f1_ = -np.inf
        self.best_epoch_ = 0
        epochs_without_improvement = 0

        for epoch in range(1, self.max_epochs + 1):
            for batch_indices in np.array_split(
                rng.permutation(n_samples),
                range(self.batch_size, n_samples, self.batch_size),
            ):
                batch = X[batch_indices]
                gradient, intercept_gradient = self._batch_gradient(
                    batch, y_index[batch_indices]
                )
                self.coef_ -= self.learning_rate * gradient
                self.intercept_ -= self.learning_rate * intercept_gradient

            val_score = float(f1_score(y_val, self.predict(X_val), average="macro"))
            self.history_.append({"epoch": epoch, "val_macro_f1": val_score})
            if val_score > self.best_val_macro_f1_ + self.min_delta:
                self.best_val_macro_f1_ = val_score
                self.best_epoch_ = epoch
                best_coef = self.coef_.copy()
                best_intercept = self.intercept_.copy()
                epochs_without_improvement = 0
            else:
                epochs_without_improvement += 1
            print(f"Epoch {epoch:02d} | Validation macro F1: {val_score:.4f}")
            if epochs_without_improvement >= self.patience:
                print(f"Stopped early; restoring epoch {self.best_epoch_}.")
                break

        self.n_epochs_ = epoch
        self.coef_ = best_coef
        self.intercept_ = best_intercept
        return self

    def _batch_gradient(self, batch, y_index):
        logits = np.asarray(batch @ self.coef_.T) + self.intercept_
        logits -= logits.max(axis=1, keepdims=True)
        probabilities = np.exp(logits)
        probabilities /= probabilities.sum(axis=1, keepdims=True)
        probabilities[np.arange(len(y_index)), y_index] -= 1
        probabilities /= len(y_index)
        gradient = np.asarray(batch.T @ probabilities).T + self.l2 * self.coef_
        return gradient, probabilities.sum(axis=0)

    def predict_proba(self, X):
        X = sparse.csr_matrix(X, dtype=np.float64)
        if X.shape[1] != self.n_features_in_:
            raise ValueError("Unexpected number of features")
        logits = np.asarray(X @ self.coef_.T) + self.intercept_
        logits -= logits.max(axis=1, keepdims=True)
        probabilities = np.exp(logits)
        return probabilities / probabilities.sum(axis=1, keepdims=True)

    def predict(self, X):
        return self.classes_[self.predict_proba(X).argmax(axis=1)]


class MiniBatchLinearSVM(MiniBatchLogisticRegression):
    """One-vs-rest squared-hinge classifier with the same training loop."""

    def _batch_gradient(self, batch, y_index):
        scores = np.asarray(batch @ self.coef_.T) + self.intercept_
        signed = -np.ones_like(scores)
        signed[np.arange(len(y_index)), y_index] = 1
        active_margin = np.maximum(1 - signed * scores, 0)
        score_gradient = -2 * signed * active_margin / scores.size
        gradient = np.asarray(batch.T @ score_gradient).T + self.l2 * self.coef_
        return gradient, score_gradient.sum(axis=0)

    def predict_proba(self, X):
        """Return uncalibrated softmax scores for the shared reporting format."""
        return super().predict_proba(X)
