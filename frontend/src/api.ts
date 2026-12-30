import type { Health, Job, JobRequest, LinkInfo } from "./types";

const API_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:8000").replace(/\/+$/, "");
const PASSWORD_KEY = "app-password";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const getPassword = () => localStorage.getItem(PASSWORD_KEY) ?? "";
export const setPassword = (value: string) => localStorage.setItem(PASSWORD_KEY, value);

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        "X-App-Password": getPassword(),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError(0, `Can't reach the server at ${API_URL}. Is the backend running?`);
  }
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body.detail === "string") message = body.detail;
      else if (Array.isArray(body.detail)) message = body.detail.map((d: { msg: string }) => d.msg).join(", ");
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, message);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<Health>("/api/health"),
  authCheck: () => request<{ ok: boolean }>("/api/auth-check"),
  info: (url: string, preferPlaylist = false) =>
    request<LinkInfo>("/api/info", {
      method: "POST",
      body: JSON.stringify({ url, prefer_playlist: preferPlaylist }),
    }),
  createJob: (body: JobRequest) =>
    request<Job>("/api/jobs", { method: "POST", body: JSON.stringify(body) }),
  jobs: (ids: string[]) => request<Job[]>(`/api/jobs?ids=${encodeURIComponent(ids.join(","))}`),
  cancelJob: (id: string) => request<Job>(`/api/jobs/${id}`, { method: "DELETE" }),
  removeJob: (id: string) => request<{ ok: boolean }>(`/api/jobs/${id}?remove=true`, { method: "DELETE" }),
  fileUrl: (id: string) => `${API_URL}/api/jobs/${id}/file`,
};
