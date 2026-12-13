# Argilla sentiment labeling (Argilla 1.1.0)

This workflow uses the selected **BGE-base + calibrated Linear SVM (C=1.0)** model. Argilla shows the model suggestion and three class scores; a person supplies the final annotation. The workflow defaults to the validation and test splits so the model did not train on the comments being reviewed. Existing `sentiment` labels are saved locally for comparison and are not uploaded to Argilla.

## 1. Train and save the model

Run all cells in `notebooks/youtube_sentiment_training.ipynb`. It writes the model and split IDs to `results/svm_final_comparison/`.

## 2. Prepare held-out records

From the repository root, using the project environment that has the notebook's dependencies:

```bash
.venv/bin/python annotation/prepare_argilla_sentiment.py
```

This creates `results/argilla_labeling/argilla_predictions.csv` and a separate `source_label_reference.csv`. To include the training set as well, pass `--all-comments`; those predictions are in-sample and may be overconfident.

## 3. Start Argilla 1.1 locally

The project uses Python 3.14, so keep this legacy Argilla server in its own Python 3.10 environment. On this Mac, create it with:

```bash
python3.10 -m venv .venv-argilla
.venv-argilla/bin/python -m pip install "Cython<3" "setuptools<70" wheel
.venv-argilla/bin/python -m pip install --no-build-isolation "PyYAML==5.4.1"
.venv-argilla/bin/python -m pip install -r annotation/requirements_argilla_v1.txt pandas
```

The PyYAML build-tool step and `numpy<2` pin are needed by Argilla 1.1's older dependencies. Start Elasticsearch 7.10.2 (Docker Desktop must be running):

```bash
docker run -d --name elasticsearch-for-argilla \
  -p 9200:9200 -p 9300:9300 \
  -e "ES_JAVA_OPTS=-Xms512m -Xmx512m" \
  -e "discovery.type=single-node" \
  docker.elastic.co/elasticsearch/elasticsearch-oss:7.10.2
```

Then start the web server from the repository root and leave that terminal open:

```bash
.venv-argilla/bin/python -m argilla
```

Open `http://localhost:6900`; the documented initial login is `argilla` / `1234`. The client defaults to that local URL and API key `rubrix.apikey` (the default key used by Argilla 1.1.0’s installed client/server); set `ARGILLA_API_URL`, `ARGILLA_API_KEY`, or `ARGILLA_WORKSPACE` if your settings differ. To stop safely, press `Ctrl+C` in the Argilla terminal and run `docker stop elasticsearch-for-argilla`. Avoid removing the Elasticsearch container if you want to keep its stored data.

## 4. Upload and label

After the server starts, run:

```bash
.venv-argilla/bin/python annotation/upload_argilla_sentiment.py
```

The script creates dataset `youtube-sentiment-bge-base-review`. Open it in Argilla and review/correct predictions. Do not treat suggestions as ground truth.

## 4. Export labels and check agreement

After annotation, run:

```bash
python annotation/export_argilla_sentiment.py
```

Outputs:

- `argilla_reviewed_labels.csv`: `comment_id,sentiment`, suitable for downstream review workflows.
- `argilla_label_comparison.csv`: human label, model prediction, confidence, and source sentiment for checking agreement.

Agreement with the source labels is only a comparison; it does not establish that either label is correct. The reviewed CSV contains only labels actually annotated in Argilla.
