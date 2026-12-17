FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 APP_ENV=production DATA_DIR=/data \
    DATABASE_URL=sqlite:////data/puja.db
WORKDIR /app
COPY pyproject.toml ./
COPY app ./app
RUN pip install --no-cache-dir . && useradd -r -u 10001 app && mkdir /data && chown app /data
COPY alembic.ini ./
COPY migrations ./migrations
USER app
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import os,urllib.request;urllib.request.urlopen('http://127.0.0.1:%s/api/health' % os.environ.get('PORT', '8000'))"
# Single process on purpose: generation jobs run in-process (see ARCHITECTURE.md §7).
# Hosts such as Render pick the port through $PORT.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers"]
# Trust X-Forwarded-For only from the proxy network (uvicorn reads FORWARDED_ALLOW_IPS).
ENV FORWARDED_ALLOW_IPS=127.0.0.1
