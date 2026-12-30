import { useState } from "react";
import { formatDuration } from "../format";
import { PRESETS } from "../presets";
import type { JobRequest, PlaylistInfo } from "../types";

export function PlaylistView({
  info,
  onDownload,
  onOpenVideo,
}: {
  info: PlaylistInfo;
  onDownload: (req: JobRequest) => Promise<boolean>;
  onOpenVideo: (url: string) => void;
}) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(info.entries.map((e) => e.url)));
  const [presetKey, setPresetKey] = useState("1080");
  const [adding, setAdding] = useState<string | null>(null);

  const allSelected = selected.size === info.entries.length;
  const toggle = (u: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(u)) next.delete(u);
      else next.add(u);
      return next;
    });

  async function downloadSelected() {
    const preset = PRESETS.find((p) => p.key === presetKey)!;
    const items = info.entries.filter((e) => selected.has(e.url));
    for (let i = 0; i < items.length; i++) {
      setAdding(`Adding ${i + 1} of ${items.length}…`);
      const ok = await onDownload({ ...preset.build(items[i].url), label: `${items[i].title} · ${preset.label}` });
      if (!ok) break;
    }
    setAdding(null);
  }

  return (
    <div className="card">
      <div className="media-head">
        <div>
          <h2>{info.title}</h2>
          <p className="muted">
            {[info.uploader, `${info.entries.length} videos`].filter(Boolean).join(" · ")}
            {info.entry_count > info.entries.length && ` (showing first ${info.limited_to})`}
          </p>
        </div>
      </div>

      <div className="toolbar">
        <label className="check">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={() => setSelected(allSelected ? new Set() : new Set(info.entries.map((e) => e.url)))}
          />
          Select all
        </label>
        <select value={presetKey} onChange={(e) => setPresetKey(e.target.value)} aria-label="Quality">
          {(["Video", "Audio"] as const).map((group) => (
            <optgroup key={group} label={group}>
              {PRESETS.filter((p) => p.group === group).map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <button disabled={selected.size === 0 || adding !== null} onClick={downloadSelected}>
          {adding ?? `Download selected (${selected.size})`}
        </button>
      </div>
      <p className="hint small-note">
        Your browser may ask once to allow this site to download multiple files.
      </p>

      <ul className="playlist">
        {info.entries.map((e, i) => (
          <li key={e.url + i}>
            <input
              type="checkbox"
              checked={selected.has(e.url)}
              onChange={() => toggle(e.url)}
              aria-label={`Select ${e.title}`}
            />
            <span className="index muted">{i + 1}</span>
            {e.thumbnail ? (
              <img src={e.thumbnail} alt="" className="mini-thumb" loading="lazy" referrerPolicy="no-referrer" />
            ) : (
              <span className="mini-thumb" />
            )}
            <span className="entry-title">
              {e.title}
              <span className="muted"> {formatDuration(e.duration)}</span>
            </span>
            <button className="small secondary" onClick={() => onOpenVideo(e.url)}>
              All formats
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
