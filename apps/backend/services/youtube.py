import json
import re
from pathlib import Path

from fastapi import HTTPException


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
        try:
            from youtube_comment_downloader import YoutubeCommentDownloader, SORT_BY_RECENT
        except ImportError as exc:
            raise HTTPException(503, "Install requirements.txt to enable YouTube comment fetching") from exc
        try:
            rows = YoutubeCommentDownloader().get_comments_from_url(
                f"https://www.youtube.com/watch?v={video_id}", sort_by=SORT_BY_RECENT
            )
            comments = [{"text": row["text"], "author": row.get("author", "")} for row in rows]
        except Exception as exc:
            raise HTTPException(502, f"Could not fetch YouTube comments: {exc}") from exc
        path = self.cache_dir / f"{video_id}.json"
        path.write_text(json.dumps(comments, ensure_ascii=False), encoding="utf-8")
        return comments, False
