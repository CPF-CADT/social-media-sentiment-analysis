# Baseline before implementation
git status -sb showed only untracked docs/ on feature/creator-insights-backend. git log -4 and git branch -avv put main and HEAD at dafdf21 (after 82e53fd, ef1f85d, 03007e8). No tracked AGENTS.md or test files. experiment/accuracy-85 a825c5d contains final_test.py, final_model.ipynb and Terraform. origin/nlp/feature-extraction a80da2d incorporates the experiment. label-fix 6581422 has blind sheets and label changes, no proof of independent adjudication. No merges.
 
Get-ChildItem and Get-Content found app.py mock dashboard and in-memory /api/videos, static prototype, dashboard folder, no exported frontend. Local data includes comments, clean, GloVe and word2vec variants, commmnet_24k_v2, label changes and video_links. Downloader references AnandforU/youtube-comment-insights-clean. Verify split provenance, external negatives and licensing before use. Notebooks include FastText, SVM, logistic and YouTube training. utils/collector.py writes files via Google client and dotenv missing from root requirements. Root includes LLM SDKs unsuitable for serving. Keep research isolated.
 
Unlike Appendix A, ignored models/sentiment_model.joblib exists. Get-FileHash SHA256 0786C4F52A364053F388F2C657932D042C0F84374FB4B1148B1E011DD1B57E8E is an observation only. No trusted manifest. Adjacent JSON reports accuracy .7346, macro F1 .6972 over 4801, .8602 at .5915 coverage. Neither verified nor evidence of meeting the target. utils/sentiment_predictor.py stacks five frozen transformers with TF-IDF and sklearn heads, unpinned revisions and empty Neutral fallback require serving adapter.
 
.venv/Scripts/python -V gave 3.15.3. Get-Command found uv, no docker, psql, redis-server or node. No existing backend test suite to run.
 
## Implementation plan
Freeze Appendix B types and transport first. Add tenant-scoped SQL and sessions, then verified offline inference and lifecycle, durable ingestion, analytics and exports, operator controls and deployment. Exercise each layer with isolated tests and record live dependencies separately.
