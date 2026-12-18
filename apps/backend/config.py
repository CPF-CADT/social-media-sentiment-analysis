from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = ROOT / "models"
DATA_DIR = ROOT / "data"
CACHE_DIR = DATA_DIR / "youtube_comments_cache"
CACHE_DIR.mkdir(parents=True, exist_ok=True)
STATIC_DIR = ROOT / "apps" / "static"
