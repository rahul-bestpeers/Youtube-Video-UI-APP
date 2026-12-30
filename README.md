# yt-dlp Web Downloader

Paste a YouTube video or playlist link, see every available video and audio quality, and download the one you want to your own device.

```
frontend/  React + Vite + TypeScript  → static site (deploy to Vercel)
backend/   Python FastAPI + yt-dlp + ffmpeg → runs on your PC or a free VM
```

## How it works

1. The browser sends the link to `POST /api/info`. The backend runs yt-dlp and returns the formats (video by resolution, audio only, and every raw format) or the playlist items.
2. Clicking **Download** creates a job (`POST /api/jobs`). yt-dlp downloads in the background and ffmpeg merges video and audio or converts to MP3.
3. The page checks progress every second (`GET /api/jobs?ids=…`).
4. When the job is done, the browser saves the file from `GET /api/jobs/{id}/file` to your Downloads folder. The server deletes its copy after `FILE_TTL_MINUTES`.

## Run locally (Windows)

Requirements: Python 3.11+, Node 20+, **ffmpeg** on PATH, and **Deno**. yt-dlp needs Deno to read YouTube's full format list.

```powershell
# Backend
cd backend
py -m venv .venv
.venv\Scripts\pip install -r requirements.txt
copy .env.example .env
.venv\Scripts\uvicorn app.main:app --reload --port 8000
```

```powershell
# Frontend (second terminal)
cd frontend
npm install
copy .env.example .env
npm run dev
```

Then open http://localhost:5173.

Or run the backend with Docker. The image already includes ffmpeg and Deno:

```powershell
docker compose up -d --build
```

## Deploy for free

**Frontend → Vercel**
- Import the repo, set **Root Directory** to `frontend`. The framework is detected as Vite.
- Add the environment variable `VITE_API_URL=https://your-backend-url`.

**Backend → somewhere that can run yt-dlp and ffmpeg** (not Vercel; its functions are too short-lived and too small for video):

| Option | Notes |
|---|---|
| Your PC or a Raspberry Pi + **Cloudflare Tunnel** | Most reliable: YouTube trusts home IPs. Free HTTPS URL. Use `docker compose --profile tunnel up -d`. |
| **Oracle Cloud Always Free** VM | Always on, generous bandwidth. Datacenter IPs often get YouTube "confirm you're not a bot" errors, so you may need `COOKIES_FILE`. |

After deploying, set `CORS_ORIGINS` on the backend to your Vercel URL and set an `APP_PASSWORD`.

## Backend settings (`backend/.env`)

| Variable | Default | Meaning |
|---|---|---|
| `APP_PASSWORD` | empty | Password the site asks for. Empty = open to anyone who finds the URL. |
| `CORS_ORIGINS` | `http://localhost:5173` | Frontend URLs allowed to call the API. |
| `MAX_CONCURRENT_JOBS` | `2` | Downloads running at once; the rest wait in a queue. |
| `FILE_TTL_MINUTES` | `30` | How long finished files stay on the server. |
| `MAX_DURATION_MINUTES` | `240` | Longest video allowed (0 = no limit). |
| `PLAYLIST_LIMIT` | `200` | Maximum playlist items listed. |
| `ALLOWED_DOMAINS` | YouTube domains | Sites the server will fetch from (`*` = all sites yt-dlp supports). |
| `COOKIES_FILE` | empty | Netscape cookies file if YouTube asks you to sign in. |

## Troubleshooting

- **"Sign in to confirm you're not a bot"**: the server's IP is blocked. Run the backend from home, or export cookies from a throwaway account and set `COOKIES_FILE`.
- **Only low qualities show up**: update yt-dlp (`pip install -U "yt-dlp[default]"`) and make sure Deno is installed (check the yellow banner on the page).
- **Downloads suddenly break**: YouTube changed something, so update yt-dlp. The Docker image updates it on every restart.

## Note

Downloading from YouTube is against YouTube's Terms of Service except for content you own or have permission to save. Keep the server private with `APP_PASSWORD`.
