"""3D printer status from Klipper, through the Moonraker API. Read-only."""
import json
import logging
import math
import posixpath
import threading
import urllib.error
import urllib.parse
import urllib.request

from . import arr, settings

log = logging.getLogger(__name__)

_POLL_INTERVAL = 5
_OBJECTS = ("webhooks", "print_stats", "virtual_sdcard", "extruder", "heater_bed", "gcode_move", "fan")

_lock   = threading.Lock()
_result = None
_image_url = None          # thumbnail for the print in _result

# Only used on the polling thread.
_meta: tuple = (None, {})  # (file key, metadata)
_last: tuple = (None, None)  # (print state key, last job)


def _configure() -> None:
    global _URL
    # People paste the address from the browser, which ends in /#/ in Fluidd and Mainsail.
    _URL = settings.get("PRINTER_URL").split("#")[0].rstrip("/")


settings.on_change(_configure)


def _get(base: str, path: str) -> dict:
    with urllib.request.urlopen(f"{base}/{path}", timeout=5) as resp:
        result = json.loads(resp.read())["result"]
    if not isinstance(result, dict):
        raise ValueError("unexpected reply")
    return result


def _reason(exc: Exception) -> str:
    """A short message for the card. Moonraker explains its own errors in JSON."""
    if isinstance(exc, urllib.error.HTTPError):
        if exc.code == 401:
            return "Moonraker refused access. Add the dashboard to trusted_clients in moonraker.conf."
        try:
            return str(json.loads(exc.read())["error"]["message"])[:300]
        except (OSError, ValueError, KeyError, TypeError):
            return f"Moonraker returned an error ({exc.code})"
    if isinstance(exc, OSError):
        return "The printer did not respond"
    return "The reply was not from Moonraker"


def _metadata(base: str, filename: str, size: int) -> dict:
    """Slicer details for a file. Kept until another file is loaded."""
    global _meta
    key = (base, filename, size)
    if _meta[0] != key:
        try:
            _meta = (key, _get(base, "server/files/metadata?" + urllib.parse.urlencode({"filename": filename})))
        except (OSError, ValueError, KeyError, TypeError) as exc:
            log.debug("Printer metadata: %s", exc)
            return {}
    return _meta[1]


def _last_job(base: str, key: tuple):
    """The most recent finished print. Fetched again only when the print state changes."""
    global _last
    if _last[0] != key:
        try:
            jobs = _get(base, "server/history/list?limit=1&order=desc")["jobs"]
        except (OSError, ValueError, KeyError, TypeError) as exc:
            log.debug("Printer history: %s", exc)
            return None
        job = jobs[0] if jobs else None
        _last = (key, job and {
            "filename": job.get("filename") or "",
            "status":   job.get("status") or "",
            "ended":    job.get("end_time"),
            "duration": job.get("print_duration") or 0,
        })
    return _last[1]


def _progress(sd: dict, meta: dict) -> float:
    """Percent through the printed part of the file, leaving out the slicer's header and footer."""
    start, end = meta.get("gcode_start_byte"), meta.get("gcode_end_byte")
    pos = sd.get("file_position") or 0
    if start is not None and end and end > start:
        fraction = (pos - start) / (end - start)
    else:
        fraction = sd.get("progress") or 0
    return round(min(max(fraction, 0), 1) * 100, 1)


def _layer(z, meta: dict):
    """(current, total). Worked out from height, because older Klipper does not report layers."""
    height, first = meta.get("layer_height"), meta.get("first_layer_height")
    if not height or z is None:
        return None, None
    first = first or height
    total = meta.get("layer_count")
    if not total and meta.get("object_height"):
        total = math.ceil(round((meta["object_height"] - first) / height, 3)) + 1
    if not total:
        return None, None
    current = math.ceil(round((z - first) / height, 3)) + 1
    return min(max(current, 0), total), total


def _heater(data: dict) -> dict:
    return {"temp": round(data.get("temperature") or 0, 1), "target": round(data.get("target") or 0)}


def _fetch(base: str) -> tuple:
    """(status, thumbnail URL or None)."""
    status = _get(base, "printer/objects/query?" + "&".join(_OBJECTS))["status"]
    hooks, job, sd = status.get("webhooks", {}), status.get("print_stats", {}), status.get("virtual_sdcard", {})
    result = {
        "available": True,
        "state":     job.get("state") or "standby",
        "message":   job.get("message") or "",
        "nozzle":    _heater(status.get("extruder", {})),
        "bed":       _heater(status.get("heater_bed", {})),
    }
    if hooks.get("state", "ready") != "ready":
        # Klipper itself has stopped, so print_stats is out of date.
        return {**result, "state": "starting" if hooks["state"] == "startup" else "error",
                "message": hooks.get("state_message") or ""}, None

    filename = job.get("filename") or ""
    if not filename:
        result["last"] = _last_job(base, (base, result["state"]))
        return result, None

    meta     = _metadata(base, filename, sd.get("file_size") or 0)
    elapsed  = job.get("print_duration") or 0
    complete = result["state"] == "complete"
    progress = 100.0 if complete else _progress(sd, meta)
    result.update(filename=filename, progress_pct=progress, elapsed=int(elapsed),
                  filament_mm=round(job.get("filament_used") or 0),
                  filament_type=(meta.get("filament_type") or "").split(";")[0])

    if result["state"] in ("printing", "paused"):
        remaining = (meta.get("estimated_time") or 0) - elapsed
        if remaining <= 0:   # no slicer estimate, or the print has outlasted it
            remaining = elapsed * (100 - progress) / progress if progress >= 1 else None
        result["remaining"] = None if remaining is None else int(remaining)
        move = status.get("gcode_move", {})
        z = (move.get("gcode_position") or [None] * 3)[2]
        # Before the first extrusion the nozzle height says nothing about layers.
        result["layer"], result["layers"] = _layer(z if elapsed else 0, meta)
        result["speed_pct"] = round((move.get("speed_factor") or 0) * 100)
        if "fan" in status:
            result["fan_pct"] = round((status["fan"].get("speed") or 0) * 100)

    image = None
    thumbs = [t for t in meta.get("thumbnails") or [] if t.get("relative_path")]
    if thumbs:
        best  = max(thumbs, key=lambda t: t.get("width") or 0)
        path  = posixpath.join(posixpath.dirname(filename), best["relative_path"])
        # The version changes when a file is sliced again under the same name.
        version = int(meta.get("modified") or 0)
        image = f"{base}/server/files/gcodes/{urllib.parse.quote(path)}?v={version}"
        result["image"] = f"{version}-{sd.get('file_size') or 0}"
    return result, image


def _poll() -> None:
    global _result, _image_url
    base = _URL
    try:
        result, image = _fetch(base)
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as exc:
        log.debug("Printer poll: %s", exc)
        result, image = {"available": False, "error": _reason(exc)}, None
    if base != _URL:
        return  # the address changed mid-poll, so this is the old printer
    with _lock:
        _result, _image_url = result, image


def _reset() -> None:
    global _result, _image_url, _meta, _last
    _meta, _last = (None, {}), (None, None)
    with _lock:
        _result, _image_url = None, None


def get_printer():
    """Latest printer status, or None if PRINTER_URL is not configured."""
    if not settings.active("printer"):
        return None
    with _lock:
        return _result


def get_printer_image():
    """(bytes, content_type) of the current print's thumbnail, or None."""
    if not settings.active("printer"):
        return None
    with _lock:
        url = _image_url
    return arr._image(url, {}) if url else None


poller = settings.Poller("printer", _poll, _reset, _POLL_INTERVAL)
