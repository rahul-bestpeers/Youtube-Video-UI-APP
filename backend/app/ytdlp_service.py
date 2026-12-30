"""Thin wrapper around yt-dlp: read link info and turn formats into simple download options."""

import re
from typing import Any

import yt_dlp

from .config import settings

_ANSI = re.compile(r"\x1b\[[0-9;]*m")

_CODEC_NAMES = {"avc1": "H.264", "avc": "H.264", "vp9": "VP9", "vp09": "VP9", "av01": "AV1",
                "mp4a": "AAC", "opus": "Opus", "vorbis": "Vorbis", "hev1": "H.265", "hvc1": "H.265"}


def base_opts() -> dict[str, Any]:
    opts: dict[str, Any] = {"quiet": True, "no_warnings": True, "noprogress": True}
    if settings.cookies_file:
        opts["cookiefile"] = settings.cookies_file
    return opts


def clean_error(err: Exception) -> str:
    msg = _ANSI.sub("", str(err)).strip()
    return msg.removeprefix("ERROR: ").strip() or "Something went wrong."


def _codec(name: str | None) -> str | None:
    if not name or name == "none":
        return None
    return _CODEC_NAMES.get(name.split(".")[0].lower(), name.split(".")[0])


def _size(f: dict) -> int | None:
    return f.get("filesize") or f.get("filesize_approx")


def _has_video(f: dict) -> bool:
    return f.get("vcodec") not in ("none", None) or (f.get("vcodec") is None and bool(f.get("height")))


def _has_audio(f: dict) -> bool:
    return f.get("acodec") not in ("none", None)


def _thumbnail(info: dict) -> str | None:
    if info.get("thumbnail"):
        return info["thumbnail"]
    thumbs = info.get("thumbnails") or []
    return thumbs[-1].get("url") if thumbs else None


def extract_info(url: str, prefer_playlist: bool) -> dict:
    opts = base_opts() | {
        "skip_download": True,
        "noplaylist": not prefer_playlist,
        "extract_flat": "in_playlist",
        "playlistend": settings.playlist_limit,
    }
    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(url, download=False)
    info = yt_dlp.YoutubeDL.sanitize_info(info)
    if info.get("_type") == "playlist" or "entries" in info:
        return _summarize_playlist(info)
    return _summarize_video(info)


def _summarize_playlist(info: dict) -> dict:
    entries = []
    for e in info.get("entries") or []:
        if not e:
            continue
        entry_url = e.get("url") or e.get("webpage_url")
        if e.get("ie_key") == "Youtube" and e.get("id"):
            entry_url = f"https://www.youtube.com/watch?v={e['id']}"
        if not entry_url:
            continue
        entries.append({
            "id": e.get("id"),
            "title": e.get("title") or e.get("id"),
            "url": entry_url,
            "duration": e.get("duration"),
            "thumbnail": _thumbnail(e),
            "uploader": e.get("uploader") or e.get("channel"),
        })
    return {
        "type": "playlist",
        "id": info.get("id"),
        "title": info.get("title") or "Playlist",
        "uploader": info.get("uploader") or info.get("channel"),
        "webpage_url": info.get("webpage_url"),
        "entry_count": info.get("playlist_count") or len(entries),
        "limited_to": settings.playlist_limit,
        "entries": entries,
    }


def _summarize_video(info: dict) -> dict:
    formats = [f for f in info.get("formats") or []
               if f.get("ext") != "mhtml" and (_has_video(f) or _has_audio(f))]

    audio_only = [f for f in formats if _has_audio(f) and not _has_video(f)]
    by_abr = lambda f: ("m3u8" not in (f.get("protocol") or ""), f.get("abr") or f.get("tbr") or 0)  # noqa: E731
    best_audio = max(audio_only, key=by_abr, default=None)
    best_m4a = max((f for f in audio_only if f.get("ext") == "m4a"), key=by_abr, default=None)

    # One video option per resolution/frame-rate, best format first.
    groups: dict[tuple[int, int], list[dict]] = {}
    for f in formats:
        if _has_video(f) and f.get("height"):
            fps = round(f.get("fps") or 0)
            groups.setdefault((f["height"], 60 if fps > 30 else 30), []).append(f)

    video_options = []
    for (height, fps), group in groups.items():
        # Prefer direct (non-HLS) streams, then mp4 (plays everywhere), then higher bitrate.
        v = max(group, key=lambda f: ("m3u8" not in (f.get("protocol") or ""),
                                      f.get("ext") == "mp4", _has_audio(f), f.get("tbr") or 0))
        if _has_audio(v):
            selector, ext, size, audio = v["format_id"], v.get("ext"), _size(v), None
        else:
            audio = best_m4a if (v.get("ext") == "mp4" and best_m4a) else best_audio
            if not audio:
                continue
            selector = f"{v['format_id']}+{audio['format_id']}"
            if v.get("ext") == "mp4" and audio.get("ext") == "m4a":
                ext = "mp4"
            elif v.get("ext") == "webm" and audio.get("ext") == "webm":
                ext = "webm"
            else:
                ext = "mkv"
            vs, as_ = _size(v), _size(audio)
            size = vs + as_ if vs and as_ else None
        video_options.append({
            "format": selector,
            "merge_ext": ext if audio else None,
            "label": f"{height}p" + ("60" if fps == 60 else ""),
            "height": height,
            "fps": round(v.get("fps") or 0) or None,
            "ext": ext,
            "vcodec": _codec(v.get("vcodec")),
            "acodec": _codec((audio or v).get("acodec")),
            "size": size,
            "merged": audio is not None,
        })
    video_options.sort(key=lambda o: (o["height"], o["fps"] or 0), reverse=True)

    audio_options = sorted(
        ({
            "format": f["format_id"],
            "label": f"{round(f['abr'])} kbps" if f.get("abr") else (f.get("format_note") or f["format_id"]),
            "ext": f.get("ext"),
            "acodec": _codec(f.get("acodec")),
            "abr": f.get("abr"),
            "size": _size(f),
            "language": f.get("language"),
            "note": f.get("format_note"),
        } for f in audio_only),
        key=lambda o: o["abr"] or 0, reverse=True,
    )

    all_formats = [{
        "format": f["format_id"],
        "ext": f.get("ext"),
        "resolution": f.get("resolution") or ("audio only" if not _has_video(f) else None),
        "fps": f.get("fps"),
        "vcodec": _codec(f.get("vcodec")),
        "acodec": _codec(f.get("acodec")),
        "tbr": f.get("tbr"),
        "size": _size(f),
        "note": f.get("format_note"),
        "has_video": _has_video(f),
        "has_audio": _has_audio(f),
    } for f in formats]

    return {
        "type": "video",
        "id": info.get("id"),
        "title": info.get("title"),
        "uploader": info.get("uploader") or info.get("channel"),
        "duration": info.get("duration"),
        "thumbnail": _thumbnail(info),
        "webpage_url": info.get("webpage_url") or info.get("original_url"),
        "best_audio_size": _size(best_audio) if best_audio else None,
        "video_options": video_options,
        "audio_options": audio_options,
        "all_formats": all_formats,
    }
