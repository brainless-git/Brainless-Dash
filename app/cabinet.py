"""Cabinet temperature / humidity sensor integration."""
import json
import logging
import pathlib
import threading
import time
import urllib.request

from . import settings

log = logging.getLogger(__name__)

_POLL_INTERVAL = 30
_HIST_MAX      = 2880      # 24 h at 30 s/sample
_HIST_FILE     = pathlib.Path("/data/history/cabinet.json")

_RETRIES     = 3           # attempts per poll cycle
_RETRY_DELAY = 2.0         # seconds between retries

_lock      = threading.Lock()
_hist_lock = threading.Lock()
_result    = None
_last_good = None          # last successful reading, returned on transient failure
_history: list = []        # [[epoch, temp_c, humidity], ...]


def _configure() -> None:
    global _CABINET_URL
    _CABINET_URL = settings.get("CABINET_TEMP_URL")


settings.on_change(_configure)


def _load_history() -> None:
    try:
        if _HIST_FILE.exists():
            raw = json.loads(_HIST_FILE.read_text())
            cutoff = time.time() - 86400
            with _hist_lock:
                _history.extend(
                    r for r in raw
                    if isinstance(r, list) and len(r) >= 3 and r[0] > cutoff
                )
            log.info("Cabinet: loaded %d history points", len(_history))
    except Exception as exc:
        log.warning("Cabinet history load: %s", exc)


def _save_history() -> None:
    try:
        _HIST_FILE.parent.mkdir(parents=True, exist_ok=True)
        tmp = _HIST_FILE.with_suffix(".tmp")
        with _hist_lock:
            snapshot = list(_history)
        tmp.write_text(json.dumps(snapshot))
        tmp.chmod(0o600)
        tmp.replace(_HIST_FILE)
    except Exception as exc:
        log.warning("Cabinet history save: %s", exc)


def _record(temp_c: float, humidity: float) -> None:
    """Append a reading and trim to 24 h. Called on every successful poll."""
    now = time.time()
    cutoff = now - 86400
    with _hist_lock:
        _history.append([int(now), round(temp_c, 2), round(humidity, 2)])
        while _history and _history[0][0] < cutoff:
            _history.pop(0)
        if len(_history) > _HIST_MAX:
            del _history[:-_HIST_MAX]
    log.debug("Cabinet: history now %d points", len(_history))
    _save_history()


def _fetch_once() -> dict:
    req = urllib.request.Request(_CABINET_URL, headers={"Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=5) as resp:
        data = json.loads(resp.read())
    # A wrong address can still answer with JSON. Without this check it would be
    # charted as a real reading of 0 °C.
    if not isinstance(data, dict) or data.get("temperature_c") is None:
        raise ValueError("the reply has no temperature_c value")
    return {
        "available":     True,
        "temperature_c": float(data["temperature_c"]),
        "humidity":      float(data.get("humidity") or 0),
    }


def _fetch() -> dict:
    """Attempt up to _RETRIES times with a short delay, return last good on persistent failure."""
    global _last_good
    last_exc = ""
    for attempt in range(_RETRIES):
        try:
            result = _fetch_once()
            _last_good = result
            return result
        except Exception as exc:
            last_exc = str(exc)
            log.debug("Cabinet sensor attempt %d/%d: %s", attempt + 1, _RETRIES, exc)
            if attempt < _RETRIES - 1:
                time.sleep(_RETRY_DELAY)
    if _last_good:
        log.debug("Cabinet sensor: using last good reading after %d failed attempts", _RETRIES)
        return {**_last_good, "stale": True}
    return {"available": False, "error": last_exc}


def _poll() -> None:
    global _result
    url = _CABINET_URL
    result = _fetch()
    if url != _CABINET_URL:
        return  # the address changed mid-poll, so this is the old sensor
    if result.get("available"):
        _record(result["temperature_c"], result["humidity"])
    with _lock:
        _result = result


def _reset() -> None:
    global _result, _last_good
    _last_good = None
    with _lock:
        _result = None


def get_cabinet():
    """Return latest sensor data, or None if CABINET_TEMP_URL is not configured."""
    if not settings.active("cabinet"):
        return None
    with _lock:
        return _result


def get_cabinet_history():
    """Return 24-hour temperature and humidity history, or None if not configured."""
    if not settings.active("cabinet"):
        return None
    with _hist_lock:
        points = list(_history)
    return {
        "temp":     [[r[0], r[1]] for r in points],
        "humidity": [[r[0], r[2]] for r in points],
    }


_load_history()
poller = settings.Poller("cabinet", _poll, _reset, _POLL_INTERVAL)
