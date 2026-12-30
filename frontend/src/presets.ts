import type { JobRequest } from "./types";

/** Ready-made yt-dlp format choices, used for playlists and quick downloads. */
export interface Preset {
  key: string;
  label: string;
  group: "Video" | "Audio";
  build: (url: string) => JobRequest;
}

const video = (max: number | null): Preset["build"] => (url) => {
  const h = max ? `[height<=${max}]` : "";
  return {
    url,
    format: `bv*${h}[ext=mp4]+ba[ext=m4a]/bv*${h}+ba/b${h}/b`,
    merge_ext: "mp4/mkv",
  };
};

const audio = (convert: string): Preset["build"] => (url) => ({
  url,
  format: convert === "m4a" ? "ba[ext=m4a]/ba/b" : "ba/b",
  convert,
});

export const PRESETS: Preset[] = [
  { key: "best", label: "Best quality video", group: "Video", build: video(null) },
  { key: "1080", label: "Video up to 1080p", group: "Video", build: video(1080) },
  { key: "720", label: "Video up to 720p", group: "Video", build: video(720) },
  { key: "480", label: "Video up to 480p", group: "Video", build: video(480) },
  { key: "mp3", label: "Audio · MP3", group: "Audio", build: audio("mp3") },
  { key: "m4a", label: "Audio · M4A (AAC)", group: "Audio", build: audio("m4a") },
  { key: "opus", label: "Audio · Opus", group: "Audio", build: audio("opus") },
];
