"""Download jobs: run yt-dlp in worker threads, track progress, clean up old files."""

import shutil
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path

import yt_dlp
from yt_dlp.utils import DownloadCancelled

from .config import settings
from .ytdlp_service import base_opts, clean_error

_PP_MESSAGES = {
    "Merger": "Merging video and audio",
    "FFmpegMerger": "Merging video and audio",
    "ExtractAudio": "Converting audio",
    "FFmpegExtractAudio": "Converting audio",
    "FFmpegMetadata": "Writing metadata",
}
_TEMP_SUFFIXES = (".part", ".ytdl", ".temp", ".tmp")


@dataclass
class Job:
    url: str
    format: str
    convert: str | None = None
    merge_ext: str | None = None
    label: str | None = None
    id: str = field(default_factory=lambda: uuid.uuid4().hex)
    status: str = "queued"  # queued | downloading | processing | finished | error | cancelled
    title: str | None = None
    progress: float = 0.0
    downloaded_bytes: int | None = None
    total_bytes: int | None = None
    speed: float | None = None
    eta: int | None = None
    message: str | None = "Waiting in queue"
    filename: str | None = None
    filesize: int | None = None
    created_at: float = field(default_factory=time.time)
    finished_at: float | None = None
    cancel_requested: bool = False
    _path: Path | None = None

    def public(self) -> dict:
        return {k: v for k, v in self.__dict__.items()
                if not k.startswith("_") and k != "cancel_requested"}

    @property
    def path(self) -> Path | None:
        return self._path

    @property
    def done(self) -> bool:
        return self.status in ("finished", "error", "cancelled")


class JobManager:
    def __init__(self) -> None:
        self._jobs: dict[str, Job] = {}
        self._lock = threading.Lock()
        self._pool = ThreadPoolExecutor(max_workers=max(1, settings.max_concurrent_jobs))

    def start(self) -> None:
        # Leftovers from a previous run are never served again.
        shutil.rmtree(settings.download_dir, ignore_errors=True)
        settings.download_dir.mkdir(parents=True, exist_ok=True)

    def shutdown(self) -> None:
        with self._lock:
            for job in self._jobs.values():
                job.cancel_requested = True
        self._pool.shutdown(wait=False, cancel_futures=True)

    def submit(self, job: Job) -> Job:
        with self._lock:
            self._jobs[job.id] = job
        self._pool.submit(self._run, job)
        return job

    def get(self, job_id: str) -> Job | None:
        return self._jobs.get(job_id)

    def cancel(self, job_id: str) -> Job | None:
        job = self._jobs.get(job_id)
        if job and not job.done:
            job.cancel_requested = True
            if job.status == "queued":
                self._finish(job, "cancelled", "Cancelled")
        return job

    def remove(self, job_id: str) -> None:
        with self._lock:
            job = self._jobs.pop(job_id, None)
        if job:
            job.cancel_requested = True
            shutil.rmtree(settings.download_dir / job.id, ignore_errors=True)

    def cleanup_expired(self) -> None:
        now = time.time()
        with self._lock:
            expired = [j.id for j in self._jobs.values()
                       if j.finished_at and now - j.finished_at > settings.file_ttl_seconds]
        for job_id in expired:
            self.remove(job_id)

    # ---- worker ----

    def _finish(self, job: Job, status: str, message: str | None) -> None:
        job.status = status
        job.message = message
        job.finished_at = time.time()
        job.speed = job.eta = None
        if status != "finished":
            shutil.rmtree(settings.download_dir / job.id, ignore_errors=True)

    def _run(self, job: Job) -> None:
        if job.cancel_requested:
            if not job.done:
                self._finish(job, "cancelled", "Cancelled")
            return

        job_dir = settings.download_dir / job.id
        job_dir.mkdir(parents=True, exist_ok=True)
        parts_seen: set[str] = set()
        parts_total = job.format.count("+") + 1

        def on_progress(d: dict) -> None:
            if job.cancel_requested:
                raise DownloadCancelled("Cancelled")
            if d.get("status") == "downloading":
                parts_seen.add(d.get("filename") or "")
                total = d.get("total_bytes") or d.get("total_bytes_estimate")
                done = d.get("downloaded_bytes") or 0
                job.status = "downloading"
                job.downloaded_bytes, job.total_bytes = done, total
                job.progress = round(done / total * 100, 1) if total else 0.0
                job.speed, job.eta = d.get("speed"), d.get("eta")
                what = "video" if len(parts_seen) == 1 else "audio"
                job.message = (f"Downloading {what} ({len(parts_seen)}/{parts_total})"
                               if parts_total > 1 else "Downloading")

        def on_postprocess(d: dict) -> None:
            if job.cancel_requested:
                raise DownloadCancelled("Cancelled")
            if d.get("status") == "started":
                job.status = "processing"
                job.speed = job.eta = None
                job.message = _PP_MESSAGES.get(d.get("postprocessor", ""), "Processing")

        opts = base_opts() | {
            "format": job.format,
            "outtmpl": str(job_dir / "%(title).150B [%(id)s].%(ext)s"),
            "noplaylist": True,
            "progress_hooks": [on_progress],
            "postprocessor_hooks": [on_postprocess],
            "windowsfilenames": True,
        }
        if job.merge_ext:
            opts["merge_output_format"] = job.merge_ext
        if job.convert:
            opts["postprocessors"] = [
                {"key": "FFmpegExtractAudio", "preferredcodec": job.convert, "preferredquality": "0"},
                {"key": "FFmpegMetadata"},
            ]

        try:
            job.status, job.message = "downloading", "Reading video info"
            with yt_dlp.YoutubeDL(opts) as ydl:
                info = ydl.extract_info(job.url, download=False)
                job.title = info.get("title")
                duration = info.get("duration") or 0
                if settings.max_duration_seconds and duration > settings.max_duration_seconds:
                    raise ValueError(
                        f"Video is longer than the {settings.max_duration_seconds // 60} minute limit.")
                ydl.process_ie_result(info, download=True)

            files = [p for p in job_dir.iterdir()
                     if p.is_file() and not p.name.endswith(_TEMP_SUFFIXES)]
            if not files:
                raise RuntimeError("Download finished but no file was produced.")
            final = max(files, key=lambda p: p.stat().st_size)
            job._path = final
            job.filename = final.name
            job.filesize = final.stat().st_size
            job.progress = 100.0
            self._finish(job, "finished", "Ready to save")
        except DownloadCancelled:
            self._finish(job, "cancelled", "Cancelled")
        except Exception as err:  # noqa: BLE001 - report every failure to the user
            if job.cancel_requested:
                self._finish(job, "cancelled", "Cancelled")
            else:
                self._finish(job, "error", clean_error(err))


manager = JobManager()
