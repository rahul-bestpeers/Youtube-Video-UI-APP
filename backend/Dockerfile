FROM python:3.12-slim

# ffmpeg merges video + audio and converts to MP3; Deno lets yt-dlp solve YouTube's JS challenges.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=denoland/deno:bin /deno /usr/local/bin/deno

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -U -r requirements.txt

COPY app ./app

ENV DOWNLOAD_DIR=/data/downloads \
    PYTHONUNBUFFERED=1
EXPOSE 8000

# Update yt-dlp on every start so YouTube changes don't break downloads.
CMD ["sh", "-c", "pip install -q -U 'yt-dlp[default]' || true; exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips='*'"]
