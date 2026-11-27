# Build context: repository root (needs ../lua)
FROM python:3.12-slim
WORKDIR /app/worker
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    LUA_DIR=/app/lua
COPY worker/pyproject.toml ./
COPY worker/taskflow_worker ./taskflow_worker
RUN pip install --no-cache-dir . && useradd --create-home taskflow
COPY worker/handlers ./handlers
COPY lua /app/lua
USER taskflow
CMD ["taskflow-worker", "--tasks", "handlers.examples"]
