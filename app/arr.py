"""Radarr releases, plus finding and adding titles in Sonarr and Radarr."""
import json
import logging
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, timedelta

from . import settings

log = logging.getLogger(__name__)

# id: the field that identifies a title before it is in the library.
SERVICES = {
    "sonarr": {"name": "Sonarr", "path": "series", "id": "tvdbId", "term": "tvdb"},
    "radarr": {"name": "Radarr", "path": "movie", "id": "tmdbId", "term": "tmdb"},
}
MONITOR = ("all", "future", "firstSeason", "pilot")   # Sonarr's own names

_conn: dict = {}   # service -> (address, API key), always replaced as a pair


def _configure():
    for service in SERVICES:
        prefix = service.upper()
        _conn[service] = (settings.get(f"{prefix}_URL"), settings.get(f"{prefix}_API_KEY"))


settings.on_change(_configure)


class ArrError(Exception):
    """A message that is safe to show in the browser."""

    def __init__(self, message: str, status: int = 502):
        super().__init__(message)
        self.status = status


def _call(service: str, path: str, params: dict | None = None, body: dict | None = None, timeout: float = 10):
    name = SERVICES[service]["name"]
    if not settings.active(service):
        raise ArrError(f"{name} is not set up.", 404)
    base, key = _conn[service]
    url = f"{base}/api/v3/{path}" + (f"?{urllib.parse.urlencode(params)}" if params else "")
    headers = {"X-Api-Key": key}
    if body is not None:
        headers["Content-Type"] = "application/json"
    try:
        req = urllib.request.Request(url, headers=headers, data=None if body is None else json.dumps(body).encode())
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read())
    except urllib.error.HTTPError as exc:
        log.warning("%s %s failed: %s", name, path, exc)
        if exc.code == 401:
            raise ArrError(f"{name} rejected the API key.") from exc
        raise ArrError(_reason(exc) or f"{name} returned an error ({exc.code}).") from exc
    except (OSError, ValueError) as exc:
        log.warning("%s %s failed: %s", name, path, exc)
        raise ArrError(f"{name} did not respond.") from exc


def _reason(exc: urllib.error.HTTPError) -> str:
    """The first validation message in an error response, if there is one."""
    try:
        data = json.loads(exc.read())
        return str(data[0]["errorMessage"])[:300] if isinstance(data, list) else ""
    except (OSError, ValueError, KeyError, IndexError, TypeError):
        return ""


# ── Artwork ────────────────────────────────────────────────────────────────────
# Goes through the app so API keys never reach the browser.

_ART         = {"poster": "poster-500.jpg", "fanart": "fanart-360.jpg"}
_IMAGE_TYPES = ("image/jpeg", "image/png", "image/gif", "image/webp")
_IMAGE_LIMIT = 5 * 1024 * 1024
_IMAGE_TTL   = 86400
_IMAGE_COUNT = 120
_POSTER_HOSTS = ("image.tmdb.org", "artworks.thetvdb.com")

_lock = threading.Lock()
_images: dict = {}    # URL -> (fetched_at, bytes, content_type)
_posters: dict = {}   # (service, id) -> poster URL from a recent search


def _image(url: str, headers: dict):
    """(bytes, content_type), cached, or None."""
    with _lock:
        hit = _images.get(url)
    if hit and time.time() - hit[0] < _IMAGE_TTL:
        return hit[1], hit[2]
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=5) as resp:
            ctype = resp.headers.get_content_type()
            body  = resp.read(_IMAGE_LIMIT + 1)
    except Exception as exc:
        log.debug("Image %s failed: %s", url, exc)
        return None
    if ctype not in _IMAGE_TYPES or not body or len(body) > _IMAGE_LIMIT:
        return None
    with _lock:
        _images.pop(url, None)
        while len(_images) >= _IMAGE_COUNT:
            _images.pop(next(iter(_images)))
        _images[url] = (time.time(), body, ctype)
    return body, ctype


def library_image(service: str, item_id: int, kind: str):
    """Artwork for a title in the library. Callers check that item_id is on show."""
    if kind not in _ART:
        return None
    base, key = _conn[service]
    return _image(f"{base}/api/v3/mediacover/{item_id}/{_ART[kind]}", {"X-Api-Key": key})


def search_poster(service: str, item_id: int):
    """Poster for a recent search result."""
    with _lock:
        url = _posters.get((service, item_id))
    return _image(url, {"User-Agent": "Brainless-Dash"}) if url and settings.active(service) else None


def _remember_poster(service: str, item_id: int, item: dict) -> bool:
    url = item.get("remotePoster") or next(
        (i.get("remoteUrl") for i in item.get("images") or [] if i.get("coverType") == "poster"), None)
    if not url:
        return False
    parts = urllib.parse.urlsplit(url)
    if parts.scheme != "https" or parts.hostname not in _POSTER_HOSTS:
        return False
    with _lock:
        _posters.pop((service, item_id), None)
        while len(_posters) >= 400:
            _posters.pop(next(iter(_posters)))
        _posters[(service, item_id)] = url.replace("/t/p/original/", "/t/p/w342/")
    return True


# ── Finding and adding ─────────────────────────────────────────────────────────

def search(service: str, term: str) -> dict:
    term = term.strip()
    if not term or len(term) > 200:
        raise ArrError("Enter a title to search for.", 400)
    svc = SERVICES[service]
    results = []
    # The lookup goes out to the internet, so it can be slow.
    for item in _call(service, f"{svc['path']}/lookup", {"term": term}, timeout=30)[:20]:
        item_id = item.get(svc["id"])
        if not item_id:
            continue
        results.append({
            "id":         item_id,
            "title":      item.get("title", ""),
            "year":       item.get("year") or None,
            "overview":   item.get("overview") or "",
            "network":    item.get("network") or "",
            "seasons":    sum(1 for s in item.get("seasons") or [] if s.get("seasonNumber")),
            "runtime":    item.get("runtime") or 0,
            "poster":     _remember_poster(service, item_id, item),
            "in_library": bool(item.get("id")),
        })
    return {"results": results}


def options(service: str) -> dict:
    """Quality profiles and folders to choose from when adding."""
    return {
        "profiles": [{"id": p["id"], "name": p["name"]} for p in _call(service, "qualityprofile")],
        "folders":  [{"path": f["path"], "free": f.get("freeSpace")} for f in _call(service, "rootfolder")],
    }


def add(service: str, payload: dict) -> dict:
    svc = SERVICES[service]
    item_id, profile, folder = payload.get("id"), payload.get("profile"), payload.get("folder")
    monitor, search_now = payload.get("monitor", "all"), payload.get("search", True)
    if type(item_id) is not int or type(search_now) is not bool or monitor not in MONITOR:
        raise ArrError("That request is not valid.", 400)
    choices = options(service)
    if profile not in [p["id"] for p in choices["profiles"]]:
        raise ArrError("Pick a quality profile.", 400)
    if folder not in [f["path"] for f in choices["folders"]]:
        raise ArrError("Pick a folder.", 400)

    # Look the title up again rather than trusting details from the browser.
    found = _call(service, f"{svc['path']}/lookup", {"term": f"{svc['term']}:{item_id}"}, timeout=30)
    item = next((i for i in found if i.get(svc["id"]) == item_id), None)
    if item is None:
        raise ArrError(f"{svc['name']} could not find that title.", 404)
    if item.get("id"):
        raise ArrError(f"{item.get('title')} is already in {svc['name']}.", 409)

    item.update(qualityProfileId=profile, rootFolderPath=folder, monitored=True)
    if service == "sonarr":
        # Sonarr 3 needs a language profile. Sonarr 4 ignores it.
        item.update(seasonFolder=True, languageProfileId=1,
                    addOptions={"monitor": monitor, "searchForMissingEpisodes": search_now})
    else:
        item.update(minimumAvailability="released", addOptions={"searchForMovie": search_now})
    added = _call(service, svc["path"], body=item, timeout=30)
    return {"ok": True, "title": added.get("title") or item.get("title", "")}


# ── Radarr releases (background-polled, non-blocking) ──────────────────────────

RADARR_DAYS = 60
_RELEASES = (("inCinemas", "In cinemas"), ("digitalRelease", "Digital"), ("physicalRelease", "Physical"))
_radarr_result = None


def _fetch_radarr() -> dict:
    today = date.today()
    first, last = today.isoformat(), (today + timedelta(days=RADARR_DAYS)).isoformat()
    try:
        items = _call("radarr", "calendar", {"start": first, "end": last}, timeout=5)
    except ArrError as exc:
        return {"available": False, "movies": [], "error": str(exc)}
    labels = {first: "Today", (today + timedelta(days=1)).isoformat(): "Tomorrow"}
    movies = []
    for item in items:
        dates = [((item.get(key) or "")[:10], label) for key, label in _RELEASES]
        dates = sorted(d for d in dates if first <= d[0] <= last)
        if not dates:
            continue
        day, release = dates[0]
        movies.append({
            "id":         item.get("id"),
            "title":      item.get("title", ""),
            "year":       item.get("year") or None,
            "overview":   item.get("overview") or "",
            "studio":     item.get("studio") or "",
            "runtime":    item.get("runtime") or 0,
            "date":       day,
            "day_label":  labels.get(day) or date.fromisoformat(day).strftime("%A, %d %b"),
            "release":    release,
            "downloaded": bool(item.get("hasFile")),
        })
    movies.sort(key=lambda m: (m["date"], m["title"]))
    return {"available": True, "movies": movies}


def _radarr_poll():
    global _radarr_result
    _radarr_result = _fetch_radarr()


def _radarr_reset():
    global _radarr_result
    _radarr_result = None


def get_radarr():
    return _radarr_result if settings.active("radarr") else None


def get_radarr_image(movie_id: int, kind: str):
    """(bytes, content_type) for a movie in the current releases, else None."""
    data = get_radarr()
    if not data or not any(m["id"] == movie_id for m in data["movies"]):
        return None
    return library_image("radarr", movie_id, kind)


poller = settings.Poller("radarr", _radarr_poll, _radarr_reset, 300)
