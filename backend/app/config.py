import os
from pathlib import Path
from urllib.parse import urlparse

from dotenv import load_dotenv

load_dotenv()


def _list(name: str, default: str) -> list[str]:
    return [x.strip().lower() for x in os.getenv(name, default).split(",") if x.strip()]


class Settings:
    # If set, every API call (except file download by job id) needs the X-App-Password header.
    app_password: str = os.getenv("APP_PASSWORD", "")
    cors_origins: list[str] = _list("CORS_ORIGINS", "http://localhost:5173")
    download_dir: Path = Path(os.getenv("DOWNLOAD_DIR", "./downloads")).resolve()
    max_concurrent_jobs: int = int(os.getenv("MAX_CONCURRENT_JOBS", "2"))
    # Finished files are deleted from the server after this many minutes.
    file_ttl_seconds: int = int(os.getenv("FILE_TTL_MINUTES", "30")) * 60
    # 0 = no limit.
    max_duration_seconds: int = int(os.getenv("MAX_DURATION_MINUTES", "240")) * 60
    playlist_limit: int = int(os.getenv("PLAYLIST_LIMIT", "200"))
    # "*" allows any site yt-dlp supports (not recommended on a public server).
    allowed_domains: list[str] = _list(
        "ALLOWED_DOMAINS", "youtube.com,youtu.be,youtube-nocookie.com"
    )
    cookies_file: str | None = os.getenv("COOKIES_FILE") or None


settings = Settings()


def validate_url(url: str) -> str:
    url = url.strip()
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError("Enter a valid http(s) link.")
    host = parsed.hostname.lower()
    allowed = settings.allowed_domains
    if "*" not in allowed and not any(host == d or host.endswith("." + d) for d in allowed):
        raise ValueError(f"Links from {host} are not allowed on this server.")
    return url
