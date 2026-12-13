from .core import app
from . import ops, reports, analytics, ingest, models_api, auth
app.include_router(ops.router)
app.include_router(reports.router)
app.include_router(analytics.router)
app.include_router(ingest.router)
app.include_router(models_api.router)

app.include_router(auth.router)
