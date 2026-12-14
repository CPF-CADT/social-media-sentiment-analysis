# YouTube Sentiment EDA and Training

Run these notebooks in order.

## 1. EDA and clean data

Run [youtube_sentiment_eda.ipynb](youtube_sentiment_eda.ipynb). It reads `data/commmnet_24k.csv`, cleans the data, and displays label balance, word clouds, frequent terms, and example comments.

It exports `data/comment_24k_clean.csv` with the two text representations and target label:

- `clean_text`: lowercased, stopword-filtered text with protected negation and lemmatization for TF-IDF.
- `bge_text`: lightly cleaned text that preserves case, emojis, and punctuation for BGE.
- `sentiment`: target label.

## 2. Train and compare

Run [youtube_sentiment_training.ipynb](youtube_sentiment_training.ipynb). It uses seed 42 to make a stratified random split: 70% train, 15% validation, and 15% held-out test. It uses the full training pool with `class_weight="balanced"`; it does not downsample to 10,000 rows.

The notebook compares two `LinearSVC` models:

- TF-IDF word unigrams/bigrams plus character 3–5-grams. Character features are limited to 20,000.
- Frozen `BAAI/bge-base-en-v1.5` embeddings, limited to 512 tokens.

Each model selects its own `C` using 5-fold macro-F1 cross-validation on training data. TF-IDF tests `C` values 0.03, 0.05, and 0.1; BGE tests 0.1, 0.3, 1, 3, and 10. Sigmoid probability calibration also uses training folds. The two individual models are compared on validation.

Validation accuracy, macro precision, macro recall, and macro F1 are reported. Validation errors are saved in `results/svm_final_comparison/`. The test split is not used for tuning and remains reserved for final evaluation.

## Notes

- SVM training has no neural-network epochs or training batch size. BGE's `batch_size` only controls embedding generation.
- BGE-base takes longer and uses more memory than BGE-small. Its embeddings use a separate cache.
- Current notebook outputs are cleared. Run the notebooks to produce updated charts and metrics.


## Lightweight frozen Word2Vec MLP model

Run [word2vec_mlp.ipynb](word2vec_mlp.ipynb) to train the Lightweight Word2Vec-Based Multilayer Perceptron (MLP) for sentiment classification. It uses frozen Word2Vec embeddings, one 64-neuron hidden layer, Adam at 0.001, and a maximum of 30 epochs. The notebook exports the trained model, summary, and test predictions.


Run [fasttext_mlp_frozen.ipynb](fasttext_mlp_frozen.ipynb) for the same lightweight frozen-embedding MLP using FastText vectors. It saves artifacts under `models/fasttext_mlp_frozen/`.
