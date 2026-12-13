# Social Media Sentiment Analysis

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

## Historical research notes

The material below describes earlier workflows. Keep research dependencies separate. The legacy root app.py serves mock data and must stay outside the API deployment.

A consent-based machine learning system that analyzes comments from authorized platform exports or APIs, classifying them as **positive, negative, or neutral** to help local businesses understand their audience.

## MVP

The current app is a local Streamlit workflow. It supports:

- CSV upload with a required `text` column and optional `label` column
- Human labeling of comments before training
- Word and character TF-IDF features for English, Khmer, and Romanized Khmer
- Logistic-regression sentiment classification
- Audience sentiment counts and single-text analysis
- Downloading the labeled dataset

It deliberately does not scrape Facebook pages, collect private data, or publish automated comments. A future connector should use an authorized Meta API integration for Pages the business owns or manages, with consent and App Review where required.

### Run locally

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
streamlit run app.py
```

### Authorized Facebook browser collection

`facebook_reel_comments.py` contains a Selenium helper for an already-authenticated, authorized browser session. It selects **All comments**, expands visible replies, scrolls only the comments panel with a five-second pause, and writes exactly one CSV column named `comment`. Duplicate comment text is intentionally preserved.

The helper does not handle credentials, cookies, CAPTCHA solving, or posting. Example after you create your own Selenium driver and complete any login/CAPTCHA manually:

```python
from facebook_reel_comments import collect_reel_comments

rows = collect_reel_comments(driver, "comments.csv")
print(f"Saved {rows} comments")
```

If Chrome is already exposed through Selenium remote debugging and the Reel is open:

```bash
python run_comments.py --output comments.csv --pause 5
```

CSV example:

```csv
text,label
សេវាកម្មល្អណាស់,positive
ថ្លៃពេក,negative
ធម្មតា,neutral
```

## 1. Problem

Social media engagement metrics do not always reflect audience opinions. Manually analyzing large numbers of comments is time-consuming, especially with Khmer Unicode, Romanized Khmer, and mixed-language text.

## 2. Dataset

- **Sources:** Facebook, TikTok, Instagram, and YouTube
- **Data:** Comments collected through permitted APIs or other authorized methods
- **Target:** comment sentiment
- **Labels:** Positive, Negative, Neutral
- **YouTube notebook data:** `data/commmnet_24k.csv` currently has 27,799 rows. Run the EDA notebook to create `data/comment_24k_clean.csv`, which contains model-specific text columns and the sentiment label. The training notebook then creates its own stratified random split.
- **External data attribution and license:** see [`data/external/AmaanP314-youtube-comment-sentiment/README.md`](data/external/AmaanP314-youtube-comment-sentiment/README.md). The source dataset is marked CC BY-SA 4.0.

Notebook workflow and run order: see [`notebooks/README.md`](notebooks/README.md).

## 3. Machine Learning Approach

The YouTube notebook workflow performs supervised three-class English sentiment classification. It compares word/character TF-IDF with a frozen BGE-base encoder, using a `LinearSVC` classifier and training-only cross-validation for separate `C` selection. Both models are evaluated on validation data. See [`notebooks/README.md`](notebooks/README.md) for the run order and full settings.

## 4. Expected Outcome

A web application that allows users to track supported social media posts, classify accessible comments, and visualize positive, negative, and neutral sentiment percentages.

## 5. Risks

- Platform API restrictions may limit comment collection.
- Romanized Khmer, slang, and sarcasm may reduce classification accuracy.

## Project Roadmap

The project follows these steps to develop a YouTube comment sentiment analysis system:

1. **Data Collection**
   - Method: YouTube Data API.
   - Collect video metadata, comments, video IDs, and timestamps.

2. **Data Labeling**
   - Method: LLM-assisted labeling with human verification.
   - Assign three sentiment classes: Positive, Negative, and Neutral.
   - Label original comments before text cleaning.

3. **Data Preprocessing**
   - Method: NLP text cleaning.
   - Apply lowercasing, URL and noise removal, tokenization, and stopword removal while preserving meaningful sentiment expressions.

4. **Feature Extraction**
   - Method: TF-IDF Vectorization.
   - Convert cleaned comments into numerical feature vectors.

5. **Model Training**
   - Method: Supervised Machine Learning.
   - Train and compare Naïve Bayes, Logistic Regression, and SVM using an 80/20 train-test split.

6. **Model Evaluation**
   - Method: Classification Metrics.
   - Evaluate using Accuracy, Precision, Recall, F1-score, and Confusion Matrix.

7. **Dashboard Development**
   - Method: FastAPI, HTML, CSS, and data visualization.
   - Display sentiment distribution, individual video analysis, and overall audience sentiment.
   
Gemma 4 (31B)
