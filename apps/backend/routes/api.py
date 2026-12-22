from collections import Counter
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, StringConstraints

from apps.backend.config import CACHE_DIR
from apps.backend.services.models import ModelRegistry
from apps.backend.services.youtube import YouTubeService
from apps.backend.storage import database

router = APIRouter(prefix="/api")
youtube = YouTubeService(CACHE_DIR)
ml = ModelRegistry()
test_models = ModelRegistry(include_embeddings=True)


class AnalyzeRequest(BaseModel):
    url: str = Field(min_length=8)
    models: list[str] = Field(min_length=1)


class ModelTestRequest(BaseModel):
    comment: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=10000)]
    model: str = Field(min_length=1)


@router.get("/model-test/models")
def get_test_models():
    return test_models.available()


@router.get("/model-test/history")
def get_test_history():
    return database.list_model_tests()


@router.post("/model-test/predict", status_code=201)
def predict_test_comment(request: ModelTestRequest):
    sentiment, confidence = test_models.predict(
        [request.model], [request.comment], with_scores=True
    )[request.model][0]
    return database.save_model_test(
        request.comment, request.model, sentiment, datetime.now(timezone.utc).isoformat(), confidence
    )


@router.get("/health")
def health():
    return {"status": "ok", "mode": "youtube"}


@router.get("/models")
def get_models():
    return ml.available()


@router.get("/videos")
def get_videos():
    return database.list_videos()


@router.get("/dashboard")
def dashboard():
    videos = database.list_videos()
    count = sum(v["comments"] for v in videos)
    positive = round(sum(v["positive"] * v["comments"] for v in videos) / count, 1) if count else 0
    neutral = round(sum(v["neutral"] * v["comments"] for v in videos) / count, 1) if count else 0
    negative = round(sum(v["negative"] * v["comments"] for v in videos) / count, 1) if count else 0
    return {"videos": videos, "video_count": len(videos), "comments": count, "positive": positive,
            "distribution": {"Positive": positive, "Neutral": neutral, "Negative": negative},
            "trend": {"labels": [], "positive": [], "neutral": [], "negative": []}}


def comment_sample(comments, predictions, primary_model):
    sample = comments[:100]
    primary = predictions.get(primary_model, [])
    scores = []
    if sample and primary:
        try:
            scores = ml.predict([primary_model], [row["text"] for row in sample], with_scores=True)[primary_model]
        except HTTPException as error:
            if error.status_code not in (422, 503):
                raise
    return [
        {
            **row,
            "model_predictions": {model: labels[i] for model, labels in predictions.items() if i < len(labels)},
            "confidence": scores[i][1] if i < min(len(primary), len(scores)) and scores[i][0] == primary[i] else None,
        }
        for i, row in enumerate(sample)
    ]


@router.post("/videos", status_code=201)
def analyze_video(request: AnalyzeRequest):
    vid = youtube.parse_video_id(request.url)
    comments = database.get_comments(vid)
    cache_hit = bool(comments)
    if not cache_hit:
        comments, cache_hit = youtube.cached_comments(vid)
        database.save_comments(vid, comments)
    model_ids = list(dict.fromkeys(request.models))
    predictions = {}
    missing = []
    for model_id in model_ids:
        cached = database.get_predictions(vid, model_id)
        if cached is not None and len(cached) == len(comments):
            predictions[model_id] = cached
        else:
            missing.append(model_id)
    if missing:
        predictions.update(ml.predict(missing, [row["text"] for row in comments]))
        database.save_predictions(vid, {model: predictions[model] for model in missing})
    summaries = {model: dict(Counter(labels)) for model, labels in predictions.items()}
    primary = predictions[model_ids[0]]
    counts, total = Counter(primary), len(primary)
    video = {"id": vid, "url": request.url, "title": f"YouTube video {vid}",
             "thumbnail": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg", "comments": total,
             "positive": round(counts["Positive"] * 100 / total, 1) if total else 0,
             "neutral": round(counts["Neutral"] * 100 / total, 1) if total else 0,
             "negative": round(counts["Negative"] * 100 / total, 1) if total else 0,
             "analyzed": datetime.now().strftime("%Y-%m-%d %H:%M"), "selected_models": model_ids,
             "model_results": summaries, "_predictions": predictions}
    database.save_video(video)
    video.update(status="Completed", topics=[], cache_hit=cache_hit,
                 comments_sample=comment_sample(comments, predictions, model_ids[0]))
    video.pop("_predictions", None)
    return {"added": 1, "videos": [video], "cache_hit": cache_hit}


@router.get("/videos/{video_id}")
def get_video(video_id: str):
    video = next((v for v in database.list_videos() if v["id"] == video_id), None)
    if video is None:
        raise HTTPException(404, "Video not found")
    models = video["selected_models"]
    comments = database.get_comments(video_id)
    predictions = {model: database.get_predictions(video_id, model) or [] for model in models}
    video["comments_sample"] = comment_sample(comments, predictions, next(iter(models), None))
    return video


@router.delete("/videos/{video_id}")
def remove_video(video_id: str):
    if not database.delete_video(video_id):
        raise HTTPException(404, "Video not found")
    return {"deleted": video_id, "comments_preserved": bool(database.get_comments(video_id))}
