from fastapi import FastAPI
from fastapi.responses import FileResponse

from apps.backend.config import STATIC_DIR
from apps.backend.routes.api import router
from apps.backend.storage.database import initialize

app = FastAPI(title="Creator Insights API", version="1.0.0")
app.include_router(router)


@app.on_event("startup")
def startup():
    initialize()


@app.get("/", include_in_schema=False)
@app.get("/overview", include_in_schema=False)
@app.get("/myvideo", include_in_schema=False)
@app.get("/sentiment-analysis", include_in_schema=False)
@app.get("/model-test", include_in_schema=False)
def index():
    return FileResponse(STATIC_DIR / "index.html")
