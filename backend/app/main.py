import asyncio
import re
import secrets
import shutil
from contextlib import asynccontextmanager, suppress

import yt_dlp
from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, field_validator

from .config import settings, validate_url
from .jobs import Job, manager
from .ytdlp_service import clean_error, extract_info

_AUDIO_CONVERT = {"mp3", "m4a", "opus", "aac", "flac", "wav"}
_MERGE_EXT = re.compile(r"^[a-z0-9]+(/[a-z0-9]+)*$")


async def _cleanup_loop() -> None:
    while True:
        await asyncio.sleep(60)
        manager.cleanup_expired()


@asynccontextmanager
async def lifespan(_: FastAPI):
    manager.start()
    task = asyncio.create_task(_cleanup_loop())
    yield
    task.cancel()
    with suppress(asyncio.CancelledError):
        await task
    manager.shutdown()


app = FastAPI(title="yt-dlp web downloader", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


def require_password(x_app_password: str | None = Header(default=None)) -> None:
    if settings.app_password and not secrets.compare_digest(
        (x_app_password or "").encode(), settings.app_password.encode()
    ):
        raise HTTPException(401, "Wrong or missing password.")


def _check_url(url: str) -> str:
    try:
        return validate_url(url)
    except ValueError as err:
        raise HTTPException(400, str(err)) from err


class InfoRequest(BaseModel):
    url: str = Field(max_length=2000)
    prefer_playlist: bool = False


class JobRequest(BaseModel):
    url: str = Field(max_length=2000)
    format: str = Field(min_length=1, max_length=300)
    convert: str | None = None
    merge_ext: str | None = Field(default=None, max_length=40)
    label: str | None = Field(default=None, max_length=200)

    @field_validator("convert")
    @classmethod
    def _convert(cls, v: str | None) -> str | None:
        if v is not None and v not in _AUDIO_CONVERT:
            raise ValueError(f"convert must be one of {sorted(_AUDIO_CONVERT)}")
        return v

    @field_validator("merge_ext")
    @classmethod
    def _merge(cls, v: str | None) -> str | None:
        if v is not None and not _MERGE_EXT.match(v):
            raise ValueError("invalid merge_ext")
        return v


@app.get("/api/health")
def health() -> dict:
    return {
        "ok": True,
        "auth_required": bool(settings.app_password),
        "yt_dlp_version": yt_dlp.version.__version__,
        "ffmpeg": shutil.which("ffmpeg") is not None,
        "js_runtime": any(shutil.which(r) for r in ("deno", "node", "bun")),
    }


@app.get("/api/auth-check", dependencies=[Depends(require_password)])
def auth_check() -> dict:
    return {"ok": True}


@app.post("/api/info", dependencies=[Depends(require_password)])
async def info(req: InfoRequest) -> dict:
    url = _check_url(req.url)
    try:
        return await run_in_threadpool(extract_info, url, req.prefer_playlist)
    except Exception as err:  # noqa: BLE001
        raise HTTPException(400, clean_error(err)) from err


@app.post("/api/jobs", dependencies=[Depends(require_password)])
def create_job(req: JobRequest) -> dict:
    url = _check_url(req.url)
    job = manager.submit(Job(url=url, format=req.format, convert=req.convert,
                             merge_ext=req.merge_ext, label=req.label))
    return job.public()


@app.get("/api/jobs", dependencies=[Depends(require_password)])
def list_jobs(ids: str = Query(default="", max_length=5000)) -> list[dict]:
    out = []
    for job_id in filter(None, ids.split(",")):
        job = manager.get(job_id.strip())
        out.append(job.public() if job else {"id": job_id, "status": "missing",
                                              "message": "Expired or not found"})
    return out


@app.delete("/api/jobs/{job_id}", dependencies=[Depends(require_password)])
def delete_job(job_id: str, remove: bool = False) -> dict:
    if remove:
        manager.remove(job_id)
        return {"ok": True}
    job = manager.cancel(job_id)
    if not job:
        raise HTTPException(404, "Job not found.")
    return job.public()


# No password here: the random job id works as a one-off download link, so a
# plain <a href> in the browser can save the file.
@app.get("/api/jobs/{job_id}/file")
def job_file(job_id: str) -> FileResponse:
    job = manager.get(job_id)
    if not job or job.status != "finished" or not job.path or not job.path.exists():
        raise HTTPException(404, "File not ready or already deleted.")
    return FileResponse(job.path, filename=job.filename, media_type="application/octet-stream")
