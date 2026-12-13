FROM python:3.12-slim AS base
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/*
WORKDIR /srv
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
RUN useradd -m insights
COPY backend/container.py /srv/start.py
FROM base AS inference
COPY inference_service/runtime.lock /tmp/deps
RUN pip install --no-cache-dir -r /tmp/deps
COPY inference_service inference_service
COPY ml ml
COPY utils utils
USER insights
CMD ["uvicorn","inference_service.main:app","--port","8001","--host","0.0.0.0","--no-access-log"]
FROM base AS api
COPY backend/runtime.lock /tmp/deps
RUN pip install --no-cache-dir -r /tmp/deps
COPY backend backend
COPY alembic.ini .
COPY ml ml
USER insights
CMD ["uvicorn","backend.main:app","--host","0.0.0.0","--port","8000","--no-access-log","--no-proxy-headers"]
