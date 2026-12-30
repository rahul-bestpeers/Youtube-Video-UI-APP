import { useState } from "react";
import { formatBytes, formatDuration } from "../format";
import { PRESETS } from "../presets";
import type { JobRequest, VideoInfo } from "../types";
import { DownloadButton } from "./DownloadButton";

type Tab = "video" | "audio" | "all";

export function VideoView({
  info,
  onDownload,
  onBack,
}: {
  info: VideoInfo;
  onDownload: (req: JobRequest) => Promise<boolean>;
  onBack?: () => void;
}) {
  const [tab, setTab] = useState<Tab>("video");
  const url = info.webpage_url;
  const audioPresets = PRESETS.filter((p) => p.group === "Audio");

  return (
    <div className="card">
      {onBack && (
        <button className="link back" onClick={onBack}>
          ← Back to playlist
        </button>
      )}
      <div className="media-head">
        {info.thumbnail && <img src={info.thumbnail} alt="" className="thumb" referrerPolicy="no-referrer" />}
        <div>
          <h2>{info.title}</h2>
          <p className="muted">
            {[info.uploader, formatDuration(info.duration)].filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {(
          [
            ["video", `Video (${info.video_options.length})`],
            ["audio", `Audio (${info.audio_options.length + audioPresets.length})`],
            ["all", `All formats (${info.all_formats.length})`],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            className={tab === key ? "tab active" : "tab"}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "video" && (
        <ul className="options">
          {info.video_options.length === 0 && <li className="muted">No video formats found.</li>}
          {info.video_options.map((o) => (
            <li key={o.format}>
              <span className="badge">{o.label}</span>
              <span className="details">
                {o.ext.toUpperCase()} · {[o.vcodec, o.acodec].filter(Boolean).join(" + ")}
                {o.merged && <span className="hint"> · video + audio merged</span>}
              </span>
              <span className="size">{formatBytes(o.size)}</span>
              <DownloadButton
                onClick={() =>
                  onDownload({ url, format: o.format, merge_ext: o.merge_ext, label: `${info.title} · ${o.label}` })
                }
              />
            </li>
          ))}
        </ul>
      )}

      {tab === "audio" && (
        <>
          <h3 className="section-title">Converted (best quality source)</h3>
          <ul className="options">
            {audioPresets.map((p) => (
              <li key={p.key}>
                <span className="badge audio">{p.key.toUpperCase()}</span>
                <span className="details">{p.label}</span>
                <span className="size">≈ {formatBytes(info.best_audio_size)}</span>
                <DownloadButton
                  onClick={() => onDownload({ ...p.build(url), label: `${info.title} · ${p.label}` })}
                />
              </li>
            ))}
          </ul>
          <h3 className="section-title">Original audio streams</h3>
          <ul className="options">
            {info.audio_options.length === 0 && <li className="muted">No separate audio streams.</li>}
            {info.audio_options.map((o) => (
              <li key={o.format}>
                <span className="badge audio">{o.label}</span>
                <span className="details">
                  {o.ext.toUpperCase()} · {o.acodec}
                  {o.language && ` · ${o.language}`}
                  {o.note && <span className="hint"> · {o.note}</span>}
                </span>
                <span className="size">{formatBytes(o.size)}</span>
                <DownloadButton
                  onClick={() => onDownload({ url, format: o.format, label: `${info.title} · ${o.label}` })}
                />
              </li>
            ))}
          </ul>
        </>
      )}

      {tab === "all" && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Type</th>
                <th>Resolution</th>
                <th>Codecs</th>
                <th>Size</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {info.all_formats.map((f) => (
                <tr key={f.format}>
                  <td className="mono">{f.format}</td>
                  <td>
                    {f.ext}
                    {f.has_video && !f.has_audio && <span className="hint"> (no sound)</span>}
                  </td>
                  <td>
                    {f.resolution}
                    {f.fps ? ` ${Math.round(f.fps)}fps` : ""}
                  </td>
                  <td>{[f.vcodec, f.acodec].filter(Boolean).join(" + ")}</td>
                  <td>{formatBytes(f.size)}</td>
                  <td>
                    <DownloadButton
                      onClick={() =>
                        onDownload({ url, format: f.format, label: `${info.title} · format ${f.format}` })
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
