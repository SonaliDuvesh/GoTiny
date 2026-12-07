<div align="center">

# GoTiny

### *Smart Link Infrastructure - A smarter way to make long links disappear.*

An experimental, tactile URL-shortening web application that pairs a real-time **Three.js / WebGPU** dandelion clock with a serverless **Cloudflare Workers + D1** shortening and redirect engine.

<p>
  <img src="https://img.shields.io/badge/Three.js-0.187.0%20WebGPU-black?style=for-the-badge&logo=threedotjs" alt="Three.js WebGPU" />
  <img src="https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1-F38020?style=for-the-badge&logo=cloudflare&logoColor=white" alt="Cloudflare Workers and D1" />
  <img src="https://img.shields.io/badge/TypeScript-ES2022-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vercel-Frontend%20Ready-000000?style=for-the-badge&logo=vercel" alt="Vercel Ready" />
  <img src="https://img.shields.io/badge/License-MIT-c9dc8a?style=for-the-badge" alt="MIT License" />
</p>

[Live API Health](https://gotiny-api.gotiny.workers.dev/health) · [Architecture](#architecture) · [Demo](#demo) · [API Reference](#api-reference) · [Deployment](#deployment)

</div>

---

## Demo

| Interactive Mode *(Default)* | Simple Mode *(Direct Shortener)* |
| :---: | :---: |
| ![GoTiny Interactive Mode](./docs/screenshots/interactive-mode.png) | ![GoTiny Simple Mode](./docs/screenshots/simple-mode.png) |
| *Take a breath and blow - Web Audio breath detection disperses the 180 dandelion seeds, revealing the bald flower head.* | *Toggle Simple Mode anytime for immediate shortening without mic permissions, preserving any generated link.* |

---

## Two Ways to Shorten

| Feature | Interactive Mode *(Default)* | Simple Mode |
| :--- | :--- | :--- |
| **Visual Experience** | Full-screen WebGPU dandelion in golden evening bokeh | Live dandelion preserved softly behind a glassmorphic panel |
| **Activation** | Press & hold to calibrate mic and blow seeds away | Instant access - zero microphone permission requested |
| **Mic Fallback** | Automatic press-and-hold breath simulation if mic is denied/unavailable | Disabled; actively releases any open microphone tracks |
| **Reveal Trigger** | Click or tap the bare dandelion head after seeds disperse | Opens immediately on toggle |
| **Backend & State** | Identical Cloudflare Worker + D1 API; switching modes preserves your link | Identical Cloudflare Worker + D1 API; switching modes preserves your link |

---

## Architecture

```mermaid
flowchart LR
    U["User Browser (WebGPU + Web Audio)"] -->|"Static Assets"| FE["Vercel Frontend (frontend/)"]
    U -->|"POST /api/shorten"| API["Cloudflare Worker (gotiny-api)"]
    API -->|"Validate & Generate Base62 Code"| D1[("Cloudflare D1 (gotiny-db)")]
    V["Visitor Opens Short Link"] -->|"GET /:code"| API
    API -->|"Lookup & Increment Clicks"| D1
    API -->|"HTTP 302 Redirect"| DEST["Destination URL"]
```

### Interaction Sequence

```mermaid
sequenceDiagram
    autonumber
    participant User
    participant Dandelion as "Dandelion Scene (WebGPU)"
    participant Mic as "Web Audio Breath Detector"
    participant UI as "GoTiny Overlay"
    participant Worker as "Cloudflare Worker + D1"

    User->>Dandelion: Opens GoTiny (Interactive Mode)
    User->>Mic: Presses & holds breath button (explicit gesture)
    Mic-->>Dandelion: Streams local breath strength (0..1)
    Dandelion-->>UI: All 180 seeds disperse (attached == 0)
    User->>UI: Clicks or taps the bald flower head
    UI->>Worker: POST /api/shorten { url }
    Worker-->>UI: 201 Created { code, shortUrl, originalUrl }
    User->>UI: Clicks Copy (or switches to Simple Mode)
```

---

## API Reference

Base URL: `https://gotiny-api.gotiny.workers.dev`

| Method | Endpoint | Description | Responses |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/shorten` | Validates & normalizes `{ url, alias?, expiresInSeconds? }`, blocks unsafe schemes, enforces per-IP rate limits, and stores a unique 7-char Base62 code in D1. | `201` Created · `400` Invalid · `409` Alias Taken · `429` Rate Limited |
| `GET` | `/:code` | Looks up `code` in D1, increments `clicks` asynchronously, and redirects with `HTTP 302` (`Cache-Control: no-store`). | `302` Found · `404` Not Found / Expired |
| `GET` | `/api/links/:code` | Returns link metadata (`code`, `shortUrl`, `originalUrl`, `createdAt`, `clicks`, `expiresAt`). | `200` OK · `404` Not Found / Expired |
| `GET` | `/health` | Service health check. | `200` `{"ok":true,"service":"gotiny-api"}` |

---

## Project Structure

```text
GoTiny/
├── frontend/                  # Static + TypeScript frontend (Vercel / GitHub Pages ready)
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   └── app/
│       ├── main.ts            # Entry point, manual breath fallback & mode integration
│       ├── audio.ts           # Local Web Audio spectral-flatness breath detector
│       ├── views.ts           # Dandelion press-and-hold & regrow controls
│       ├── state.ts           # Reactive state store
│       ├── styles.css         # Original dandelion stage styles
│       ├── scene/             # Three.js / TSL shaders, anatomy, meadow & flight physics
│       ├── locales/           # English copy
│       ├── lib/               # Math & seeded random utilities
│       └── gotiny/
│           ├── gotiny.css     # GoTiny overlay, hotspot & panel styles
│           ├── shortening.ts  # URL validation & Worker API client
│           └── ui.ts          # Mode toggle, hints, bald-head hotspot & shortener panel
│
├── backend/                   # Cloudflare Worker + D1 API & redirect service
│   ├── package.json
│   ├── schema.sql             # D1 schema (links + rate_limits)
│   ├── wrangler.toml          # Worker, D1 binding & CORS configuration
│   ├── src/
│   │   └── index.js           # Worker router, validation, rate limiter & 302 redirects
│   └── test/
│       └── worker.test.js     # Node test suite (in-memory D1 mock)
│
└── docs/
    └── screenshots/           # Live demo screenshots
```

---

## Local Development

<details>
<summary><strong>1. Run the Cloudflare Worker & D1 locally</strong></summary>

```bash
cd backend
npm install
npm test
npx wrangler d1 execute gotiny-db --local --file=./schema.sql
npx wrangler dev
```

`wrangler dev` listens on `http://127.0.0.1:8787`.

</details>

<details>
<summary><strong>2. Build & serve the Frontend locally</strong></summary>

```bash
cd frontend
npm install
npm run build
npx serve .
```

Open in a WebGPU-capable browser (Chrome, Edge, or Safari Technology Preview).

</details>

---

## Deployment

### Backend - Cloudflare Workers + D1

1. **Authenticate & create D1:**
   ```bash
   cd backend
   npx wrangler login
   npx wrangler d1 create gotiny-db
   ```
2. **Update `backend/wrangler.toml`** with your `database_id` and lock `ALLOWED_ORIGIN` to your production frontend origin (supports a single origin or comma-separated list).
3. **Initialise schema & deploy:**
   ```bash
   npx wrangler d1 execute gotiny-db --remote --file=./schema.sql
   npm test
   npm run deploy
   ```

> **Tip:** Adding a custom domain (e.g., `go.yourdomain.com`) in **Cloudflare Dashboard → Workers & Pages → gotiny-api → Settings → Domains & Routes** and setting `PUBLIC_BASE_URL` in `backend/wrangler.toml` makes generated short links even shorter.

### Frontend - Vercel

1. Ensure `<meta name="gotiny-api-base" content="https://gotiny-api.gotiny.workers.dev" />` is set in `frontend/index.html`.
2. Import the repository in **Vercel** with:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Other`
   - **Build Command:** `npm run build`
   - **Output Directory:** `.`
3. No environment variables or secrets are required on Vercel.

---

## Security & Privacy

- **Zero audio leaves your device:** Microphone audio is analyzed locally in the browser via Web Audio `AnalyserNode` and is never recorded, uploaded, or stored. Tracks are immediately released when switching to Simple Mode or hiding the tab.
- **Scheme & input hardening:** Rejects `javascript:`, `data:`, `file:`, `vbscript:`, `blob:`, and `about:` schemes; preserves query parameters and `#fragments`; never fetches submitted destination URLs from the backend.
- **No secrets in frontend:** All Worker credentials remain on Cloudflare (`wrangler secret put` for any future secrets).


