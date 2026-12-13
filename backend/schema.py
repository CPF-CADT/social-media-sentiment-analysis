from typing import Annotated, Literal, Generic, TypeVar
from datetime import datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from pydantic import BaseModel, ConfigDict, Field, field_validator
from os import getenv

class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

class Error(BaseModel):
    code: str
    message: str
    request_id: str
    details: dict

class ApiError(BaseModel):
    error: Error

T = TypeVar("T")
class Page(BaseModel, Generic[T]):
    items: list[T]
    next_cursor: str | None
    total: int | None = None

Sentiment = Literal["negative","neutral","positive"]
Status = Literal["queued","collecting","analyzing","aggregating","completed","completed_with_warnings","failed","paused_quota","cancelled"]
Outcome = Literal["scored","unsupported_language","error","unscorable_empty"]
Period = Literal["7d","30d","90d","all"]
Grain = Literal["day","week","month"]
Role = Literal["user","admin"]
Account = Literal["active","disabled"]
Name = Annotated[str, Field(min_length=1,max_length=150,pattern=r"\S")]
Text = Annotated[str, Field(max_length=int(getenv("TEXT_LIMIT","5000")))]
Email = Annotated[str, Field(max_length=254,pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")]

class Health(BaseModel):
    checks: dict[str,str]
    workers: dict[str,str]
    model_state: str
    analysis_ready: bool
    status: Literal["ok","degraded","unavailable"]
    mode: Literal["production","demo"]
    model_loaded: bool
    model_version: str | None

class Login(Input):
    email: Email
    password: str = Field(min_length=10,max_length=256)

class Register(Login):
    display_name: Name

class Profile(Input):
    display_name: Name | None = None
    onboarding_completed: bool | None = None

class Confirm(Input):
    email: Email

class AuthUser(BaseModel):
    id: str
    email: str
    display_name: str
    role: Role
    onboarding_completed: bool

class User(AuthUser):
    status: Account
    created_at: datetime
    last_active_at: datetime | None = None

class Session(BaseModel):
    user: AuthUser
    access_token: str

class Settings(Input):
    include_neutral: bool = True
    default_date_range: Period = "30d"
    confidence_threshold: float = Field(.6,ge=.5,le=.95)
    exclude_repeated_text: bool = False
    timezone: str = "UTC"

    @field_validator("timezone")
    @classmethod
    def known(cls,value):
        try:
            ZoneInfo(value)
        except ZoneInfoNotFoundError:
            raise ValueError("Invalid timezone") from None
        return value

class Mix(BaseModel):
    negative: int
    neutral: int
    positive: int

class Counts(Mix):
    unsupported_language: int
    unscorable: int
    errors: int

class Shares(BaseModel):
    negative: float | None
    neutral: float | None
    positive: float | None

class Probabilities(BaseModel):
    negative: float
    neutral: float
    positive: float

class SentimentSummary(BaseModel):
    scored: int
    total: int
    counts: Counts
    shares: Shares
    mean_confidence: float | None
    low_confidence_count: int
    confidence_threshold: float
    warnings: list[str]

class Progress(BaseModel):
    collected: int
    reported_total: int | None
    scored: int
    percent: float | None

class RunBrief(BaseModel):
    id: str
    video_id: str
    status: Status
    kind: str
    model_version: str | None
    requested_at: datetime
    started_at: datetime | None
    finished_at: datetime | None
    resume_after: datetime | None
    error_code: str | None
    stage: str | None
    progress: Progress
    warnings: list[str]

class AdminRun(RunBrief):
    video_title: str | None
    user_email: str

class Event(BaseModel):
    ts: datetime
    level: str
    stage: str
    code: str
    message: str
    request_id: str | None

class Events(BaseModel):
    items: list[Event]

class VideoSummary(BaseModel):
    id: str
    source: Literal["youtube","csv_dataset"]
    youtube_video_id: str | None
    url: str | None
    title: str | None
    channel_title: str | None
    thumbnail_url: str | None
    published_at: datetime | None
    comments_collected: int
    archived: bool
    added_at: datetime
    latest_run: RunBrief | None
    latest_completed_run_id: str | None
    summary: SentimentSummary | None

class VideoDetail(VideoSummary):
    runs: list[RunBrief]

class URLs(Input):
    urls: list[Annotated[str,Field(max_length=2048)]] = Field(min_length=1,max_length=int(getenv("URL_LIMIT","25")))

class Submit(URLs):
    analyze: bool

class Validation(BaseModel):
    existing_video_id: str | None = None
    input: str
    canonical_video_id: str | None
    video_id: str | None
    status: Literal["valid","invalid_format","duplicate_in_request","already_added","unavailable","comments_disabled"]
    title: str | None
    thumbnail_url: str | None
    reason_code: str | None

class Validations(BaseModel):
    results: list[Validation]

class Submitted(BaseModel):
    input: str
    outcome: Literal["queued","already_added","rejected","added"]
    video_id: str | None
    run_id: str | None
    reason_code: str | None

class Submission(BaseModel):
    results: list[Submitted]

class Reanalysis(Input):
    mode: Literal["incremental","full","rescore_with_active_model"]

class PredictionResult(BaseModel):
    status: Outcome
    label: Sentiment | None
    confidence: float | None
    probabilities: Probabilities | None
    low_confidence: bool

class Prediction(PredictionResult):
    id: int
    model_version: str

class Single(Input):
    text: Text

class Batch(Input):
    texts: list[Text] = Field(min_length=1,max_length=int(getenv("SYNC_LIMIT","100")))

class Bulk(Input):
    texts: list[Text] = Field(min_length=1,max_length=int(getenv("ASYNC_LIMIT","5000")))

class Result(BaseModel):
    prediction: PredictionResult
    model_version: str

class Results(BaseModel):
    items: list[PredictionResult]
    model_version: str

class Indexed(PredictionResult):
    text: str
    index: int

class Job(BaseModel):
    id: str
    status: Status
    total: int
    scored: int
    items: Page[Indexed]
    model_version: str
    expires_at: datetime
    error_code: str | None

class Suggest(Input):
    suggested_label: Sentiment
    note: str | None = Field(None,max_length=500)

class Feedback(BaseModel):
    suggested_label: Sentiment
    status: Literal["pending","accepted","rejected"]

class CommentItem(BaseModel):
    id: int
    youtube_comment_id: str | None
    text: str
    author_display_name: None = None
    published_at: datetime | None
    like_count: int | None
    reply_count: int | None
    is_reply: bool
    language: str | None
    text_repeat_count: int
    prediction: Prediction | None
    feedback: Feedback | None

class Mapping(Input):
    text: str
    comment_id: str | None = None
    published_at: str | None = None
    like_count: str | None = None

class RowError(BaseModel):
    row_number: int
    code: str
    message: str

class Preview(BaseModel):
    id: str
    detected_columns: list[str]
    suggested_mapping: dict[str,str]
    preview_rows: list[dict[str,str | None]]
    row_count: int
    errors_preview: list[RowError]

class ValidationCounts(BaseModel):
    valid_rows: int
    invalid_rows: int
    duplicate_rows: int
    errors: list[RowError]
    warnings: list[str]

class TrendPoint(BaseModel):
    bucket_start: datetime
    scored: int
    counts: Mix
    shares: Shares

class Coverage(BaseModel):
    with_timestamp: int
    total: int

class TrendResponse(BaseModel):
    run_id: str | None
    granularity: Grain
    basis: Literal["comment_published_at"]
    points: list[TrendPoint]
    coverage: Coverage

class Series(BaseModel):
    video_id: str
    title: str | None
    points: list[TrendPoint]

class Analytics(TrendResponse):
    per_video: list[Series]
    series: dict[str,TrendResponse]

class Change(BaseModel):
    metric: str
    delta_points: float | None
    window: Period

class Dashboard(BaseModel):
    videos_analyzed: int
    comments_analyzed: int
    summary: SentimentSummary | None
    change: Change
    trend: TrendResponse
    top_videos: list[VideoSummary]
    recent_runs: list[RunBrief]

class Topic(BaseModel):
    id: str
    label: str
    keywords: list[str]
    size: int
    share_of_scored: float
    sentiment_counts: Mix
    evidence_comment_ids: list[int]

class Topics(BaseModel):
    status: Literal["not_generated","generating","ready","insufficient_data","failed"]
    topics: list[Topic]

class Evidence(BaseModel):
    metrics: dict[str,float]
    topic_ids: list[str]
    comment_ids: list[int]

class Recommendation(BaseModel):
    id: str
    rule_id: str
    severity: Literal["info","attention","action"]
    text: str
    evidence: Evidence

class Recommendations(BaseModel):
    items: list[Recommendation]

class Caveat(BaseModel):
    code: Literal["DIFFERENT_MODEL_VERSION","SMALL_SAMPLE","DIFFERENT_DATE_RANGE","LOW_COVERAGE"]
    message: str

class ComparisonItem(BaseModel):
    run: RunBrief
    video: VideoSummary
    run_id: str
    summary: SentimentSummary
    trend: TrendResponse
    topics: Topics

class Comparison(BaseModel):
    items: list[ComparisonItem]
    caveats: list[Caveat]
    recommendations: list[Recommendation]

ReportKind = Literal["csv_comments","csv_summary","pdf_summary","pdf_comparison"]
class Filters(Input):
    run_id: str | None = None
    limit: int = Field(50,ge=1,le=100)
    cursor: str = "0"
    include_total: bool = False
    q: str | None = None
    sentiment: list[Sentiment] | None = None
    min_confidence: float | None = Field(None,ge=0,le=1)
    max_confidence: float | None = Field(None,ge=0,le=1)
    published_from: datetime | None = None
    published_to: datetime | None = None
    min_likes: int | None = None
    is_reply: bool | None = None
    language: str | None = None
    status: Outcome | None = None
    has_feedback: bool | None = None
    ids: str | None = None
    sort: Literal["newest","oldest","likes","confidence_desc","confidence_asc","published_at","like_count","confidence"] = "newest"

class Export(Input):
    kind: ReportKind
    run_ids: list[str] = Field(min_length=1,max_length=4)
    filters: Filters = Field(default_factory=Filters)

class Report(BaseModel):
    filters: Filters
    id: str
    kind: ReportKind
    run_ids: list[str]
    status: Literal["queued","generating","ready","failed","expired"]
    created_at: datetime
    expires_at: datetime | None
    size_bytes: int | None
    row_limit: int | None
    truncated: bool
    error_code: str | None

class Download(BaseModel):
    url: str
    expires_at: datetime

class Scores(BaseModel):
    precision: float
    recall: float
    f1: float

class Evaluation(BaseModel):
    label_source: str
    n: int
    accuracy: float
    accuracy_ci_low: float
    accuracy_ci_high: float
    macro_f1: float
    per_class: dict[Sentiment,Scores]
    confusion: list[list[int]]
    ece: float | None
    evaluated_at: datetime

class Model(BaseModel):
    name: str | None
    version: str | None
    activated_at: datetime | None
    training_date: datetime | None
    languages: list[str]
    target_verified: bool
    target_note: str | None
    evaluation: Evaluation | None

class Registered(Model):
    label_source: str | None
    accuracy: float | None
    macro_f1: float | None
    evaluated_at: datetime | None
    override_allowed: bool
    gate_message: str | None
    id: str
    status: Literal["candidate","active","retired"]

class Activation(BaseModel):
    activated: bool
    model: Registered

class Activate(Input):
    override_reason: str | None = Field(None,min_length=20,max_length=500)

class Manage(Input):
    status: Account | None = None
    role: Role | None = None

class Review(Input):
    status: Literal["accepted","rejected"]

class ReviewItem(Feedback):
    id: int
    prediction_id: int
    comment_text: str
    model_label: Sentiment
    video_id: str
    video_title: str | None
    user_email: str
    created_at: datetime
    note: str | None

class QueueInfo(BaseModel):
    name: str
    depth: int
    oldest_age_seconds: float | None

class Failure(BaseModel):
    code: str
    count: int

class Failures(BaseModel):
    total: int
    top_error_codes: list[Failure]

class Quota(BaseModel):
    used_today: int
    daily_limit: int
    resets_at: datetime

class Latency(BaseModel):
    p50: float | None
    p95: float | None

class Overview(BaseModel):
    queues: list[QueueInfo]
    runs_by_status: dict[str,int]
    failures_24h: Failures
    youtube_quota: Quota
    inference_latency_ms: Latency
    inference_ready: bool

class Readiness(BaseModel):
    status: Literal["ready","degraded","unavailable"]
    checks: dict[str,Literal["ok","error"]]
