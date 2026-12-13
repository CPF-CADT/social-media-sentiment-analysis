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
 