import json
import os
import re
from pathlib import Path

import httpx
from fastapi import HTTPException

COMMENT_THREADS_URL = "https://www.googleapis.com/youtube/v3/commentThreads"


class YouTubeService:
    def __init__(self, cache_dir: Path):
        self.cache_dir = cache_dir

    @staticmethod
    def parse_video_id(url: str) -> str:
        patterns = (
            r"(?:youtube\.com/watch\?.*?v=)([\w-]{11})",
            r"(?:youtu\.be/)([\w-]{11})",
            r"youtube\.com/(?:shorts|embed|live)/([\w-]{11})",
        )
        for pattern in patterns:
            match = re.search(pattern, url)
            if match:
                return match.group(1)
        raise HTTPException(422, "Enter a valid YouTube video URL")

    def cached_comments(self, video_id: str):
        path = self.cache_dir / f"{video_id}.json"
        if path.exists():
            return json.loads(path.read_text(encoding="utf-8")), True
        api_key = os.environ.get("YOUTUBE_API_KEY", "").strip()
        comments = self._api_comments(video_id, api_key) if api_key else self._scrape_comments(video_id)
        if comments:  # never cache an empty result, so a temporary failure cannot stick
            path.write_text(json.dumps(comments, ensure_ascii=False), encoding="utf-8")
        return comments, False

    def _api_comments(self, video_id: str, api_key: str):
        """Official YouTube Data API v3 (works from cloud hosts, unlike page scraping)."""
        limit = int(os.environ.get("YOUTUBE_MAX_COMMENTS", "2000"))
        comments, token = [], None
        try:
            with httpx.Client(timeout=30) as client:
                while len(comments) < limit:
                    params = {"part": "snippet", "videoId": video_id, "maxResults": 100, "order": "time",
                             "textFormat": "plainText", "key": api_key}
                    if token:
                        params["pageToken"] = token
                    response = client.get(COMMENT_THREADS_URL, params=params)
                    if response.status_code != 200:
                        self._raise_api_error(response)
                    data = response.json()
                    for item in data.get("items", []):
                        snippet = item["snippet"]["topLevelComment"]["snippet"]
                        comments.append({"text": snippet.get("textDisplay", ""),
                                         "author": snippet.get("authorDisplayName", "")})
                    token = data.get("nextPageToken")
                    if not token:
                        break
        except httpx.HTTPError as exc:
            raise HTTPException(502, f"Could not reach the YouTube API: {exc}") from exc
        return comments[:limit]

    @staticmethod
    def _raise_api_error(response):
        try:
            error = response.json().get("error", {})
            reason = (error.get("errors") or [{}])[0].get("reason", "")
            message = error.get("message", "")
        except ValueError:
            reason, message = "", response.text[:200]
        if reason == "commentsDisabled":
            raise HTTPException(422, "Comments are turned off for this video.")
        if reason in ("videoNotFound", "notFound"):
            raise HTTPException(404, "YouTube video not found (is it private or deleted?).")
        if reason in ("quotaExceeded", "dailyLimitExceeded", "rateLimitExceeded"):
            raise HTTPException(503, "YouTube API daily quota is used up. Try again tomorrow.")
        if reason in ("keyInvalid", "API_KEY_INVALID", "forbidden", "accessNotConfigured"):
            raise HTTPException(502, "YouTube API key was rejected. Check YOUTUBE_API_KEY and that "
                                     "'YouTube Data API v3' is enabled for it.")
        raise HTTPException(502, f"YouTube API error ({response.status_code}): {message or reason}")

    def _scrape_comments(self, video_id: str):
        try:
            from youtube_comment_downloader import YoutubeCommentDownloader, SORT_BY_RECENT
        except ImportError as exc:
            raise HTTPException(503, "Install requirements.txt to enable YouTube comment fetching") from exc
        try:
            rows = YoutubeCommentDownloader().get_comments_from_url(
                f"https://www.youtube.com/watch?v={video_id}", sort_by=SORT_BY_RECENT
            )
            return [{"text": row["text"], "author": row.get("author", "")} for row in rows]
        except json.JSONDecodeError as exc:
            raise HTTPException(502, "YouTube blocked this server's request (common on cloud hosts). "
                                     "Set the YOUTUBE_API_KEY environment variable to use the official "
                                     "YouTube API instead.") from exc
        except Exception as exc:
            raise HTTPException(502, f"Could not fetch YouTube comments: {exc}") from exc
