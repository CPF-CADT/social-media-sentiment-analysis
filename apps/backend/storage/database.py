import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path

from apps.backend.config import DATA_DIR

DB_PATH = DATA_DIR / "creator_insights.sqlite3"


@contextmanager
def connection():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    try:
        yield db
        db.commit()
    finally:
        db.close()


def initialize():
    with connection() as db:
        db.executescript("""
        PRAGMA foreign_keys = ON;
        CREATE TABLE IF NOT EXISTS videos (
            id TEXT PRIMARY KEY, url TEXT NOT NULL, title TEXT NOT NULL, thumbnail TEXT NOT NULL,
            comments INTEGER NOT NULL, positive REAL NOT NULL, neutral REAL NOT NULL, negative REAL NOT NULL,
            analyzed TEXT NOT NULL, selected_models TEXT NOT NULL, model_results TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS comments (
            video_id TEXT NOT NULL, comment_id INTEGER NOT NULL, body TEXT NOT NULL,
            author TEXT NOT NULL DEFAULT '', PRIMARY KEY(video_id, comment_id)
        );
        CREATE TABLE IF NOT EXISTS analyses (
            video_id TEXT NOT NULL, model_id TEXT NOT NULL, comment_id INTEGER NOT NULL,
            sentiment TEXT NOT NULL, PRIMARY KEY(video_id, model_id, comment_id)
        );
        CREATE TABLE IF NOT EXISTS model_tests (
            id INTEGER PRIMARY KEY, comment TEXT NOT NULL, model TEXT NOT NULL,
            sentiment TEXT NOT NULL, created_at TEXT NOT NULL, confidence REAL
        );
        """)
        db.execute("BEGIN IMMEDIATE")
        if not any(column["name"] == "confidence" for column in db.execute("PRAGMA table_info(model_tests)")):
            db.execute("ALTER TABLE model_tests ADD COLUMN confidence REAL")


def save_model_test(comment, model, sentiment, created_at, confidence):
    with connection() as db:
        row = db.execute(
            """INSERT INTO model_tests(comment, model, sentiment, created_at, confidence) VALUES (?, ?, ?, ?, ?)
            RETURNING id, comment, model, sentiment, created_at, confidence""",
            (comment, model, sentiment, created_at, confidence),
        ).fetchone()
    return dict(row)


def list_model_tests():
    with connection() as db:
        return [dict(row) for row in db.execute("SELECT * FROM model_tests ORDER BY id DESC")]


def save_comments(video_id, rows):
    with connection() as db:
        db.executemany("INSERT OR IGNORE INTO comments(video_id,comment_id,body,author) VALUES(?,?,?,?)",
                       [(video_id, i, row["text"], row.get("author", "")) for i, row in enumerate(rows)])


def get_comments(video_id):
    with connection() as db:
        rows = db.execute("SELECT body,author FROM comments WHERE video_id=? ORDER BY comment_id", (video_id,)).fetchall()
    return [{"text": row["body"], "author": row["author"]} for row in rows]


def get_predictions(video_id, model_id):
    with connection() as db:
        rows = db.execute("SELECT comment_id,sentiment FROM analyses WHERE video_id=? AND model_id=? ORDER BY comment_id",
                          (video_id, model_id)).fetchall()
    return [row["sentiment"] for row in rows] if rows else None


def save_predictions(video_id, predictions):
    with connection() as db:
        db.executemany("INSERT OR REPLACE INTO analyses(video_id,model_id,comment_id,sentiment) VALUES(?,?,?,?)",
                       [(video_id, model, i, label) for model, labels in predictions.items()
                        for i, label in enumerate(labels)])


def save_video(video):
    with connection() as db:
        db.execute("""INSERT OR REPLACE INTO videos VALUES(?,?,?,?,?,?,?,?,?,?,?)""", (
            video["id"], video["url"], video["title"], video["thumbnail"], video["comments"],
            video["positive"], video["neutral"], video["negative"], video["analyzed"],
            json.dumps(video["selected_models"]), json.dumps(video["model_results"])))
        db.executemany("INSERT OR REPLACE INTO analyses VALUES(?,?,?,?)", [
            (video["id"], model, i, label)
            for model, labels in video["_predictions"].items() for i, label in enumerate(labels)])


def list_videos():
    with connection() as db:
        rows = db.execute("SELECT * FROM videos ORDER BY analyzed DESC").fetchall()
    result = []
    for row in rows:
        item = dict(row)
        item["status"] = "Completed"
        item["topics"] = []
        item["selected_models"] = json.loads(item["selected_models"])
        item["model_results"] = json.loads(item["model_results"])
        result.append(item)
    return result


def delete_video(video_id):
    with connection() as db:
        cursor = db.execute("DELETE FROM videos WHERE id=?", (video_id,))
        db.execute("DELETE FROM analyses WHERE video_id=?", (video_id,))
        return cursor.rowcount > 0
