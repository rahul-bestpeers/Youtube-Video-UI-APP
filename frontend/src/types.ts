export interface VideoOption {
  format: string;
  merge_ext: string | null;
  label: string;
  height: number;
  fps: number | null;
  ext: string;
  vcodec: string | null;
  acodec: string | null;
  size: number | null;
  merged: boolean;
}

export interface AudioOption {
  format: string;
  label: string;
  ext: string;
  acodec: string | null;
  abr: number | null;
  size: number | null;
  language: string | null;
  note: string | null;
}

export interface RawFormat {
  format: string;
  ext: string;
  resolution: string | null;
  fps: number | null;
  vcodec: string | null;
  acodec: string | null;
  tbr: number | null;
  size: number | null;
  note: string | null;
  has_video: boolean;
  has_audio: boolean;
}

export interface VideoInfo {
  type: "video";
  id: string;
  title: string;
  uploader: string | null;
  duration: number | null;
  thumbnail: string | null;
  webpage_url: string;
  best_audio_size: number | null;
  video_options: VideoOption[];
  audio_options: AudioOption[];
  all_formats: RawFormat[];
}

export interface PlaylistEntry {
  id: string;
  title: string;
  url: string;
  duration: number | null;
  thumbnail: string | null;
  uploader: string | null;
}

export interface PlaylistInfo {
  type: "playlist";
  id: string;
  title: string;
  uploader: string | null;
  webpage_url: string;
  entry_count: number;
  limited_to: number;
  entries: PlaylistEntry[];
}

export type LinkInfo = VideoInfo | PlaylistInfo;

export type JobStatus =
  | "queued"
  | "downloading"
  | "processing"
  | "finished"
  | "error"
  | "cancelled"
  | "missing";

export interface Job {
  id: string;
  url: string;
  format: string;
  label: string | null;
  status: JobStatus;
  title: string | null;
  progress: number;
  downloaded_bytes: number | null;
  total_bytes: number | null;
  speed: number | null;
  eta: number | null;
  message: string | null;
  filename: string | null;
  filesize: number | null;
}

export interface JobRequest {
  url: string;
  format: string;
  convert?: string | null;
  merge_ext?: string | null;
  label?: string | null;
}

export interface Health {
  ok: boolean;
  auth_required: boolean;
  yt_dlp_version: string;
  ffmpeg: boolean;
  js_runtime: boolean;
}
