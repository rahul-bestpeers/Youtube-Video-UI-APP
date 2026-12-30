import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, getPassword, setPassword } from "./api";
import { saveFile } from "./format";
import type { Health, Job, JobRequest, LinkInfo } from "./types";
import { VideoView } from "./components/VideoView";
import { PlaylistView } from "./components/PlaylistView";
import { JobsPanel } from "./components/JobsPanel";

const JOBS_KEY = "jobs";
const ACTIVE = new Set(["queued", "downloading", "processing"]);

function loadJobs(): Job[] {
  try {
    return JSON.parse(localStorage.getItem(JOBS_KEY) ?? "[]");
  } catch {
    return [];
  }
}

export default function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [needPassword, setNeedPassword] = useState(false);
  const [passwordInput, setPasswordInput] = useState(getPassword());

  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<LinkInfo | null>(null);
  const [parentPlaylist, setParentPlaylist] = useState<LinkInfo | null>(null);

  const [jobs, setJobs] = useState<Job[]>(loadJobs);
  const autoSave = useRef(new Set<string>());

  const handleError = useCallback((err: unknown) => {
    if (err instanceof ApiError && err.status === 401) setNeedPassword(true);
    setError(err instanceof Error ? err.message : String(err));
  }, []);

  useEffect(() => {
    api
      .health()
      .then((h) => {
        setHealth(h);
        if (h.auth_required) api.authCheck().catch(() => setNeedPassword(true));
      })
      .catch(handleError);
  }, [handleError]);

  useEffect(() => {
    localStorage.setItem(JOBS_KEY, JSON.stringify(jobs.slice(0, 100)));
  }, [jobs]);

  // Poll the server while any job is still running.
  const activeIds = jobs.filter((j) => ACTIVE.has(j.status)).map((j) => j.id).join(",");
  useEffect(() => {
    if (!activeIds) return;
    const timer = setInterval(async () => {
      try {
        const updates = await api.jobs(activeIds.split(","));
        const byId = new Map(updates.map((u) => [u.id, u]));
        setJobs((prev) => prev.map((j) => (byId.has(j.id) ? { ...j, ...byId.get(j.id)! } : j)));
        for (const u of updates) {
          if (u.status === "finished" && autoSave.current.has(u.id)) {
            autoSave.current.delete(u.id);
            saveFile(api.fileUrl(u.id));
          }
        }
      } catch {
        /* keep polling; the server may be restarting */
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [activeIds]);

  async function fetchInfo(link: string, preferPlaylist = false, fromPlaylist?: LinkInfo) {
    if (!link.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api.info(link.trim(), preferPlaylist);
      setInfo(result);
      setParentPlaylist(fromPlaylist ?? null);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  }

  async function addJob(req: JobRequest): Promise<boolean> {
    try {
      const job = await api.createJob(req);
      autoSave.current.add(job.id);
      setJobs((prev) => [job, ...prev]);
      return true;
    } catch (err) {
      handleError(err);
      return false;
    }
  }

  async function cancelJob(id: string) {
    try {
      const job = await api.cancelJob(id);
      setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, ...job } : j)));
    } catch (err) {
      handleError(err);
    }
  }

  function removeJob(id: string) {
    autoSave.current.delete(id);
    setJobs((prev) => prev.filter((j) => j.id !== id));
    api.removeJob(id).catch(() => {});
  }

  function clearDone() {
    const done = jobs.filter((j) => !ACTIVE.has(j.status));
    done.forEach((j) => api.removeJob(j.id).catch(() => {}));
    setJobs((prev) => prev.filter((j) => ACTIVE.has(j.status)));
  }

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault();
    setPassword(passwordInput);
    try {
      await api.authCheck();
      setNeedPassword(false);
      setError(null);
    } catch (err) {
      handleError(err);
    }
  }

  const hasListParam = /[?&]list=/.test(url) && /[?&]v=/.test(url);

  return (
    <div className="page">
      <header className="header">
        <h1>⬇ Downloader</h1>
        <p className="muted">Paste a YouTube video or playlist link, pick a quality, and save it to your device.</p>
      </header>

      {health && (!health.ffmpeg || !health.js_runtime) && (
        <div className="banner warn">
          Server setup is incomplete:
          {!health.ffmpeg && " ffmpeg is missing (needed to merge video and audio and to convert to MP3)."}
          {!health.js_runtime && " No JavaScript runtime (Deno) found — YouTube may offer fewer formats."}
        </div>
      )}

      {needPassword && (
        <form className="card password" onSubmit={submitPassword}>
          <label htmlFor="pw">This server needs a password</label>
          <div className="row">
            <input
              id="pw"
              type="password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Password"
              autoFocus
            />
            <button type="submit">Unlock</button>
          </div>
        </form>
      )}

      <form
        className="card url-form"
        onSubmit={(e) => {
          e.preventDefault();
          fetchInfo(url);
        }}
      >
        <div className="row">
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=…  or a playlist link"
            required
          />
          <button type="submit" disabled={loading}>
            {loading ? "Loading…" : "Get formats"}
          </button>
        </div>
        {hasListParam && (
          <button type="button" className="link" disabled={loading} onClick={() => fetchInfo(url, true)}>
            This link is part of a playlist — load the whole playlist instead
          </button>
        )}
      </form>

      {error && <div className="banner error">{error}</div>}

      <main className="layout">
        <section className="content">
          {loading && <div className="card skeleton">Reading link… this can take a few seconds.</div>}
          {!loading && info?.type === "video" && (
            <VideoView
              info={info}
              onDownload={addJob}
              onBack={parentPlaylist ? () => setInfo(parentPlaylist) : undefined}
            />
          )}
          {!loading && info?.type === "playlist" && (
            <PlaylistView
              info={info}
              onDownload={addJob}
              onOpenVideo={(entryUrl) => fetchInfo(entryUrl, false, info)}
            />
          )}
          {!loading && !info && (
            <div className="card empty muted">Formats will appear here after you paste a link.</div>
          )}
        </section>
        <aside className="sidebar">
          <JobsPanel
            jobs={jobs}
            fileUrl={api.fileUrl}
            onCancel={cancelJob}
            onRemove={removeJob}
            onClearDone={clearDone}
          />
        </aside>
      </main>

      <footer className="footer muted">
        {health ? `yt-dlp ${health.yt_dlp_version}` : "Connecting…"} · Download only content you have the
        right to save.
      </footer>
    </div>
  );
}
