# Brainless-Dash

A lightweight, mobile-first Unraid monitoring dashboard. Deploys as a Docker container on the Unraid host. See `README.md` for the full user-facing overview.

## Stack

- Backend: Python 3.12, FastAPI, psutil (`app/main.py`, `app/stats.py`, `app/settings.py`)
- Frontend: vanilla HTML, CSS, JS in `app/static/`. No build step, no framework, no transpilation.
- Container: single Dockerfile, non-root UID 1001
- Deploy: Docker Compose with host networking and read-only mounts of `/sys`, `/proc`, `/mnt`

## Key commands

```sh
# Local dev (no host metrics on macOS/Windows, as expected)
python -m venv .venv
source .venv/bin/activate          # PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8080

# Docker
docker compose up -d --build

# Smoke tests
curl http://localhost:8080/api/health      # {"status":"ok"}
curl http://localhost:8080/api/stats       # full JSON payload
```

## Endpoints

`/api/health`, `/api/config`, `/api/stats`, `/api/cpu`, `/api/memory`, `/api/temps`, `/api/storage`, `/api/network`. Plus one per integration (see `app/main.py`), and `/api/settings` (GET, and POST per module). Frontend renders at `/`.

## Conventions

### Code
- Stdlib plus the three pinned deps in `requirements.txt` only. No new dependencies without a strong reason.
- Type hints where they aid readability, not religiously.
- Frontend stays vanilla. No React, no bundler, no TypeScript.
- All host access is READ-ONLY. This is a monitoring tool. Never write to `/sys`, `/proc`, `/mnt`, never call subprocess for anything that mutates host state. The app writes only to its own `/data` volume.

### Adding an environment variable
Update all of these or it'll drift. Module settings also need step 5:
1. `Dockerfile` (set ENV default)
2. `docker-compose.yml` (environment block)
3. `README.md` (env vars table)
4. `brainless-dash.xml` (Unraid Docker user template, `<Config>` block)
5. `app/settings.py` `MODULES`, which also builds the settings page. Read it with `settings.get()` inside the module's `_configure()`, never from `os.environ`, so a change applies without a restart.

### Settings and polling
- A value resolves as settings page, then environment, then default.
- Integrations poll through `settings.Poller`. Gate getters with `settings.active(module)`.
- Never return a secret from the API. Mark a secret `bound` if it is sent to the module's address.

### Theme
- Palette comes from the mascot: soot `#0b0908`, tile `#191512`, skull gold `#ffb000`, ember `#ff7a1f`, text `#fbf4ea`
- Gold is download, blue (`--up`) is upload, everywhere. Orange and red mean warning and critical.
- Chart series use `--s1` to `--s8` in order (checked for colour-blind separation). Do not reorder or add to them casually.
- Typeface is Archivo, self-hosted as `app/static/archivo.woff2` (OFL). No external requests for assets.
- Cards use flex wrap so any mix of modules fills each row.
- All colours live in `app/static/style.css` `:root`. Reuse the variables, don't hardcode hex elsewhere.
- Mobile first. Layout must work at 320px. Breakpoints at 700px and 1000px.

### Branding
- Mascot: flaming skull and crossbones. Lives in `assets/icon.svg` (square), `assets/logo.svg` (horizontal lockup with wordmark), `app/static/favicon.svg` (favicon), and inline in `app/static/index.html` topbar.
- Don't change the mascot or wordmark without an explicit request.

## Writing style (docs, comments, commit messages, generated content)

- Australian English (colour, organisation, behaviour, optimise).
- Numerals as numerals: "2 cores", not "two cores".
- Avoid em-dashes and en-dashes. Prefer commas, parentheses, full stops.
- Concise and direct. No filler, no hype, no marketing language.
- Don't invent facts. If something is unknown, state it.

## Project layout

```
brainless-dash/
├── app/
│   ├── main.py              FastAPI routes and static file mount
│   ├── stats.py             host metrics and most integrations
│   ├── arr.py               Radarr releases, search and add for Sonarr and Radarr
│   ├── printer.py           3D printer status from Moonraker
│   ├── settings.py          settings registry, storage and the Poller
│   └── static/              frontend (index.html, style.css, app.js, favicon.svg)
├── assets/                  logo SVGs (icon.svg, logo.svg)
├── Dockerfile
├── docker-compose.yml
├── brainless-dash.xml       Unraid Docker user template
├── requirements.txt
├── README.md
└── CLAUDE.md                this file
```

## Repo

Public GitHub repo: `brainless-git/brainless-dash`. Image is published to Docker Hub as `brainless86/brainless-dash` via GitHub Actions on every push to `main`.

## Out of scope

- Writing to or modifying the Unraid host
- Authentication, user accounts, multi-user features (LAN-only tool)
- Historical metrics or time-series storage (Grafana + Prometheus is the right tool for that)
- Alerting
- Rewriting the frontend in React or any framework
