"""Runtime settings: which modules are on, and how each one connects.

Every value resolves in this order: saved on the settings page, then the
container environment variable, then the built-in default. Only values changed on
the page are written to disk, so untouched ones keep following the container.
"""
import json
import logging
import os
import re
import threading
import urllib.parse
from pathlib import Path

log = logging.getLogger(__name__)

_FILE = Path("/data/config/settings.json")
_lock = threading.RLock()
_store: dict = {"enabled": {}, "values": {}}
_listeners: list = []   # called after every change


def _f(key, label, kind="text", default="", **extra) -> dict:
    return {"key": key, "label": label, "type": kind, "default": default, **extra}


# kind: text | url | host | port | number | secret | choice
# bound: the secret is sent to the module's address, so changing the address
#        requires entering it again (see update()).
MODULES: dict = {
    "general": {"title": "Refresh", "fields": [
        _f("REFRESH_MS", "Refresh interval (ms)", "number", "2000", min=500, max=60000),
    ]},
    "resources": {"title": "CPU & Memory", "fields": []},
    "temps":     {"title": "Temperatures", "fields": []},
    "storage":   {"title": "Storage", "fields": []},
    "network":   {"title": "Network", "fields": []},
    "cabinet": {"title": "Cabinet sensor", "needs": ["CABINET_TEMP_URL"], "fields": [
        _f("CABINET_TEMP_URL", "Sensor IP or address", "url", path="/api", hint="10.0.0.20",
           help="An IP on its own becomes http://IP/api. The sensor must return JSON with temperature_c and humidity."),
    ]},
    "printer": {"title": "3D printer", "needs": ["PRINTER_URL"], "fields": [
        _f("PRINTER_URL", "Printer address", "url", hint="10.0.0.30",
           help="The address you open Fluidd or Mainsail on. Add :7125 to reach Moonraker directly."),
    ]},
    "plex": {"title": "Plex", "needs": ["PLEX_TOKEN"], "fields": [
        _f("PLEX_URL", "Address", "url", "http://localhost:32400"),
        _f("PLEX_TOKEN", "Token", "secret", bound=True),
    ]},
    "sonarr": {"title": "Sonarr", "needs": ["SONARR_API_KEY"], "fields": [
        _f("SONARR_URL", "Address", "url", "http://localhost:8989"),
        _f("SONARR_API_KEY", "API key", "secret", bound=True),
    ]},
    "radarr": {"title": "Radarr", "needs": ["RADARR_API_KEY"], "fields": [
        _f("RADARR_URL", "Address", "url", "http://localhost:7878"),
        _f("RADARR_API_KEY", "API key", "secret", bound=True),
    ]},
    "sabnzbd": {"title": "SABnzbd", "needs": ["SABNZBD_API_KEY"], "fields": [
        _f("SABNZBD_URL", "Address", "url", "http://localhost:8080"),
        _f("SABNZBD_API_KEY", "API key", "secret", bound=True),
    ]},
    "qbittorrent": {"title": "qBittorrent", "needs": ["QB_API_KEY|QB_PASSWORD"], "fields": [
        _f("QB_URL", "Address", "url", "http://localhost:8080"),
        _f("QB_API_KEY", "API key", "secret", bound=True, help="qBittorrent 5.0 or later. Used instead of the username and password."),
        _f("QB_USERNAME", "Username", "text", "admin"),
        _f("QB_PASSWORD", "Password", "secret", bound=True),
    ]},
    "minecraft": {"title": "Minecraft", "needs": ["MC_HOST"], "fields": [
        _f("MC_HOST", "Server hostname or IP", "host"),
        _f("MC_PORT", "Port", "port", "25565"),
        _f("MC_DATA_DIR", "Data folder", "text", help="Path inside the container, for example /mnt/user/appdata/minecraft. Shows operators, gamemode and mods."),
        _f("MC_RCON_PORT", "RCON port", "port", "25575"),
        _f("MC_RCON_PASSWORD", "RCON password", "secret", bound=True, help="Enables the Op and Deop buttons."),
    ]},
    "unifi": {"title": "UniFi", "needs": ["UNIFI_URL", "UNIFI_USERNAME"], "fields": [
        _f("UNIFI_URL", "Controller address", "url", scheme="https", hint="https://192.168.1.1"),
        _f("UNIFI_USERNAME", "Username"),
        _f("UNIFI_PASSWORD", "Password", "secret", bound=True),
        _f("UNIFI_SITE", "Site", "text", "default"),
        _f("UNIFI_VERIFY_SSL", "Check the SSL certificate", "choice", "true", options=[["true", "Yes"], ["false", "No (self-signed)"]]),
        _f("UNIFI_SNMP_COMMUNITY", "SNMP community", "secret", help="Adds per-port traffic. SNMP must be on in UniFi."),
        _f("UNIFI_SNMP_PORT", "SNMP port", "port", "161"),
    ]},
    "spotify": {"title": "Spotify", "needs": ["SPOTIFY_CLIENT_ID"], "fields": [
        _f("SPOTIFY_CLIENT_ID", "Client ID", help="Changing this signs the dashboard out of Spotify."),
        _f("SPOTIFY_CLIENT_SECRET", "Client secret", "secret"),
        _f("SPOTIFY_REDIRECT_URI", "Redirect URI", "url", help="Leave empty to use the address you open the dashboard on."),
    ]},
    "weather": {"title": "Weather", "fields": [
        _f("WEATHER_UNITS", "Units", "choice", "metric", options=[["metric", "Metric (°C, km/h)"], ["imperial", "Imperial (°F, mph)"]]),
    ]},
}
_FIELDS = {f["key"]: f for m in MODULES.values() for f in m["fields"]}


class SettingsError(ValueError):
    """A value was rejected. field names the input at fault, if there is one."""

    def __init__(self, message: str, field: str | None = None):
        super().__init__(message)
        self.field = field


# ── Reading ────────────────────────────────────────────────────────────────────

def load() -> None:
    """Read saved settings. A damaged file is set aside, never silently overwritten."""
    try:
        data = json.loads(_FILE.read_text())
        enabled = {k: v for k, v in data["enabled"].items() if k in MODULES and isinstance(v, bool)}
        values  = {k: v for k, v in data["values"].items() if k in _FIELDS and isinstance(v, str)}
    except FileNotFoundError:
        return
    except OSError as exc:
        log.warning("settings: cannot read %s: %s", _FILE, exc)
        return
    except (ValueError, KeyError, TypeError, AttributeError) as exc:
        log.warning("settings: %s is damaged, using container settings: %s", _FILE, exc)
        try:
            _FILE.replace(_FILE.with_suffix(".bad"))
        except OSError:
            pass
        return
    with _lock:
        _store["enabled"], _store["values"] = enabled, values


def _inherited(key: str) -> str:
    """Value without the settings page: environment, then built-in default."""
    return os.environ.get(key) or _FIELDS[key]["default"]


def get(key: str) -> str:
    with _lock:
        value = _store["values"].get(key)
    value = _inherited(key) if value is None else value
    return value.rstrip("/") if _FIELDS[key]["type"] == "url" else value


def get_int(key: str) -> int:
    try:
        return int(get(key))
    except ValueError:
        log.warning("settings: %s is not a number, using %s", key, _FIELDS[key]["default"])
        return int(_FIELDS[key]["default"])


def enabled(module: str) -> bool:
    with _lock:
        return _store["enabled"].get(module, True)


def _ready(module: str) -> bool:
    return all(any(get(k) for k in need.split("|")) for need in MODULES[module].get("needs", []))


def active(module: str) -> bool:
    """True when a module is switched on and has what it needs to run."""
    return enabled(module) and _ready(module)


def enabled_map() -> dict:
    return {m: enabled(m) for m in MODULES if m != "general"}


# ── Writing ────────────────────────────────────────────────────────────────────

def on_change(callback) -> None:
    """Run callback now and again after every settings change."""
    _listeners.append(callback)
    callback()


def _clean(field: dict, value) -> str:
    if not isinstance(value, (str, int)) or isinstance(value, bool):
        raise SettingsError("Enter a text value.", field["key"])
    value, kind, key = str(value).strip(), field["type"], field["key"]
    if len(value) > 500 or any(ord(c) < 32 for c in value):
        raise SettingsError("That value is too long or has unsupported characters.", key)
    if not value:
        return ""
    if kind == "url":
        if "://" not in value:
            value = f"{field.get('scheme', 'http')}://{value}"
        try:
            parts = urllib.parse.urlsplit(value)
            ok = parts.scheme in ("http", "https") and parts.hostname and not re.search(r"\s", value)
            parts.port  # raises ValueError when out of range
        except ValueError:
            ok = False
        if not ok:
            raise SettingsError("Enter an IP address or an http:// or https:// address.", key)
        if field.get("path") and parts.path in ("", "/") and not parts.query:
            value = f"{parts.scheme}://{parts.netloc}{field['path']}"
        return value.rstrip("/")
    if kind == "host" and not re.fullmatch(r"[A-Za-z0-9._:-]+", value):
        raise SettingsError("Enter a hostname or IP address only, without http:// or a path.", key)
    if kind in ("port", "number"):
        lo, hi = (1, 65535) if kind == "port" else (field["min"], field["max"])
        if not re.fullmatch(r"[0-9]{1,6}", value) or not lo <= int(value) <= hi:
            raise SettingsError(f"Enter a whole number from {lo} to {hi}.", key)
        return str(int(value))
    if kind == "choice" and value not in [o[0] for o in field["options"]]:
        raise SettingsError("Pick one of the listed options.", key)
    return value


def _save(store: dict) -> None:
    _FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp = _FILE.with_suffix(".tmp")
    # Created owner-only from the start, because it holds API keys and passwords.
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as fh:
        json.dump(store, fh, indent=2)
    tmp.replace(_FILE)


def update(module: str, payload: dict) -> None:
    """Validate, save, then apply one module's settings.

    values maps a key to its new text, or to None to go back to the container
    value. Secrets that are left out stay as they are.
    """
    if module not in MODULES:
        raise SettingsError("Unknown module.")
    fields = {f["key"]: f for f in MODULES[module]["fields"]}
    values = payload.get("values") or {}
    if not isinstance(values, dict) or not set(values) <= set(fields):
        raise SettingsError("Unknown setting.")

    with _lock:
        new = {"enabled": dict(_store["enabled"]), "values": dict(_store["values"])}
        if "enabled" in payload and module != "general":
            if not isinstance(payload["enabled"], bool):
                raise SettingsError("enabled must be true or false.")
            new["enabled"][module] = payload["enabled"]

        moved = False
        for key, raw in values.items():
            before = get(key)
            value = None if raw is None else _clean(fields[key], raw)
            if value is None or value == _inherited(key):
                new["values"].pop(key, None)
                value = _inherited(key)
            else:
                new["values"][key] = value
            if fields[key]["type"] in ("url", "host") and value.rstrip("/") != before:
                moved = True

        # Without this, anyone who can open the page could point a module at their
        # own machine and have the dashboard send them the saved key.
        if moved:
            for f in fields.values():
                if f.get("bound") and get(f["key"]) and f["key"] not in values:
                    raise SettingsError("Enter this again to change the address.", f["key"])

        try:
            _save(new)
        except OSError as exc:
            log.warning("settings: cannot write %s: %s", _FILE, exc)
            raise SettingsError("Could not save. Check that the /data volume is mounted and writable.") from exc
        _store.update(new)

    for callback in _listeners:
        callback()


def describe(status) -> dict:
    """Everything the settings page needs. Secret values are never included."""
    modules = []
    for mid, m in MODULES.items():
        fields = []
        for f in m["fields"]:
            with _lock:
                saved = f["key"] in _store["values"]
            info = {k: v for k, v in f.items() if k not in ("bound", "path", "scheme")}
            info["saved"] = saved
            info["container"] = bool(os.environ.get(f["key"]))
            if f["type"] == "secret":
                info["set"] = bool(get(f["key"]))
            else:
                info["value"] = get(f["key"])
            fields.append(info)
        modules.append({"id": mid, "title": m["title"], "enabled": enabled(mid),
                        "fields": fields, "status": status(mid)})
    return {"modules": modules}


# ── Background polling ─────────────────────────────────────────────────────────

class Poller:
    """Runs step() on an interval while its module is active.

    A settings change wakes it at once. reset() then drops state from the old
    settings, and always runs on the polling thread so it cannot race step().
    """

    def __init__(self, module: str, step, reset, interval: float, ready=None):
        self._module, self._step, self._reset = module, step, reset
        self._interval, self._ready = interval, ready
        self._changed = threading.Event()
        self._seen = self._config()
        on_change(self._check)
        threading.Thread(target=self._run, daemon=True, name=f"{module}-poller").start()

    def _config(self) -> tuple:
        return (enabled(self._module), *(get(f["key"]) for f in MODULES[self._module]["fields"]))

    def _check(self) -> None:
        now = self._config()
        if now != self._seen:
            self._seen = now
            self._changed.set()

    @property
    def pending(self) -> bool:
        return self._changed.is_set()

    def _run(self) -> None:
        while True:
            if self._changed.is_set():
                self._changed.clear()
                self._reset()
            if active(self._module) and (self._ready is None or self._ready()):
                try:
                    self._step()
                except Exception as exc:
                    log.warning("%s poll error: %s", self._module, exc)
            self._changed.wait(self._interval)


load()
