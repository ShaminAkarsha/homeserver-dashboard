# ---- 1. Build the web UI ------------------------------------------------------
FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---- 2. Runtime: Python API that also serves the built UI ---------------------
FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOSTFS=/hostfs \
    DATA_DIR=/data \
    CONFIG_FILE=/config/config.json \
    STATIC_DIR=/app/static \
    PORT=80
RUN apt-get update \
 && apt-get install -y --no-install-recommends libcap2-bin \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
 # let the non-root user bind port 80 without running as root
 && setcap 'cap_net_bind_service=+ep' "$(readlink -f /usr/local/bin/python3)"
COPY backend/app ./app
COPY --from=web /web/dist ./static
RUN useradd --uid 1000 --create-home dash && mkdir -p /data && chown dash:dash /data
USER 1000:1000
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s \
  CMD python3 -c "import os,urllib.request;urllib.request.urlopen(f'http://127.0.0.1:{os.environ[\"PORT\"]}/api/health',timeout=4)"
CMD ["sh", "-c", "exec python3 -m uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --no-access-log"]
