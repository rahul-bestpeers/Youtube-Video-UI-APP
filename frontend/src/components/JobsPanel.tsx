import { formatBytes, formatDuration, formatSpeed } from "../format";
import type { Job } from "../types";

const ACTIVE = new Set(["queued", "downloading", "processing"]);

export function JobsPanel({
  jobs,
  fileUrl,
  onCancel,
  onRemove,
  onClearDone,
}: {
  jobs: Job[];
  fileUrl: (id: string) => string;
  onCancel: (id: string) => void;
  onRemove: (id: string) => void;
  onClearDone: () => void;
}) {
  const doneCount = jobs.filter((j) => !ACTIVE.has(j.status)).length;

  return (
    <div className="card jobs">
      <div className="jobs-head">
        <h2>Downloads</h2>
        {doneCount > 0 && (
          <button className="link" onClick={onClearDone}>
            Clear finished
          </button>
        )}
      </div>
      {jobs.length === 0 && <p className="muted">Nothing yet. Pick a format to start.</p>}
      <ul>
        {jobs.map((j) => {
          const active = ACTIVE.has(j.status);
          const indeterminate = j.status === "processing" || (j.status === "downloading" && !j.total_bytes);
          return (
            <li key={j.id} className={`job ${j.status}`}>
              <div className="job-title" title={j.title ?? j.label ?? ""}>
                {j.label ?? j.title ?? "Download"}
              </div>
              {active && (
                <div className={`progress ${indeterminate ? "indeterminate" : ""}`}>
                  <div style={{ width: `${indeterminate ? 100 : j.progress}%` }} />
                </div>
              )}
              <div className="job-meta">
                <span className={j.status === "error" ? "error-text" : ""}>{j.message}</span>
                {j.status === "downloading" && j.total_bytes ? (
                  <span className="muted">
                    {j.progress.toFixed(0)}% · {formatBytes(j.downloaded_bytes)} / {formatBytes(j.total_bytes)}
                    {j.speed ? ` · ${formatSpeed(j.speed)}` : ""}
                    {j.eta ? ` · ${formatDuration(j.eta)} left` : ""}
                  </span>
                ) : null}
                {j.status === "finished" && <span className="muted">{formatBytes(j.filesize)}</span>}
              </div>
              <div className="job-actions">
                {j.status === "finished" && (
                  <a className="button small" href={fileUrl(j.id)}>
                    Save again
                  </a>
                )}
                {active ? (
                  <button className="small secondary" onClick={() => onCancel(j.id)}>
                    Cancel
                  </button>
                ) : (
                  <button className="small secondary" onClick={() => onRemove(j.id)}>
                    Remove
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="hint small-note">Files are deleted from the server about 30 minutes after they finish.</p>
    </div>
  );
}
