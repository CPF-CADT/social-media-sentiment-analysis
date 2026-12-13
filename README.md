# Social Media Sentiment Analysis
 
A consent-based machine learning system that classifies social media comments as **positive, negative, or neutral** to help local businesses understand their audience.
 
## Problem
 
Engagement metrics do not show what people actually think, and reading comments by hand is slow, especially with Khmer, Romanized Khmer, and mixed-language text.
 
## Workflow
 
1. **Collect:** comments from Facebook, TikTok, Instagram, and YouTube through permitted APIs or other authorized methods.
2. **Clean:** remove noise, duplicates, and conflicting labels.
3. **Baseline Dataset:** `data/comments_fasttext.csv` (`27,739` labeled comments).
4. **Feature Extraction & Training:** compare 4 feature extractors (`TF-IDF`, `Word2Vec`, `FastText`, `GloVe`) × 3 classifiers (`Logistic Regression`, `Linear SVM`, `Naive Bayes`) using a 70/15/15 stratified split (`notebooks/tfidf_logistic_svm_nb.ipynb`, `word2vec_logistic_svm_nb.ipynb`, `fasttext_logistic_svm_nb.ipynb`, `glove_logistic_svm_nb.ipynb`).
5. **Compare:** review accuracy, F1, and confusion matrices in the dashboard (`dashboard/`).
 
## Project Structure
 
| Folder | Contents |
|---|---|
| `data/` | Raw, cleaned, and relabeled comments |
| `annotation/` | Relabeling notebooks |
| `notebooks/` | Cleaning, EDA, and model training |
| `models/` | Trained models and evaluation results |
| `scripts/` | Helper scripts |
| `dashboard/` | Model comparison dashboard |
 
## View the Dashboard
 
```bash
python3 -m http.server 8000
```
 
Open <http://localhost:8000/dashboard/>.
 
## Expected Outcome
 
A web app that tracks supported posts, classifies their comments, and shows the share of positive, negative, and neutral sentiment.
 
## Risks
 
- Platform API restrictions may limit comment collection.
- Romanized Khmer, slang, and sarcasm may reduce accuracy.
 
## Attribution
 
External data is licensed under CC BY-SA 4.0. See [`data/external/`](data/external/).

## Creator Insights

> Release status — Local integration only. See [release readiness](docs/RELEASE_READINESS.md), [model verification](docs/MODEL_VERIFICATION_REPORT.md) and [operator guide](docs/DEPLOYMENT_GUIDE.md) before enabling any external access.

Run the React application, same-origin gateway, FastAPI, PostgreSQL 16, Redis, RQ workers and private inference service with Docker Compose v2.24 or newer.

```sh
docker compose up --build
```

Open [Creator Insights](http://localhost:8080/) and register. Local database and service credentials are generated in a private volume on first start. Live YouTube collection is disabled. Without an independently trusted model the API reports degraded health and scoring is unavailable. The 85% target remains unverified.

For a standalone demo, run `bun install --frozen-lockfile` and `bun run dev:demo` in frontend/ with Bun 1.4.5 and Node 22.22. Select Demo User or Demo Administrator. Demo results are illustrative.

- [Deployment guide](docs/DEPLOYMENT_GUIDE.md) and [backend operations](docs/BACKEND_HANDOFF.md)
- [Implementation status](docs/IMPLEMENTATION_STATUS.md) and [acceptance matrix](docs/ACCEPTANCE_MATRIX.md)
- [Integration report](docs/API_INTEGRATION_REPORT.md), [endpoint inventory](contracts/ENDPOINTS.md) and [local OpenAPI UI](http://localhost:8000/docs)
- [Full-stack audit](docs/FULLSTACK_AUDIT.md), [test report](docs/TEST_REPORT.md), [decisions](docs/DECISIONS.md) and [compliance](docs/compliance.md)
