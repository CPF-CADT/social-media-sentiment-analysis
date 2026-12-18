import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = ROOT / "models"
DATA_DIR = ROOT / "data"
CACHE_DIR = DATA_DIR / "youtube_comments_cache"
CACHE_DIR.mkdir(parents=True, exist_ok=True)
STATIC_DIR = ROOT / "apps" / "static"

# Local development: read KEY=VALUE lines from .env (real environment variables win).
_env = ROOT / ".env"
if _env.is_file():
    for line in _env.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))
