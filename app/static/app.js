/* Brainless-Dash frontend */
(() => {
  let REFRESH_MS = 2000;

  const $ = (id) => document.getElementById(id);

  function fmtMs(ms) {
    const s = Math.floor((ms || 0) / 1000);
    const m = Math.floor(s / 60);
    return m + ':' + String(s % 60).padStart(2, '0');
  }

  function fmtBytes(n) {
    if (n === null || n === undefined || isNaN(n)) return '--';
    const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    let i = 0, v = Number(n);
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return v.toFixed(v < 10 && i > 0 ? 2 : v < 100 ? 1 : 0) + ' ' + units[i];
  }

  function fmtRate(bps) { return fmtBytes(bps) + '/s'; }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function fmtUptime(secs) {
    const d = Math.floor(secs / 86400);
    const h = Math.floor((secs % 86400) / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const parts = [];
    if (d) parts.push(d + 'd');
    if (h || d) parts.push(h + 'h');
    parts.push(m + 'm');
    return parts.join(' ');
  }

  function barClass(pct) {
    return pct >= 90 ? 'crit' : pct >= 75 ? 'warn' : '';
  }

  function tempClass(t, high, crit) {
    if (crit && t >= crit) return 'crit';
    if (high && t >= high) return 'warn';
    return t >= 80 ? 'crit' : t >= 65 ? 'warn' : '';
  }

  // ── DOM helpers ──────────────────────────────────────────────────────────────

  // Only touch the DOM when the markup changed. Keeps animations, focus and
  // hover state alive between polls. Returns true when the content was rebuilt.
  function setHTML(el, html) {
    if (!el || el._html === html) return false;
    const active = document.activeElement;
    const focusId = active && active.id && el.contains(active) ? active.id : null;
    el.innerHTML = html;
    el._html = html;
    if (focusId && $(focusId)) $(focusId).focus({ preventScroll: true });
    return true;
  }

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  const _svg = (body, cls) => '<svg class="' + (cls || 'ico') + '" viewBox="0 0 24 24" aria-hidden="true">' + body + '</svg>';
  const ICONS = {
    all:       '<rect x="3" y="3" width="8" height="11" rx="2"/><rect x="13" y="3" width="8" height="6" rx="2"/><rect x="3" y="16" width="8" height="5" rx="2"/><rect x="13" y="11" width="8" height="10" rx="2"/>',
    server:    '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01M11 7.5h6M11 16.5h6"/>',
    downloads: '<path d="M12 3v12M7 10.5l5 5 5-5M4 20h16"/>',
    media:     '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9l5 3-5 3z"/>',
    home:      '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
    fan:       '<path d="M12 12c-1-4 0-8 3-8s4 4-3 8zM12 12c4-1 8 0 8 3s-4 4-8-3zM12 12c1 4 0 8-3 8s-4-4 3-8zM12 12c-4 1-8 0-8-3s4-4 8 3z"/>',
    wifi:      '<path d="M3 9.500a13 13 0 0 1 18 0M6.500 13.500a8 8 0 0 1 11 0M12 18h.01"/>',
    wired:     '<rect x="4" y="4" width="16" height="12" rx="2"/><path d="M8 16v4M12 16v4M16 16v4"/>',
    phone:     '<rect x="7" y="2.500" width="10" height="19" rx="2.500"/><path d="M11 18.500h2"/>',
    computer:  '<rect x="4" y="5" width="16" height="10" rx="1.500"/><path d="M2 19h20"/>',
    speaker:   '<rect x="6" y="2.500" width="12" height="19" rx="2.500"/><circle cx="12" cy="14.500" r="3.200"/><path d="M12 7h.01"/>',
    tv:        '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8"/>',
    car:       '<path d="M4 16v-3l2-6h12l2 6v3zM4 16v3M20 16v3M7.500 13h.01M16.500 13h.01"/>',
    game:      '<rect x="2.500" y="7" width="19" height="11" rx="5"/><path d="M8 10.500v4M6 12.500h4M16 12.500h.01"/>',
    music:     '<path d="M9 18V5l10-2v13"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="16" r="2.500"/>',
    gear:      '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>',
    chevron:   '<path d="M6 9l6 6 6-6"/>',
    alert:     '<path d="M12 8v5M12 16.500h.01"/><circle cx="12" cy="12" r="9"/>',
    check:     '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
    lock:      '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    unlock:    '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.500-2"/>',
    grip:      '<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"/>',
  };
  const icon = (name, cls) => _svg(ICONS[name] || '', cls);

  // ── Live history (kept in the browser, one frame per poll) ───────────────────

  const LIVE_MAX = 60;
  const tempHistory = []; // [epoch, {label: temp}]
  const netHistory  = []; // [epoch, recv, sent]
  const cpuHistory  = []; // [epoch, percent]

  function pushFrame(list, frame) {
    list.push(frame);
    if (list.length > LIVE_MAX) list.shift();
  }
  const nowSecs = () => Date.now() / 1000;
  const pushTempHistory = (sensors) => {
    const temps = {};
    sensors.forEach(s => { temps[s.label] = s.current; });
    pushFrame(tempHistory, [nowSecs(), temps]);
  };
  const pushNetHistory = (n) => pushFrame(netHistory, [nowSecs(), n.rate_recv_bps, n.rate_sent_bps]);

  // Server-side history is sampled once a minute, so refetching it on every
  // poll is wasted work. Returns the cached copy and calls onFresh on update.
  const _histCache = {};
  const HIST_TTL_MS = 60000;
  function getHistory(url, onFresh) {
    const c = _histCache[url] || (_histCache[url] = { at: 0, data: null });
    if (Date.now() - c.at > HIST_TTL_MS) {
      c.at = Date.now();
      fetch(url, { cache: 'no-store' })
        .then(r => r.ok ? r.json() : null)
        .then(data => { if (data) { c.data = data; onFresh(); } })
        .catch(() => {});
    }
    return c.data;
  }

  // ── Charts ───────────────────────────────────────────────────────────────────

  // Fixed order, validated for colour-blind separation on the card surface.
  const SERIES_VARS = ['--s1', '--s2', '--s3', '--s4', '--s5', '--s6', '--s7', '--s8'];
  const _charts = new Map(); // canvas id -> spec
  let _chartHover = null;    // {id, x} with x from 0 to 1

  // Size the backing store to the device pixel ratio so lines stay sharp.
  function prepCanvas(canvas) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return null;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    return { ctx, w, h };
  }

  function fmtClock(epoch, span) {
    const d = new Date(epoch * 1000);
    if (span > 86400 * 1.5) return d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
    return d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', second: span < 600 ? '2-digit' : undefined });
  }

  function niceStep(range, ticks) {
    const raw = range / ticks || 1;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / mag;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
  }

  // Trace points as a path, breaking nothing: nulls are filtered beforehand.
  function tracePath(ctx, pts, toX, toY) {
    ctx.beginPath();
    pts.forEach((p, i) => { if (i) ctx.lineTo(toX(p[0]), toY(p[1])); else ctx.moveTo(toX(p[0]), toY(p[1])); });
  }

  // spec: { series: [{ label, color, points: [[epoch, value]] }], fmt, zero, max, area }
  function drawChart(id) {
    const canvas = $(id), spec = _charts.get(id);
    if (!canvas || !spec) return;
    const series = spec.series
      .map(s => ({ ...s, points: s.points.filter(p => p[1] !== null && p[1] !== undefined) }))
      .filter(s => s.points.length > 1);
    const c = prepCanvas(canvas);
    if (!c || !series.length) return;
    const { ctx, w, h } = c;

    const all = series.flatMap(s => s.points);
    let lo = Infinity, hi = -Infinity, t0 = Infinity, t1 = -Infinity;
    all.forEach(([t, v]) => { lo = Math.min(lo, v); hi = Math.max(hi, v); t0 = Math.min(t0, t); t1 = Math.max(t1, t); });
    const pad = (hi - lo) * 0.12 || 1;
    lo = spec.zero ? 0 : Math.max(0, lo - pad);
    hi = Math.max(hi + pad, spec.max || 0);
    // Byte scales read better on powers of 1024.
    const unit = spec.bytes ? Math.pow(1024, Math.max(0, Math.floor(Math.log(hi || 1) / Math.log(1024)))) : 1;
    let step = niceStep((hi - lo) / unit, 3) * unit;
    if (spec.whole) step = Math.max(1, step);

    const font = '500 12px ' + cssVar('--font');
    ctx.font = font;
    const ticks = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
    const left = Math.ceil(Math.max(...ticks.map(v => ctx.measureText(spec.fmt(v)).width))) + 10;
    const top = 8, bottom = h - 24, right = w - 6;
    const toX = t => left + ((t - t0) / (t1 - t0 || 1)) * (right - left);
    const toY = v => bottom - ((v - lo) / (hi - lo || 1)) * (bottom - top);

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ticks.forEach(v => {
      const y = Math.round(toY(v)) + 0.5;
      ctx.strokeStyle = cssVar('--grid');
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
      ctx.fillStyle = cssVar('--ink-3');
      ctx.fillText(spec.fmt(v), left - 8, y);
    });
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillText(fmtClock(t0, t1 - t0), left, h - 5);
    ctx.textAlign = 'right';
    ctx.fillText('now', right, h - 5);

    series.forEach(s => {
      const colour = cssVar(s.color);
      if (series.length === 1) {
        tracePath(ctx, s.points, toX, toY);
        ctx.lineTo(toX(s.points[s.points.length - 1][0]), bottom);
        ctx.lineTo(toX(s.points[0][0]), bottom);
        ctx.closePath();
        ctx.globalAlpha = 0.18;
        ctx.fillStyle = colour;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      tracePath(ctx, s.points, toX, toY);
      ctx.strokeStyle = colour;
      ctx.lineWidth = 2;
      ctx.stroke();
    });

    if (_chartHover && _chartHover.id === id) {
      const t = t0 + Math.max(0, Math.min(1, (_chartHover.x * w - left) / (right - left))) * (t1 - t0);
      const near = series.map(s => ({ s, p: s.points.reduce((a, b) => Math.abs(b[0] - t) < Math.abs(a[0] - t) ? b : a) }));
      const x = toX(near[0].p[0]);
      ctx.strokeStyle = cssVar('--ink-3');
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke();
      near.forEach(({ s, p }) => {
        ctx.beginPath(); ctx.arc(toX(p[0]), toY(p[1]), 4.5, 0, 7);
        ctx.fillStyle = cssVar(s.color); ctx.fill();
        ctx.strokeStyle = cssVar('--tile'); ctx.lineWidth = 2; ctx.stroke();
      });
      const rows = near.map(({ s, p }) => [(series.length > 1 ? s.label + '  ' : '') + spec.fmt(p[1]), s.color]);
      const head = fmtClock(near[0].p[0], Math.min(t1 - t0, 86400)) +
        (t1 - t0 > 86400 * 1.5 ? ', ' + fmtClock(near[0].p[0], t1 - t0) : '');
      const bw = Math.max(ctx.measureText(head).width, ...rows.map(r => ctx.measureText(r[0]).width + 14)) + 20;
      const bh = 26 + rows.length * 17;
      const bx = x + bw + 12 > w ? Math.max(0, x - bw - 12) : x + 12;
      ctx.fillStyle = cssVar('--tile-2');
      ctx.beginPath(); ctx.roundRect(bx, top, bw, bh, 8); ctx.fill();
      ctx.textAlign = 'left';
      ctx.fillStyle = cssVar('--ink-2');
      ctx.fillText(head, bx + 10, top + 17);
      rows.forEach(([text, colour], i) => {
        const y = top + 34 + i * 17;
        ctx.fillStyle = cssVar(colour);
        ctx.fillRect(bx + 10, y - 8, 8, 8);
        ctx.fillStyle = cssVar('--ink');
        ctx.fillText(text, bx + 24, y);
      });
    }

    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', series.map(s => {
      const v = s.points.map(p => p[1]);
      return s.label + ': latest ' + spec.fmt(v[v.length - 1]) + ', low ' + spec.fmt(Math.min(...v)) + ', high ' + spec.fmt(Math.max(...v));
    }).join('. '));
  }

  function mountChart(id, spec) {
    const canvas = $(id);
    if (!canvas) return;
    _charts.set(id, spec);
    if (!canvas._wired) {
      canvas._wired = true;
      const track = (e) => {
        const r = canvas.getBoundingClientRect();
        _chartHover = { id, x: (e.clientX - r.left) / r.width };
        drawChart(id);
      };
      canvas.addEventListener('pointerdown', track);
      canvas.addEventListener('pointermove', track);
      canvas.addEventListener('pointerleave', () => { _chartHover = null; drawChart(id); });
    }
    drawChart(id);
  }

  function chartSection(title, id, legend, tall) {
    return '<div class="detail-section"><h3>' + title + '</h3>' +
      '<canvas id="' + id + '" class="chart' + (tall ? ' tall' : '') + '"></canvas>' + (legend || '') + '</div>';
  }

  function legendHtml(items) {
    return '<div class="legend">' + items.map(([label, colour, value, cls]) =>
      '<span class="legend-item"><i style="background:var(' + colour + ')"></i>' + esc(label) +
      (value ? ' <b class="' + (cls || '') + '">' + value + '</b>' : '') + '</span>').join('') + '</div>';
  }

  // Hero backdrop: the last day of CPU load as one solid shape.
  function drawHero() {
    const canvas = $('hero-canvas');
    const hist = getHistory('/api/history/system', drawHero);
    let pts = ((hist && hist.cpu) || []).filter(p => p[1] !== null);
    const day = pts.filter(p => p[0] > nowSecs() - 86400);
    if (day.length >= 12) pts = day;
    if (pts.length < 12) pts = cpuHistory;
    const c = prepCanvas(canvas);
    if (!c || pts.length < 2) { $('hero-span').textContent = ''; return; }
    const { ctx, w, h } = c;
    const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
    // Scale to the peak, never below 40%, so an idle server still reads as idle.
    const top = Math.max(40, ...pts.map(p => p[1])) * 1.05;
    const toX = t => ((t - t0) / (t1 - t0 || 1)) * w;
    const toY = v => h - (v / top) * h * 0.62;
    tracePath(ctx, pts, toX, toY);
    ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
    ctx.fillStyle = getComputedStyle(canvas).color;
    ctx.fill();
    const mins = Math.round((t1 - t0) / 60);
    $('hero-span').textContent = 'CPU over the last ' + (mins >= 2880 ? Math.round(mins / 1440) + ' days'
      : mins >= 90 ? Math.round(mins / 60) + ' hours' : mins >= 2 ? mins + ' minutes' : 'few moments');
  }

  // Network card: download rises above the midline, upload hangs below it.
  function drawNetCard() {
    const c = prepCanvas($('net-canvas'));
    if (!c || netHistory.length < 2) return;
    const { ctx, w, h } = c;
    const max = Math.max(1024, ...netHistory.map(f => Math.max(f[1], f[2]))) * 1.08;
    const mid = h / 2;
    const x = i => (i / (netHistory.length - 1)) * w;
    [[1, -1, '--down'], [2, 1, '--up']].forEach(([key, dir, colour]) => {
      ctx.beginPath();
      ctx.moveTo(x(0), mid + dir);
      netHistory.forEach((f, i) => ctx.lineTo(x(i), mid + dir + dir * (f[key] / max) * (mid - 2)));
      ctx.lineTo(w, mid + dir);
      ctx.closePath();
      ctx.fillStyle = cssVar(colour);
      ctx.fill();
    });
  }

  function redrawAll() {
    if (currentModule) _charts.forEach((_, id) => drawChart(id));
    else { drawHero(); drawNetCard(); }
  }

  function fmtGameTime(seconds) {
    if (seconds < 60) return '< 1m';
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    if (h === 0) return m + 'm';
    return m > 0 ? h + 'h ' + m + 'm' : h + 'h';
  }

  // ── Spotify ──────────────────────────────────────────────────────────────────

  // Local progress interpolation — updated on every poll
  let _spLastPoll = 0;
  let _spProgressMs = 0;
  let _spDurationMs = 0;
  let _spPlaying = false;
  let _spProgressTimer = null;

  function _paintSpProgress() {
    if (!_spDurationMs) return;
    const pos = Math.min(_spProgressMs + (_spPlaying ? Date.now() - _spLastPoll : 0), _spDurationMs);
    const pct = ((pos / _spDurationMs) * 100).toFixed(1) + '%';
    ['spotify-bar', 'sp-det-bar'].forEach(id => { if ($(id)) $(id).style.width = pct; });
    ['spotify-pos', 'sp-det-pos'].forEach(id => { if ($(id)) $(id).textContent = fmtMs(pos); });
  }

  function _startSpProgressTimer() {
    if (!_spProgressTimer) _spProgressTimer = setInterval(_paintSpProgress, 500);
  }

  async function _spotifyControl(action, params) {
    try {
      const r = await fetch('/api/spotify/' + action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params || {}),
      });
      if (r.ok) setTimeout(() => { if (currentModule === 'spotify') renderDetail(); else tick(); }, 300);
    } catch (e) {
      console.error('Spotify control failed:', e);
    }
  }

  function _setSpotifyBackdrop(url) {
    const bg = $('spotify-bg');
    if (bg._url === url) return;
    bg._url = url;
    bg.style.backgroundImage = url ? 'url(' + JSON.stringify(url) + ')' : '';
  }

  function renderSpotify(sp) {
    const card = $('card-spotify');
    if (!sp || !sp.configured) {
      card.style.display = 'none';
      return;
    }
    card.style.display = '';
    _setSpotifyBackdrop(sp.authorized && sp.active ? sp.art_url || '' : '');

    if (!sp.authorized) {
      $('spotify-meta').textContent = 'not authorised';
      const uriNote = sp.redirect_uri
        ? '<p class="spotify-auth-uri">Add this Redirect URI in your ' +
            '<a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener">Spotify app settings</a>:' +
            '<br><code>' + esc(sp.redirect_uri) + '</code></p>'
        : '';
      setHTML($('spotify-body'),
        '<div class="spotify-auth">' +
          '<p>Authorise Brainless-Dash to read and control Spotify playback.</p>' +
          uriNote +
          '<a href="/api/spotify/auth" class="spotify-auth-btn">Connect Spotify</a>' +
        '</div>');
      return;
    }

    if (!sp.active) {
      $('spotify-meta').textContent = sp.device_name || 'idle';
      setHTML($('spotify-body'), '<div class="spotify-idle">No active playback</div>');
      _spPlaying = false;
      return;
    }

    // Update local progress interpolation
    _spLastPoll    = Date.now();
    _spProgressMs  = sp.progress_ms || 0;
    _spDurationMs  = sp.duration_ms || 0;
    _spPlaying     = sp.is_playing;
    _startSpProgressTimer();

    $('spotify-meta').textContent = sp.device_name || '';

    const artHtml = sp.art_url
      ? '<img class="spotify-art" src="' + esc(sp.art_url) + '" alt="">'
      : '<div class="spotify-art spotify-art-empty"></div>';

    const shuffleCls = sp.shuffle ? ' active' : '';
    const repeatCls  = sp.repeat !== 'off' ? ' active' : '';
    const repeatTitle = sp.repeat === 'track' ? 'Repeat: track' : sp.repeat === 'context' ? 'Repeat: playlist' : 'Repeat: off';

    const volHtml = sp.volume != null
      ? '<label class="spotify-vol">' +
          '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02z"/></svg>' +
          '<input type="range" class="spotify-vol-range" min="0" max="100" value="' + sp.volume + '" aria-label="Volume">' +
        '</label>'
      : '';

    const rebuilt = setHTML($('spotify-body'),
      '<div class="spotify-now-playing">' +
        artHtml +
        '<div class="spotify-info">' +
          '<div class="spotify-track">' + esc(sp.track || '--') + '</div>' +
          '<div class="spotify-artist">' + esc(sp.artist || '--') + '</div>' +
          (sp.album ? '<div class="spotify-album">' + esc(sp.album) + '</div>' : '') +
        '</div>' +
      '</div>' +
      '<div class="spotify-progress">' +
        '<span id="spotify-pos" class="spotify-time"></span>' +
        '<div class="bar spotify-prog-bar"><div class="bar-fill spotify-prog-fill" id="spotify-bar"></div></div>' +
        '<span class="spotify-time">' + fmtMs(sp.duration_ms) + '</span>' +
      '</div>' +
      '<div class="spotify-controls">' +
        '<button class="spotify-btn' + shuffleCls + '" id="sp-shuffle" title="' + (sp.shuffle ? 'Shuffle on' : 'Shuffle off') + '" aria-pressed="' + sp.shuffle + '">' +
          '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z"/></svg>' +
        '</button>' +
        '<button class="spotify-btn" id="sp-prev" title="Previous">' +
          '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z"/></svg>' +
        '</button>' +
        '<button class="spotify-btn spotify-btn-play" id="sp-toggle" title="' + (sp.is_playing ? 'Pause' : 'Play') + '">' +
          (sp.is_playing
            ? '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>'
            : '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>') +
        '</button>' +
        '<button class="spotify-btn" id="sp-next" title="Next">' +
          '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/></svg>' +
        '</button>' +
        '<button class="spotify-btn' + repeatCls + '" id="sp-repeat" title="' + repeatTitle + '" aria-label="' + repeatTitle + '">' +
          (sp.repeat === 'track'
            ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4zm-4-2V9h-1l-2 1v1h1.5v4H13z"/></svg>'
            : '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"/></svg>') +
        '</button>' +
        volHtml +
      '</div>');
    _paintSpProgress();
    if (!rebuilt) return;

    // Wire buttons
    const nextRepeat = { off: 'context', context: 'track', track: 'off' }[sp.repeat] || 'off';

    $('sp-shuffle').addEventListener('click', () => _spotifyControl('shuffle', { state: !sp.shuffle }));
    $('sp-prev').addEventListener('click',    () => _spotifyControl('previous'));
    $('sp-toggle').addEventListener('click',  () => _spotifyControl(sp.is_playing ? 'pause' : 'play'));
    $('sp-next').addEventListener('click',    () => _spotifyControl('next'));
    $('sp-repeat').addEventListener('click',  () => _spotifyControl('repeat', { mode: nextRepeat }));

    // Volume: debounce to avoid flooding the API
    const volRange = document.querySelector('.spotify-vol-range');
    if (volRange) {
      let volTimer = null;
      volRange.addEventListener('input', () => {
        clearTimeout(volTimer);
        volTimer = setTimeout(() => _spotifyControl('volume', { volume_percent: parseInt(volRange.value, 10) }), 400);
      });
    }
  }

  // ── Weather ──────────────────────────────────────────────────────────────────

  let _weatherCoords = null; // {lat, lon} once geolocation is granted

  const _WEATHER_ICONS = {
    'clear': (day) => day
      ? `<svg class="wx-icon" viewBox="0 0 48 48"><circle cx="24" cy="24" r="9" fill="#fbbf24"/><g stroke="#fbbf24" stroke-width="3" stroke-linecap="round"><line x1="24" y1="5" x2="24" y2="11"/><line x1="24" y1="37" x2="24" y2="43"/><line x1="5" y1="24" x2="11" y2="24"/><line x1="37" y1="24" x2="43" y2="24"/><line x1="9.4" y1="9.4" x2="13.7" y2="13.7"/><line x1="34.3" y1="34.3" x2="38.6" y2="38.6"/><line x1="38.6" y1="9.4" x2="34.3" y2="13.7"/><line x1="13.7" y1="34.3" x2="9.4" y2="38.6"/></g></svg>`
      : `<svg class="wx-icon" viewBox="0 0 48 48"><path d="M24 8a16 16 0 000 32 16 16 0 000-32zm0 4a12 12 0 010 24 12 12 0 010-24z" fill="#c7d2fe" opacity=".4"/><path d="M32 24a8 8 0 11-16 0 8 8 0 0116 0z" fill="#e2e8f0"/></svg>`,
    'partly-cloudy': () =>
      `<svg class="wx-icon" viewBox="0 0 48 48"><circle cx="18" cy="20" r="7" fill="#fbbf24"/><path d="M34 22h-.8a9 9 0 00-18 0H14a7 7 0 000 14h20a5 5 0 000-10z" fill="#e2e8f0"/></svg>`,
    'cloudy': () =>
      `<svg class="wx-icon" viewBox="0 0 48 48"><path d="M36 20h-.8a11 11 0 00-22 0H12a9 9 0 000 18h24a6 6 0 000-12z" fill="#94a3b8"/></svg>`,
    'fog': () =>
      `<svg class="wx-icon" viewBox="0 0 48 48" stroke="#94a3b8" stroke-width="3" stroke-linecap="round"><line x1="8" y1="18" x2="40" y2="18"/><line x1="8" y1="24" x2="40" y2="24"/><line x1="8" y1="30" x2="32" y2="30"/><line x1="8" y1="36" x2="26" y2="36"/></svg>`,
    'drizzle': () =>
      `<svg class="wx-icon" viewBox="0 0 48 48"><path d="M34 18h-.8a9 9 0 00-18 0H14a7 7 0 000 14h20a5 5 0 000-10z" fill="#94a3b8"/><g stroke="#60a5fa" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="36" x2="16" y2="40"/><line x1="24" y1="36" x2="22" y2="40"/><line x1="30" y1="36" x2="28" y2="40"/></g></svg>`,
    'rain': () =>
      `<svg class="wx-icon" viewBox="0 0 48 48"><path d="M34 16h-.8a9 9 0 00-18 0H14a7 7 0 000 14h20a5 5 0 000-10z" fill="#64748b"/><g stroke="#60a5fa" stroke-width="2.5" stroke-linecap="round"><line x1="17" y1="34" x2="14" y2="42"/><line x1="24" y1="34" x2="21" y2="42"/><line x1="31" y1="34" x2="28" y2="42"/></g></svg>`,
    'showers': () =>
      `<svg class="wx-icon" viewBox="0 0 48 48"><path d="M34 16h-.8a9 9 0 00-18 0H14a7 7 0 000 14h20a5 5 0 000-10z" fill="#64748b"/><g stroke="#60a5fa" stroke-width="2.5" stroke-linecap="round"><line x1="17" y1="34" x2="14" y2="42"/><line x1="24" y1="34" x2="21" y2="42"/><line x1="31" y1="34" x2="28" y2="42"/></g></svg>`,
    'snow': () =>
      `<svg class="wx-icon" viewBox="0 0 48 48"><path d="M34 16h-.8a9 9 0 00-18 0H14a7 7 0 000 14h20a5 5 0 000-10z" fill="#94a3b8"/><g stroke="#bfdbfe" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="35" x2="18" y2="42"/><line x1="24" y1="35" x2="24" y2="42"/><line x1="30" y1="35" x2="30" y2="42"/><line x1="15" y1="38.5" x2="21" y2="38.5"/><line x1="21" y1="38.5" x2="27" y2="38.5"/><line x1="27" y1="38.5" x2="33" y2="38.5"/></g></svg>`,
    'snow-showers': () =>
      `<svg class="wx-icon" viewBox="0 0 48 48"><path d="M34 16h-.8a9 9 0 00-18 0H14a7 7 0 000 14h20a5 5 0 000-10z" fill="#94a3b8"/><g stroke="#bfdbfe" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="35" x2="18" y2="42"/><line x1="24" y1="35" x2="24" y2="42"/><line x1="30" y1="35" x2="30" y2="42"/></g></svg>`,
    'thunderstorm': () =>
      `<svg class="wx-icon" viewBox="0 0 48 48"><path d="M34 14h-.8a9 9 0 00-18 0H14a7 7 0 000 14h20a5 5 0 000-10z" fill="#475569"/><polyline points="26,28 21,36 25,36 20,44" fill="none" stroke="#fbbf24" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  };

  function _wxIcon(icon, isDay) {
    const fn = _WEATHER_ICONS[icon] || _WEATHER_ICONS['cloudy'];
    return fn(isDay);
  }

  function _windDir(deg) {
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    return dirs[Math.round((deg || 0) / 45) % 8];
  }

  function renderWeather(data) {
    const card = $('card-weather');
    if (!data || !data.available) {
      if (data && data.error) {
        card.style.display = '';
        $('weather-location').textContent = 'unavailable';
        card.dataset.sky = '';
        setHTML($('weather-body'), '<div class="empty">Weather unavailable: ' + esc(data.error) + '</div>');
        syncNav();
      }
      return;
    }
    card.style.display = '';
    $('weather-location').textContent = data.location || '';
    card.dataset.sky = !data.is_day ? 'night' : data.icon === 'clear' || data.icon === 'partly-cloudy' ? 'clear' : /rain|drizzle|showers|thunder/.test(data.icon) && !/snow/.test(data.icon) ? 'rain' : 'grey';

    const t  = data.temp  != null ? Math.round(data.temp)  : '--';
    const fl = data.feels_like != null ? Math.round(data.feels_like) : null;
    const hi = data.high != null ? Math.round(data.high) : '--';
    const lo = data.low  != null ? Math.round(data.low)  : '--';
    const u  = data.temp_unit || '°C';
    const wu = data.wind_unit || 'km/h';

    const feelsHtml = fl != null && fl !== t
      ? ', feels like ' + fl + '°'
      : '';

    const item = (label, val) => '<div><dt>' + label + '</dt><dd>' + val + '</dd></div>';
    const facts =
      item('High', hi + '°') + item('Low', lo + '°') +
      (data.precip_pct != null ? item('Rain', data.precip_pct + '%') : '') +
      (data.wind != null ? item('Wind', Math.round(data.wind) + ' ' + esc(wu)) : '') +
      (data.humidity != null ? item('Humidity', data.humidity + '%') : '');

    setHTML($('weather-body'),
      '<div class="wx-main">' +
        '<div class="wx-temp">' + t + '<sup>' + esc(u) + '</sup></div>' +
        _wxIcon(data.icon, data.is_day) +
      '</div>' +
      '<div class="wx-condition">' + esc(data.condition) + feelsHtml + '</div>' +
      '<dl class="facts">' + facts + '</dl>');
    syncNav();
  }

  let _weatherBusy = false;

  function _fetchWeather() {
    if (!_weatherCoords || _weatherBusy || _enabled.weather === false) return;
    _weatherBusy = true;
    const { lat, lon } = _weatherCoords;
    fetch('/api/weather?lat=' + encodeURIComponent(lat) + '&lon=' + encodeURIComponent(lon), { cache: 'no-store' })
      .then(r => r.ok ? r.json() : Promise.reject('HTTP ' + r.status))
      .then(data => { if (_enabled.weather !== false) renderWeather(data); })
      .catch(e => console.error('Weather fetch failed:', e))
      .finally(() => { _weatherBusy = false; });
  }

  let _weatherStarted = false;

  // Called on every render, so switching weather on takes effect without a reload.
  function _startWeatherPolling() {
    if (_weatherCoords && $('card-weather').style.display === 'none') _fetchWeather();
    if (_weatherStarted) return;
    _weatherStarted = true;
    if (!navigator.geolocation) {
      $('card-weather').style.display = '';
      $('weather-location').textContent = 'unavailable';
      $('weather-body').innerHTML = '<div class="empty">Geolocation not supported by this browser</div>';
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        _weatherCoords = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        _fetchWeather();
        setInterval(_fetchWeather, 10 * 60 * 1000); // re-poll every 10 min
      },
      (err) => {
        // Permission denied or unavailable — keep card hidden
        console.debug('Geolocation denied:', err.message);
      },
      { timeout: 10000, maximumAge: 300000 }
    );
  }

  // ── Weather detail ──────────────────────────────────────────────────────────

  function renderWeatherDetail(data) {
    if (!data || !data.available) {
      setDetail('<div class="detail-section"><div class="empty">Weather unavailable</div></div>');
      $('detail-meta').textContent = '';
      return;
    }

    $('detail-meta').textContent = data.location || '';

    const u  = data.temp_unit || '°C';
    const wu = data.wind_unit || 'km/h';

    // 7-day forecast strip
    let forecastHtml = '';
    if (data.forecast && data.forecast.length) {
      const days = data.forecast.map(day => {
        const dt      = new Date(day.date + 'T12:00:00');
        const dayName = dt.toLocaleDateString('en-AU', { weekday: 'short' });
        const hi      = day.high  != null ? Math.round(day.high)  + esc(u) : '--';
        const lo      = day.low   != null ? Math.round(day.low)   + esc(u) : '--';
        const precip  = day.precip_pct != null ? day.precip_pct + '%' : '';
        const windStr = day.wind_max != null
          ? Math.round(day.wind_max) + ' ' + esc(wu) + (day.wind_dir != null ? ' ' + _windDir(day.wind_dir) : '')
          : '';
        return '<div class="wx-forecast-day">' +
          '<div class="wx-forecast-name">' + esc(dayName) + '</div>' +
          '<div class="wx-forecast-icon">' + _wxIcon(day.icon, true) + '</div>' +
          '<div class="wx-forecast-hi">' + hi + '</div>' +
          '<div class="wx-forecast-lo">' + lo + '</div>' +
          (precip  ? '<div class="wx-forecast-precip">' + esc(precip) + '</div>' : '<div class="wx-forecast-precip"></div>') +
          (windStr ? '<div class="wx-forecast-wind">' + windStr + '</div>' : '') +
          '</div>';
      }).join('');
      forecastHtml = '<div class="detail-section"><h3>7-day Forecast</h3>' +
        '<div class="wx-forecast-grid">' + days + '</div></div>';
    }

    // Marine wave/swell section
    let marineHtml = '';
    if (data.marine && data.marine.length) {
      const byDay = {};
      data.marine.forEach(h => {
        const d = h.time.substring(0, 10);
        if (!byDay[d]) byDay[d] = [];
        byDay[d].push(h);
      });

      const dayBlocks = Object.entries(byDay).map(([date, hours]) => {
        const dt       = new Date(date + 'T12:00:00');
        const dayLabel = dt.toLocaleDateString('en-AU', { weekday: 'long', month: 'short', day: 'numeric' });
        // Sample every 3 hours
        const rows = hours.filter((_, i) => i % 3 === 0).map(h => {
          const time   = h.time.substring(11, 16);
          const wave   = h.wave_height   != null ? h.wave_height.toFixed(1)   + ' m' : '--';
          const swell  = h.swell_height  != null ? h.swell_height.toFixed(1)  + ' m' : '--';
          const dir    = h.swell_dir     != null ? _windDir(h.swell_dir)              : '--';
          const period = h.swell_period  != null ? h.swell_period.toFixed(0)  + ' s' : '--';
          return '<div class="marine-row">' +
            '<span class="marine-time">'   + esc(time)   + '</span>' +
            '<span class="marine-wave">'   + esc(wave)   + '</span>' +
            '<span class="marine-swell">'  + esc(swell)  + '</span>' +
            '<span class="marine-dir">'    + esc(dir)    + '</span>' +
            '<span class="marine-period">' + esc(period) + '</span>' +
            '</div>';
        }).join('');
        return '<div class="marine-day">' +
          '<div class="marine-day-label">' + esc(dayLabel) + '</div>' +
          '<div class="marine-header">' +
            '<span>Time</span><span>Wave</span><span>Swell</span><span>Dir</span><span>Period</span>' +
          '</div>' + rows + '</div>';
      }).join('');

      marineHtml = '<div class="detail-section"><h3>Marine Conditions</h3>' +
        dayBlocks + '</div>';
    }

    setDetail(forecastHtml + marineHtml);
  }

  // ── Layout drag-to-reorder ───────────────────────────────────────────────────

  let _layoutUnlocked = false;
  let _dragState      = null;
  let _refreshTimer   = null;

  function _saveCardOrder() {
    const ids = Array.from(document.querySelectorAll('.content > .card'))
      .map(c => c.id).filter(Boolean);
    try { localStorage.setItem('bd-card-order', JSON.stringify(ids)); } catch (_) {}
  }

  function _applyCardOrder() {
    try {
      const order = JSON.parse(localStorage.getItem('bd-card-order') || '[]');
      if (!order.length) return;
      const content = document.querySelector('.content');
      const before = [...content.children];
      order.forEach(id => {
        const card = document.getElementById(id);
        if (card && card.parentNode === content) content.appendChild(card);
      });
      // Cards newer than the saved order go back beside their usual neighbour.
      before.forEach((card, i) => { if (i && !order.includes(card.id)) before[i - 1].after(card); });
    } catch (_) {}
  }

  function _onDragPointerDown(e) {
    if (!_layoutUnlocked || _dragState) return;
    if (e.target.closest('a, button, input, label')) return;
    // Touch drags start from the grip only, so the page can still be scrolled.
    if (e.pointerType !== 'mouse' && !e.target.closest('.grip')) return;
    e.preventDefault();

    const card = e.currentTarget;
    card.setPointerCapture(e.pointerId);
    card.addEventListener('pointermove',   _onDragPointerMove);
    card.addEventListener('pointerup',     _onDragPointerUp);
    card.addEventListener('pointercancel', _onDragPointerUp);

    // Store start position; ghost/placeholder are created only after threshold
    _dragState = { card, ghost: null, ph: null, active: false,
                   startX: e.clientX, startY: e.clientY,
                   offsetX: 0, offsetY: 0 };
  }

  function _activateDrag(e) {
    const { card } = _dragState;
    const rect    = card.getBoundingClientRect();
    const content = document.querySelector('.content');

    const ghost = document.createElement('div');
    ghost.className = 'card card-drag-ghost';
    ghost.innerHTML = card.innerHTML;
    ghost.style.width  = rect.width  + 'px';
    ghost.style.height = rect.height + 'px';
    ghost.style.left   = rect.left   + 'px';
    ghost.style.top    = rect.top    + 'px';
    document.body.appendChild(ghost);

    const ph = document.createElement('div');
    ph.className = 'card-drag-placeholder';
    ph.style.flex   = getComputedStyle(card).flex;
    ph.style.height = rect.height + 'px';
    content.insertBefore(ph, card);
    card.style.display = 'none';

    clearInterval(_refreshTimer);

    _dragState.ghost   = ghost;
    _dragState.ph      = ph;
    _dragState.active  = true;
    _dragState.offsetX = _dragState.startX - rect.left;
    _dragState.offsetY = _dragState.startY - rect.top;
  }

  function _onDragPointerMove(e) {
    if (!_dragState || _dragState.card !== e.currentTarget) return;

    if (!_dragState.active) {
      // Only activate once the pointer has moved far enough to be intentional
      if (Math.hypot(e.clientX - _dragState.startX, e.clientY - _dragState.startY) < 8) return;
      _activateDrag(e);
    }

    const { ghost, ph, offsetX, offsetY } = _dragState;
    ghost.style.left = (e.clientX - offsetX) + 'px';
    ghost.style.top  = (e.clientY - offsetY) + 'px';

    if (e.clientY < 90) window.scrollBy(0, -14);
    else if (e.clientY > window.innerHeight - 110) window.scrollBy(0, 14);

    const content  = document.querySelector('.content');
    const ghostCY  = e.clientY - offsetY + ghost.offsetHeight / 2;

    // Find the card whose centre Y is closest to the ghost centre Y.
    // Using Y only (not 2D distance) prevents left/right inversion in multi-column grids.
    const cards = Array.from(content.querySelectorAll('.card'))
      .filter(c => c !== ph && getComputedStyle(c).display !== 'none');
    let best = null, bestDist = Infinity;
    for (const c of cards) {
      const r  = c.getBoundingClientRect();
      const cy = r.top + r.height / 2;
      const d  = Math.abs(ghostCY - cy);
      if (d < bestDist) { bestDist = d; best = c; }
    }
    if (!best) return;

    const br  = best.getBoundingClientRect();
    const bcy = br.top + br.height / 2;
    if (ghostCY < bcy) {
      if (ph.nextSibling !== best) content.insertBefore(ph, best);
    } else {
      if (best.nextSibling !== ph) best.after(ph);
    }
  }

  function _onDragPointerUp(e) {
    if (!_dragState || _dragState.card !== e.currentTarget) return;
    const { card, ghost, ph, active } = _dragState;

    card.removeEventListener('pointermove',   _onDragPointerMove);
    card.removeEventListener('pointerup',     _onDragPointerUp);
    card.removeEventListener('pointercancel', _onDragPointerUp);

    if (active) {
      ph.parentNode.insertBefore(card, ph);
      card.style.display = '';
      ghost.remove();
      ph.remove();
      _saveCardOrder();
      _restartTimer();
    }

    _dragState = null;
  }

  function _setLayoutLocked() {
    _layoutUnlocked = false;
    document.querySelector('.content').classList.remove('layout-unlocked');
    const btn = $('layout-lock-btn');
    btn.innerHTML = icon('lock');
    btn.setAttribute('aria-pressed', 'false');
    btn.title = 'Unlock layout to rearrange cards';
    btn.classList.remove('unlocked');
    document.querySelectorAll('.content > .card').forEach(c => {
      c.removeEventListener('pointerdown', _onDragPointerDown);
      c.querySelectorAll('.grip').forEach(g => g.remove());
    });
    _saveCardOrder();
  }

  function _setLayoutUnlocked() {
    if (currentModule) location.hash = '#/';
    _layoutUnlocked = true;
    document.querySelector('.content').classList.add('layout-unlocked');
    const btn = $('layout-lock-btn');
    btn.innerHTML = icon('unlock');
    btn.setAttribute('aria-pressed', 'true');
    btn.title = 'Lock layout';
    btn.classList.add('unlocked');
    document.querySelectorAll('.content > .card').forEach(c => {
      c.removeEventListener('pointerdown', _onDragPointerDown);
      c.addEventListener('pointerdown', _onDragPointerDown);
      if (!c.querySelector('.grip')) c.insertAdjacentHTML('beforeend', '<span class="grip">' + icon('grip') + '</span>');
    });
  }

  // ── Overview cards ───────────────────────────────────────────────────────────

  function progressRow(name, right, pct, sub, cls) {
    return '<div class="row"><div class="row-head"><span class="row-name">' + name + '</span><span>' + right + '</span></div>' +
      (sub ? '<div class="row-sub">' + sub + '</div>' : '') +
      '<div class="bar"><div class="bar-fill ' + (cls || '') + '" style="width:' + pct + '%"></div></div></div>';
  }

  const empty = (text) => '<div class="empty">' + text + '</div>';
  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

  let _enabled = {}; // module -> false when switched off on the settings page

  // Show a card only when its module is on and configured. Returns true if so.
  function showCard(name, data) {
    const show = !!data && _enabled[name] !== false;
    $('card-' + name).style.display = show ? '' : 'none';
    return show;
  }

  let _links = {}; // module -> address of the app's own web page

  // localhost means the server, not the device the dashboard is open on.
  function appUrl(mod) {
    try {
      const url = new URL(_links[mod]);
      if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) url.hostname = location.hostname;
      return url.href;
    } catch (_) { return null; }
  }

  function setOpenButton(el, mod) {
    const url = appUrl(mod);
    el.style.display = url ? '' : 'none';
    if (url) el.href = url; else el.removeAttribute('href');
  }

  function renderOpenButtons() {
    document.querySelectorAll('.card .open-app').forEach(a => setOpenButton(a, a.closest('.card').dataset.module));
    setOpenButton($('detail-open'), currentModule);
    if (currentModule) $('detail-open').setAttribute('aria-label', 'Open ' + MODULES[currentModule].title + ' in a new tab');
  }

  // Things worth a look right now, each linking to its detail view.
  function findIssues(d) {
    const out = [];
    const add = (mod, text, crit) => { if (_enabled[mod] !== false) out.push({ mod, text, crit }); };
    if (d.memory.percent >= 90) add('resources', 'Memory ' + d.memory.percent.toFixed(0) + '% used', true);
    d.storage.disks.forEach(k => { if (k.percent >= 90) add('storage', k.name + ' ' + k.percent.toFixed(0) + '% full', true); });
    (d.temps || []).forEach(t => {
      const cls = tempClass(t.current, t.high, t.critical);
      if (cls) add('temps', t.label + ' at ' + t.current.toFixed(0) + '°C', cls === 'crit');
    });
    [['plex', 'Plex'], ['sonarr', 'Sonarr'], ['radarr', 'Radarr'], ['sabnzbd', 'SABnzbd'], ['qbittorrent', 'qBittorrent'], ['unifi', 'UniFi'], ['cabinet', 'Cabinet sensor']]
      .forEach(([key, label]) => { if (d[key] && !d[key].available) add(key, label + ' unavailable'); });
    if (d.minecraft && !d.minecraft.online) add('minecraft', 'Minecraft offline');
    // A printer that is switched off is normal, so only a stopped print counts.
    if (d.printer && d.printer.state === 'error') add('printer', '3D printer error', true);
    if (d.printer && d.printer.state === 'paused') add('printer', 'Print paused');
    const uf = d.unifi;
    if (uf && uf.available) {
      if (uf.wan_status != null && uf.wan_status !== 'ok') add('unifi', 'WAN down', true);
      if (uf.ap_online < uf.ap_total) add('unifi', plural(uf.ap_total - uf.ap_online, 'UniFi device') + ' offline');
    }
    return out.sort((a, b) => (b.crit ? 1 : 0) - (a.crit ? 1 : 0));
  }

  function renderHero(d) {
    const { cpu, memory: m } = d;
    pushFrame(cpuHistory, [nowSecs(), cpu.percent]);
    // Colour follows load. CPU is averaged over 3 polls so a brief spike does not flash.
    const last = cpuHistory.slice(-3);
    const heat = Math.max(last.reduce((a, f) => a + f[1], 0) / last.length, m.percent);
    $('card-resources').dataset.heat = barClass(heat);
    $('cpu-percent').textContent = cpu.percent.toFixed(0);
    $('mem-percent').textContent = m.percent.toFixed(0);
    $('mem-bar').style.width = m.percent + '%';
    $('mem-used').textContent = fmtBytes(m.used);
    $('mem-total').textContent = fmtBytes(m.total);
    $('load1').textContent = [cpu.load_1m, cpu.load_5m, cpu.load_15m].map(v => v.toFixed(2)).join('  ');
    $('cores').textContent = cpu.cores + ' / ' + cpu.threads + ' threads';
    $('cpu-freq').textContent = cpu.freq_mhz ? (cpu.freq_mhz / 1000).toFixed(2) + ' GHz' : '--';
    $('swap').textContent = m.swap_total > 0 ? m.swap_percent.toFixed(0) + '% of ' + fmtBytes(m.swap_total) : 'none';
    drawHero();
  }

  function renderStorage(disks) {
    if (!disks.length) {
      setHTML($('disk-list'), empty('No mounts found'));
      $('storage-summary').textContent = '';
      return;
    }
    const used = disks.reduce((a, k) => a + k.used, 0), size = disks.reduce((a, k) => a + k.total, 0);
    $('storage-summary').textContent = fmtBytes(size - used) + ' free of ' + fmtBytes(size);
    $('disk-list').classList.toggle('many', disks.length > 12);
    setHTML($('disk-list'), disks.map(k =>
      '<div class="bay ' + barClass(k.percent) + '" title="' + esc(k.name) + ': ' + fmtBytes(k.used) + ' of ' + fmtBytes(k.total) + ' used">' +
        '<div class="bay-slot"><i style="height:' + k.percent + '%"></i></div>' +
        '<b>' + k.percent.toFixed(0) + '%</b><span>' + esc(k.name) + '</span><small>' + fmtBytes(k.free) + ' free</small>' +
      '</div>').join(''));
  }

  function renderTemps(temps, fans) {
    $('temp-count').textContent = temps.length ? plural(temps.length, 'sensor') + (fans.length ? ', ' + plural(fans.length, 'fan') : '') : '';
    if (!temps.length) {
      setHTML($('sensor-list'), empty('No sensors detected (mount /sys in container)'));
      return;
    }
    // Bar runs from 20 to 100 °C.
    const pos = (t) => Math.max(3, Math.min(100, (t - 20) / 0.8));
    setHTML($('sensor-list'),
      temps.map(s => '<div class="sensor"><span>' + esc(s.label) + '</span>' +
        '<div class="heat"><i class="' + tempClass(s.current, s.high, s.critical) + '" style="width:' + pos(s.current).toFixed(0) + '%"></i></div>' +
        '<b class="' + tempClass(s.current, s.high, s.critical) + '">' + s.current.toFixed(0) + '°</b></div>').join('') +
      (fans.length ? '<div class="fans">' + fans.map((f, i) =>
        '<div class="fan">' + icon('fan', 'ico fan-ico') + '<b id="fan-' + i + '"></b><span>' + esc(f.label) + '</span></div>').join('') + '</div>' : ''));
    // Fans turn at a speed relative to their real RPM. Set only on a real change
    // of pace, because altering the duration makes a running animation jump.
    fans.forEach((f, i) => {
      const el = $('fan-' + i);
      if (!el) return;
      el.textContent = f.rpm.toLocaleString() + ' rpm';
      const secs = Math.max(0.5, Math.min(6, 1800 / f.rpm)).toFixed(1) + 's';
      const ico = el.previousElementSibling;
      if (ico.style.animationDuration !== secs) ico.style.animationDuration = secs;
    });
  }

  const epCode = (season, episode) => 'S' + String(season).padStart(2, '0') + 'E' + String(episode).padStart(2, '0');

  // Several episodes of a show on one day share a poster.
  function groupEpisodes(episodes) {
    const groups = new Map();
    episodes.forEach(ep => {
      const key = ep.air_date + '|' + (ep.series_id != null ? ep.series_id : ep.show);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(ep);
    });
    return [...groups.values()].map(eps => ({
      first: eps[0],
      code: epCode(eps[0].season, eps[0].episode) + (eps.length > 1 ? ' +' + (eps.length - 1) : ''),
      got: eps.every(e => e.downloaded),
    }));
  }

  // "Wed 6 Jan", but keep Today and Tomorrow.
  function shortDay(ep) {
    if (/^To/.test(ep.day_label)) return ep.day_label;
    const d = new Date(ep.air_date + 'T00:00:00');
    return isNaN(d) ? ep.day_label : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()] + ' ' + d.getDate() + ' ' +
      ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()];
  }

  const artUrl = (ep, kind) => '/api/' + (ep.service || 'sonarr') + '/image/' + encodeURIComponent(ep.series_id) + '/' + kind;

  // The show's initial sits behind the poster and stays if there is no artwork.
  function poster(ep, got) {
    return '<div class="poster"><span aria-hidden="true">' + esc((ep.show || '?').charAt(0)) + '</span>' +
      (ep.series_id != null ? '<img src="' + artUrl(ep, 'poster') + '" alt="" decoding="async">' : '') +
      (got ? '<em title="Downloaded" role="img" aria-label="Downloaded">' + icon('check') + '</em>' : '') + '</div>';
  }

  // Wide banner for the next show to air, over its own backdrop.
  function nextUp(g) {
    const ep = g.first;
    return '<div class="next-up">' +
      (ep.series_id != null ? '<img class="next-bg" src="' + artUrl(ep, 'fanart') + '" alt="" decoding="async">' : '') +
      poster(ep, g.got) +
      '<div class="next-text"><span class="next-day">' + esc(shortDay(ep)) + '</span><b>' + esc(ep.show) + '</b>' +
        '<span>' + g.code + (ep.title && ep.title !== 'TBA' ? ', ' + esc(ep.title) : '') + '</span>' +
        (ep.network ? '<small>' + esc(ep.network) + (ep.runtime ? ', ' + ep.runtime + ' min' : '') + '</small>' : '') +
      '</div></div>';
  }

  // Error events do not bubble, so listen on the way down.
  document.addEventListener('error', e => {
    if (e.target.matches && e.target.matches('.poster img, .next-bg')) e.target.remove();
  }, true);

  function renderSonarr(sonarr) {
    const list = $('sonarr-list');
    $('sonarr-count').textContent = '';
    if (!sonarr.available) { setHTML(list, empty('Sonarr unavailable' + (sonarr.error ? ': ' + esc(sonarr.error) : ''))); return; }
    if (!sonarr.episodes.length) { setHTML(list, empty('No episodes in the next 14 days')); return; }
    $('sonarr-count').textContent = plural(sonarr.episodes.length, 'episode');
    const groups = groupEpisodes(sonarr.episodes);
    // Lead with the first one still to come, unless everything has arrived.
    const lead = groups.find(g => !g.got) || groups[0];
    const rest = groups.filter(g => g !== lead);
    setHTML(list, nextUp(lead) + (rest.length ? '<div class="shelf">' + rest.map(g =>
      '<div class="shelf-item">' + poster(g.first, g.got) + '<b title="' + esc(g.first.show) + '">' + esc(g.first.show) + '</b>' +
      '<span>' + g.code + '</span><small>' + esc(shortDay(g.first)) + '</small></div>').join('') + '</div>' : ''));
  }

  function renderPlex(plex) {
    const list = $('plex-streams');
    $('plex-count').textContent = '';
    if (!plex.available) { setHTML(list, empty('Plex unavailable' + (plex.error ? ': ' + esc(plex.error) : ''))); return; }
    $('plex-count').textContent = plural(plex.stream_count, 'stream');
    if (!plex.sessions.length) { setHTML(list, empty('No active streams')); return; }
    setHTML(list, plex.sessions.map(s => progressRow(
      esc(s.show || s.title),
      s.transcoding ? '<em class="warn">Transcoding</em>' : '<em class="ok">Direct play</em>',
      s.progress_pct,
      (s.show ? esc(s.title) + '<br>' : '') + esc(s.user) + ' on ' + esc(s.player) + (s.state === 'paused' ? ', paused' : ''),
      'plex')).join(''));
  }

  function renderUnifi(uf) {
    const wan = uf.available && uf.wan_status != null;
    $('unifi-wan-row').style.display = wan ? '' : 'none';
    $('unifi-meta').textContent = !uf.available ? 'unavailable' : wan ? (uf.wan_status === 'ok' ? 'WAN up' : 'WAN down') : 'online';
    $('unifi-clients').textContent = uf.available ? uf.clients : '--';
    $('unifi-aps').textContent = uf.available ? uf.ap_online + '/' + uf.ap_total : '--';
    if (wan) {
      $('unifi-down').textContent = fmtRate(uf.wan_down_bps);
      $('unifi-up').textContent = fmtRate(uf.wan_up_bps);
    }
  }

  function renderCabinet(cab) {
    $('cabinet-meta').textContent = !cab.available ? 'unavailable' : cab.stale ? 'last reading' : '';
    $('cabinet-temp').textContent = cab.available ? cab.temperature_c.toFixed(1) + '°' : '--';
    $('cabinet-humidity').textContent = cab.available ? cab.humidity.toFixed(0) + '%' : '--';
  }

  const PRINTER_STATES = { standby: 'Ready', printing: 'Printing', paused: 'Paused', complete: 'Finished', cancelled: 'Cancelled', error: 'Error', starting: 'Starting' };
  const printerState = (p) => p.available ? PRINTER_STATES[p.state] || p.state : 'Offline';
  const printName = (file) => esc(file.split('/').pop().replace(/\.gcode$/i, ''));
  const heaterTarget = (name, h) => name + (h.target ? ', target ' + h.target + '°' : '');

  function printerThumb(p) {
    return p.image ? '<div class="poster print-thumb"><img src="/api/printer/image?v=' + encodeURIComponent(p.image) + '" alt="" decoding="async"></div>' : '';
  }

  // The print on the bed, or the last one when nothing is loaded.
  function printerJob(p) {
    if (!p.available) return empty(esc(p.error || 'Printer unavailable'));
    const message = p.message && p.state !== 'printing' ? '<div class="row-sub print-message">' + esc(p.message) + '</div>' : '';
    if (!p.filename) {
      const last = p.last;
      if (message) return message;
      if (!last) return empty('Nothing printing');
      const when = last.ended ? new Date(last.ended * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
      return '<div class="print-text"><small>Last print</small><b>' + printName(last.filename) + '</b><span>' +
        [esc(last.status.replace(/_/g, ' ')), when, fmtUptime(last.duration)].filter(Boolean).join(', ') + '</span></div>';
    }
    const busy = p.state === 'printing' || p.state === 'paused';
    const facts = [];
    if (busy && p.remaining != null) facts.push(fmtUptime(p.remaining) + ' left');
    if (!busy) facts.push('took ' + fmtUptime(p.elapsed));
    if (p.layers) facts.push('layer ' + p.layer + ' of ' + p.layers);
    return '<div class="print-job">' + printerThumb(p) +
      '<div class="print-text"><b>' + printName(p.filename) + '</b><span>' + facts.join(', ') + '</span></div></div>' +
      '<div class="print-progress"><div class="bar"><div class="bar-fill" style="width:' + p.progress_pct + '%"></div></div>' +
      '<b>' + Math.floor(p.progress_pct) + '%</b></div>' + message;
  }

  function renderPrinter(p) {
    $('printer-meta').textContent = printerState(p);
    setHTML($('printer-job'), printerJob(p));
    $('printer-temps').style.display = p.available ? '' : 'none';
    if (!p.available) return;
    $('printer-nozzle').textContent = p.nozzle.temp.toFixed(0) + '°';
    $('printer-bed').textContent = p.bed.temp.toFixed(0) + '°';
    $('printer-nozzle-target').textContent = heaterTarget('Nozzle', p.nozzle);
    $('printer-bed-target').textContent = heaterTarget('Bed', p.bed);
  }

  function renderPrinterDetail(p) {
    $('detail-meta').textContent = printerState(p);
    let html = '<div class="detail-section">' + printerJob(p) + '</div>';
    if (p.available) {
      const temp = (h) => h.temp.toFixed(1) + '°C' + (h.target ? ' / ' + h.target + '°C' : '');
      html += '<div class="detail-section"><div class="detail-stats">' +
        statItem('Nozzle', temp(p.nozzle)) +
        statItem('Bed', temp(p.bed)) +
        (p.filename ? statItem('Print time', fmtUptime(p.elapsed)) : '') +
        (p.remaining != null ? statItem('Time left', fmtUptime(p.remaining)) : '') +
        (p.layers ? statItem('Layer', p.layer + ' / ' + p.layers) : '') +
        (p.speed_pct != null ? statItem('Speed', p.speed_pct + '%') : '') +
        (p.fan_pct != null ? statItem('Part fan', p.fan_pct + '%') : '') +
        (p.filename ? statItem('Filament used', (p.filament_mm / 1000).toFixed(2) + ' m' + (p.filament_type ? ' ' + esc(p.filament_type) : '')) : '') +
        '</div></div>';
    }
    setDetail(html);
  }

  function renderMinecraft(mc) {
    if (!mc.online) {
      $('mc-count').textContent = 'offline';
      setHTML($('mc-body'), empty(esc(mc.error || 'Server unreachable')));
      return;
    }
    $('mc-count').textContent = mc.latency_ms != null ? Math.round(mc.latency_ms) + ' ms' : 'online';
    const motd = (mc.motd || '').split('\n').filter(Boolean).map(l => '<div>' + esc(l) + '</div>').join('');
    const slots = mc.players_max <= 40
      ? '<div class="slots" aria-hidden="true">' + Array.from({ length: mc.players_max }, (_, i) => '<i' + (i < mc.players_online ? ' class="on"' : '') + '></i>').join('') + '</div>'
      : '<div class="bar"><div class="bar-fill mc" style="width:' + (mc.players_online / mc.players_max * 100) + '%"></div></div>';
    const names = mc.players.map(p => '<span class="mc-player">' + esc(p) + '</span>');
    if (mc.hidden_players > 0) names.push('<span class="mc-player mc-player-hidden">+' + mc.hidden_players + ' hidden</span>');
    const facts = [esc(mc.version || 'unknown version')];
    if (mc.gamemode) facts.push(esc(mc.gamemode) + (mc.hardcore ? ', hardcore' : ''));
    if (mc.mod_count > 0) facts.push(plural(mc.mod_count, 'mod'));
    if (mc.enforces_secure_chat) facts.push('secure chat');
    setHTML($('mc-body'),
      '<div class="mc-top">' + (mc.favicon ? '<img class="mc-favicon" src="' + esc(mc.favicon) + '" alt="">' : '') +
        '<div class="fig"><b>' + mc.players_online + '<small>/' + mc.players_max + '</small></b><span>Players online</span></div></div>' +
      slots + (names.length ? '<div class="mc-players">' + names.join('') + '</div>' : '') +
      '<div class="mc-motd">' + motd + '</div><div class="row-sub">' + facts.join(' · ') + '</div>');
  }

  function renderSabnzbd(sab) {
    $('sabnzbd-meta').textContent = sab.available ? sab.status + (sab.queue_count ? ', ' + plural(sab.queue_count, 'item') : '') : 'unavailable';
    $('sabnzbd-speed').textContent = sab.available ? (sab.speed ? sab.speed + '/s' : '0 B/s') : '--';
    $('sabnzbd-sizeleft').textContent = sab.available ? sab.size_left || '0 B' : '--';
    setHTML($('sabnzbd-slots'), sab.available
      ? sab.slots.map(s => progressRow(esc(s.filename), s.percent.toFixed(0) + '%', s.percent.toFixed(0))).join('')
      : empty(esc(sab.error || 'SABnzbd unavailable')));
  }

  function renderQb(qb) {
    $('qb-meta').textContent = qb.available ? plural(qb.total, 'torrent') : 'unavailable';
    $('qb-dl').textContent = qb.available ? fmtRate(qb.dl_speed) : '--';
    $('qb-ul').textContent = qb.available ? fmtRate(qb.ul_speed) : '--';
    const parts = [['Downloading', qb.downloading, 'dl'], ['Seeding', qb.seeding, 'up'], ['Paused', qb.paused, 'off']];
    setHTML($('qb-split'), qb.available
      ? '<div class="split" aria-hidden="true">' + parts.filter(p => p[1]).map(p => '<i class="' + p[2] + '" style="flex:' + p[1] + '"></i>').join('') + '</div>' +
        '<div class="split-key">' + parts.map(p => '<span><i class="' + p[2] + '"></i><b>' + p[1] + '</b> ' + p[0].toLowerCase() + '</span>').join('') + '</div>'
      : empty(esc(qb.error || 'qBittorrent unavailable')));
  }

  function render(d) {
    $('hostname').textContent = d.hostname || 'unknown';
    $('uptime').textContent = 'Up ' + fmtUptime(d.uptime);

    _enabled = d.modules || {};
    _links = d.links || {};
    renderOpenButtons();
    const issues = findIssues(d);
    setHTML($('issues'), issues.length
      ? issues.map(i => '<a class="issue' + (i.crit ? ' crit' : '') + '" href="#/' + i.mod + '">' + icon('alert') + esc(i.text) + '</a>').join('')
      : '<span class="issue clear">' + icon('check') + 'Nothing needs attention</span>');

    if ((d.temps || []).length) pushTempHistory(d.temps);
    pushNetHistory(d.network);

    ['resources', 'temps', 'storage', 'network'].forEach(m => showCard(m, true));
    if (_enabled.weather === false) showCard('weather', false);
    else _startWeatherPolling();

    renderHero(d);
    renderStorage(d.storage.disks);
    renderTemps(d.temps || [], d.fans || []);
    $('net-down').textContent = fmtRate(d.network.rate_recv_bps);
    $('net-up').textContent   = fmtRate(d.network.rate_sent_bps);
    $('net-iface-count').textContent = plural((d.network.interfaces || []).length, 'interface');
    drawNetCard();

    if (showCard('sonarr', d.sonarr))           renderSonarr(d.sonarr);
    if (showCard('radarr', d.radarr))           renderRadarr(d.radarr);
    if (showCard('plex', d.plex))               renderPlex(d.plex);
    if (showCard('unifi', d.unifi))             renderUnifi(d.unifi);
    if (showCard('cabinet', d.cabinet))         renderCabinet(d.cabinet);
    if (showCard('printer', d.printer))         renderPrinter(d.printer);
    if (showCard('minecraft', d.minecraft))     renderMinecraft(d.minecraft);
    if (showCard('sabnzbd', d.sabnzbd))         renderSabnzbd(d.sabnzbd);
    if (showCard('qbittorrent', d.qbittorrent)) renderQb(d.qbittorrent);
    if (!document.querySelector('#card-spotify input[type=range]:active')) renderSpotify(d.spotify);
    setHTML($('nothing-on'), document.querySelector('.content > .card:not([style*="none"])')
      ? '' : 'Every module is switched off. <a href="#/settings">Open settings</a>');

    _loaded = true;
    syncNav();
  }

  function setOnline() {
    $('status-dot').className = 'dot dot-on';
    $('last-update').textContent = 'Live, ' + (REFRESH_MS / 1000) + ' s';
    document.body.classList.remove('offline');
  }

  function setError() {
    $('status-dot').className = 'dot dot-off';
    $('last-update').textContent = 'connection lost';
    document.body.classList.add('offline');
  }

  async function tick(first) {
    // The detail view drives its own refresh, but the first load always needs the
    // full payload so the navigation knows which modules are configured.
    if (currentModule && first !== true) return;
    try {
      const r = await fetch('/api/stats', { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = await r.json();
      setOnline();
      render(data);
    } catch (e) {
      console.error(e);
      setError();
    }
  }

  // ── Detail view router ──────────────────────────────────────────────────────

  const MODULES = {
    resources:   { title: 'CPU & Memory',  endpoint: '/api/resources',      render: renderResourcesDetail },
    minecraft:   { title: 'Minecraft',     endpoint: '/api/minecraft',      render: renderMinecraftDetail },
    qbittorrent: { title: 'qBittorrent',   endpoint: '/api/qbittorrent',    render: renderQbDetail },
    sabnzbd:     { title: 'SABnzbd',       endpoint: '/api/sabnzbd',        render: renderSabDetail },
    sonarr:      { title: 'Sonarr',        endpoint: '/api/sonarr',         render: renderSonarrDetail },
    radarr:      { title: 'Radarr',        endpoint: '/api/radarr',         render: renderRadarrDetail },
    plex:        { title: 'Plex',          endpoint: '/api/plex',           render: renderPlexDetail },
    unifi:       { title: 'UniFi',         endpoint: '/api/unifi',          render: renderUnifiDetail },
    cabinet:     { title: 'Cabinet',       endpoint: '/api/cabinet',        render: renderCabinetDetail },
    printer:     { title: '3D printer',    endpoint: '/api/printer',        render: renderPrinterDetail },
    temps:       { title: 'Temperatures',  endpoint: '/api/temps',          render: renderTempsDetail },
    network:     { title: 'Network',       endpoint: '/api/network',        render: renderNetworkDetail },
    storage:     { title: 'Storage',       endpoint: '/api/storage',        render: renderStorageDetail },
    spotify:     { title: 'Spotify',       endpoint: '/api/spotify/detail', render: renderSpotifyDetail },
    settings:    { title: 'Settings',      endpoint: '/api/settings',       render: renderSettings },
    weather:     { title: 'Weather',       endpoint: () => _weatherCoords ? `/api/weather/detail?lat=${encodeURIComponent(_weatherCoords.lat)}&lon=${encodeURIComponent(_weatherCoords.lon)}` : null, render: renderWeatherDetail },
  };

  const MODULE_ORDER = Object.keys(MODULES);

  let currentModule = null;

  function parseHash() {
    const m = (location.hash || '').match(/^#\/([a-z]+)$/);
    return m && MODULES[m[1]] ? m[1] : null;
  }

  let _detailData = null;

  // Redraw the open detail view from the last payload (used when history lands).
  function repaintDetail() {
    const mod = MODULES[currentModule];
    if (mod && _detailData) mod.render(_detailData);
  }

  const setDetail = (html) => setHTML($('detail-body'), html);

  async function renderDetail() {
    const name = currentModule;
    const mod = MODULES[name];
    if (!mod) return;
    // Do not rebuild a slider out from under the user's finger.
    if (document.querySelector('#detail input[type=range]:active')) return;
    const savedScroll = window.scrollY;
    try {
      const url = typeof mod.endpoint === 'function' ? mod.endpoint() : mod.endpoint;
      if (!url) {
        setDetail('<div class="empty">Location not available yet</div>');
        $('detail-meta').textContent = '';
        return;
      }
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = await r.json();
      if (currentModule !== name) return; // user has moved on
      setOnline();
      if (name === 'temps' && (data.sensors || []).length) pushTempHistory(data.sensors);
      if (name === 'network') pushNetHistory(data);
      _detailData = data;
      mod.render(data);
    } catch (e) {
      if (currentModule !== name) return;
      console.error(e);
      if (e instanceof TypeError) setError();
      setDetail('<div class="empty">Failed to load: ' + esc(e.message) + '</div>');
      $('detail-meta').textContent = '';
    }
    // Restore scroll position after DOM rebuild to prevent mobile jump/glitch
    if (savedScroll > 0) window.scrollTo(0, savedScroll);
  }

  function showDetail() {
    $('overview').style.display = 'none';
    $('detail').style.display = '';
    $('detail-title').textContent = MODULES[currentModule].title;
    renderOpenButtons();
    $('detail-meta').textContent = '';
    _detailData = null;
    _charts.clear();
    setDetail('');
    window.scrollTo(0, 0);
    return renderDetail();
  }

  let _overviewScroll = 0;

  function showDashboard() {
    $('detail').style.display = 'none';
    $('overview').style.display = '';
    window.scrollTo(0, _overviewScroll);
    redrawAll();
    return tick();
  }

  function applyRoute() {
    const mod = parseHash();
    if (mod === currentModule) return;
    if (!currentModule) _overviewScroll = window.scrollY;
    // Reset transient per-module UI state when changing modules.
    qbSelected = new Set();
    _add = null;
    currentModule = mod;
    const done = mod ? showDetail() : showDashboard();
    syncNav();
    return done;
  }

  // Grow the tapped card into its detail view where the browser supports it.
  function navigate() {
    const next = parseHash();
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (next === currentModule) return;
    if (!document.startViewTransition || reduced) { applyRoute(); return; }
    const from = currentModule ? $('detail') : $('card-' + next);
    const to   = next ? $('detail') : $('card-' + currentModule);
    if (!from || !to) { applyRoute(); return; } // settings has no card to grow from
    from.style.viewTransitionName = 'tile';
    const vt = document.startViewTransition(async () => {
      from.style.viewTransitionName = '';
      const done = applyRoute();
      to.style.viewTransitionName = 'tile';
      await Promise.race([done, new Promise(r => setTimeout(r, 250))]);
    });
    const clear = () => { to.style.viewTransitionName = ''; };
    vt.finished.then(clear, clear);
  }

  // ── Navigation: module rail (desktop) and section dock (mobile) ──────────────

  const GROUPS = [
    ['all', 'All'], ['server', 'Server'], ['media', 'Media'], ['downloads', 'Downloads'], ['home', 'Home'],
  ];
  let _group = 'all';
  let _loaded = false; // true once the first stats payload has been drawn

  function setGroup(group) {
    _group = GROUPS.some(g => g[0] === group) ? group : 'all';
    try { localStorage.setItem('bd-group', _group); } catch (_) {}
    document.querySelector('.content').dataset.group = _group;
    _overviewScroll = 0;
    syncNav();
    if (currentModule) location.hash = '#/';
    else { window.scrollTo(0, 0); redrawAll(); }
  }

  // Only modules that are configured on the server appear in the navigation.
  function syncNav() {
    const live = [...document.querySelectorAll('.content > .card')].filter(c => c.style.display !== 'none');
    const has = new Set(live.map(c => c.dataset.group));
    if (_loaded && _group !== 'all' && !has.has(_group)) {
      _group = 'all';
      document.querySelector('.content').dataset.group = 'all';
    }
    const groups = GROUPS.filter(g => g[0] === 'all' || has.has(g[0]));
    const tab = ([id, label]) => '<button id="dock-' + id + '" data-goto="' + id + '" aria-pressed="' +
      (!currentModule && _group === id) + '">' + icon(id) + '<span>' + label + '</span></button>';
    $('settings-btn').toggleAttribute('aria-current', currentModule === 'settings');
    setHTML($('dock'), groups.map(tab).join(''));
    setHTML($('rail'),
      '<a href="#/" class="rail-item"' + (currentModule ? '' : ' aria-current="page"') + '>' + icon('all', 'card-logo line') + 'Overview</a>' +
      groups.slice(1).map(([id, label]) => '<h2>' + label + '</h2>' +
        [...document.querySelectorAll('[data-module][data-group="' + id + '"]')]
          .filter(c => c.style.display !== 'none')
          .sort((a, b) => MODULE_ORDER.indexOf(a.dataset.module) - MODULE_ORDER.indexOf(b.dataset.module))
          .map(c => '<a href="#/' + c.dataset.module + '" class="rail-item"' +
            (currentModule === c.dataset.module ? ' aria-current="page"' : '') + '>' +
            c.querySelector('.card-logo').outerHTML + MODULES[c.dataset.module].title + '</a>').join('')).join(''));
  }

  function fmtEta(secs) {
    if (!secs || secs >= 8640000) return '∞';
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    if (h) return h + 'h ' + m + 'm';
    if (m) return m + 'm ' + s + 's';
    return s + 's';
  }

  function statItem(label, value, cls) {
    return '<div class="detail-stat"><div class="detail-stat-label">' + esc(label) + '</div>' +
      '<div class="detail-stat-value' + (cls ? ' ' + cls : '') + '">' + value + '</div></div>';
  }

  function stateClass(state) {
    const s = (state || '').toLowerCase();
    if (s.includes('paused')) return 'pause';
    if (s.includes('dl') || s.includes('downloading') || s.includes('meta') || s.includes('alloc') || s.includes('check')) return 'dl';
    if (s.includes('up') || s.includes('seed')) return 'up';
    return '';
  }

  // ── Detail renderers ────────────────────────────────────────────────────────

  function gamemodeLabel(mc) {
    const g = (mc.gamemode || '').toLowerCase();
    if (!g) return '--';
    const label = g.charAt(0).toUpperCase() + g.slice(1);
    return mc.hardcore ? label + ' (hardcore)' : label;
  }

  function gamemodeClass(mc) {
    const g = (mc.gamemode || '').toLowerCase();
    if (mc.hardcore) return 'warn';
    if (g === 'creative') return 'accent';
    if (g === 'survival') return 'ok';
    return '';
  }

  function renderMinecraftDetail(mc) {
    if (!mc.online) {
      $('detail-meta').textContent = 'offline';
      setDetail('<div class="detail-section"><div class="empty">' +
        esc(mc.error || 'server unreachable') + '</div></div>');
      return;
    }
    $('detail-meta').textContent = mc.players_online + ' / ' + mc.players_max + ' online';
    const motdLines = (mc.motd || '').split('\n').map(l => '<div>' + esc(l) + '</div>').join('');
    const favHtml = mc.favicon ? '<img class="mc-favicon" src="' + mc.favicon + '" alt="">' : '';
    const stats =
      statItem('Gamemode', esc(gamemodeLabel(mc)), gamemodeClass(mc)) +
      statItem('Difficulty', esc(mc.difficulty || '--')) +
      statItem('Version', esc(mc.version || '--')) +
      statItem('Protocol', mc.protocol != null ? mc.protocol : '--') +
      statItem('Latency', mc.latency_ms != null ? mc.latency_ms + ' ms' : '--') +
      statItem('Players', mc.players_online + ' / ' + mc.players_max, 'accent') +
      statItem('Mods', mc.mod_count || 0) +
      statItem('PvP', mc.pvp ? 'yes' : 'no', mc.pvp ? 'warn' : '');

    const onlineOps = new Set((mc.online_op_names || []).map(n => n.toLowerCase()));
    const rcon = mc.rcon_available;

    const playerChips = (mc.players || []).map(p => {
      const isOp = onlineOps.has(p.toLowerCase());
      const opBadge = isOp ? '<span class="mc-op-badge" title="Operator">OP</span>' : '';
      const action = isOp ? 'deop' : 'op';
      const btnLabel = isOp ? 'Deop' : 'Op';
      const btn = rcon
        ? '<button class="mc-op-btn" data-action="' + action + '" data-player="' + esc(p) +
            '" title="' + (isOp ? 'Remove operator' : 'Make operator') + '">' + btnLabel + '</button>'
        : '';
      return '<span class="mc-player ' + (isOp ? 'mc-player-op' : '') + '">' +
        esc(p) + opBadge + btn + '</span>';
    }).join('');
    const hidden = mc.hidden_players > 0
      ? '<span class="mc-player mc-player-hidden">+' + mc.hidden_players + ' hidden</span>' : '';
    const playersBlock = playerChips + hidden || '<span class="empty">no players online</span>';

    const allOps = mc.ops || [];
    const opsBlock = allOps.length
      ? allOps.map(o => {
          const online = onlineOps.has(o.name.toLowerCase());
          return '<span class="mc-player ' + (online ? 'mc-player-op-online' : '') +
            '" title="level ' + o.level + (online ? ' · online' : '') + '">' +
            esc(o.name) + '<span class="mc-op-level">L' + o.level + '</span></span>';
        }).join('')
      : '<span class="empty">' + (mc.ops ? 'no ops defined' : 'mount MC_DATA_DIR to see ops') + '</span>';

    const mods = (mc.mods || []).map(m => '<div class="mod-chip">' + esc(m) + '</div>').join('') ||
      '<span class="empty">no mods</span>';

    // Build a diagnostic block explaining why ops/mods/gamemode might be
    // empty. Visible whenever MC_DATA_DIR is misconfigured or empty.
    const diag = mc.data_dir_diag || {};
    let diagHtml = '';
    if (!diag.configured) {
      diagHtml = '<div class="mc-diag warn">' +
        '<strong>MC_DATA_DIR is not set.</strong> Without it, the mod count, ' +
        'operator list, and gamemode cannot be read. ' +
        'In the Unraid template, MC_DATA_DIR must be an <em>environment variable</em> ' +
        '(text input), not a Path mount. Set it to a directory inside the container ' +
        '(typically under <code>/mnt/...</code>, which is already mounted read-only).' +
        '</div>';
    } else if (!diag.exists) {
      diagHtml = '<div class="mc-diag warn">' +
        '<strong>MC_DATA_DIR is set to <code>' + esc(diag.path) + '</code> but does not exist inside the container.</strong> ' +
        'The path must be reachable from inside the container (the dashboard mounts the host\'s <code>/mnt</code> read-only).' +
        '</div>';
    } else if (!diag.readable) {
      diagHtml = '<div class="mc-diag warn">' +
        '<strong>MC_DATA_DIR exists but is not readable.</strong> ' +
        'The dashboard runs as UID 1001, so make sure the directory is world-readable.' +
        '</div>';
    } else if (!diag.has_mods_dir && !diag.has_ops_json && !diag.has_properties) {
      diagHtml = '<div class="mc-diag warn">' +
        '<strong>MC_DATA_DIR is readable but contains no <code>mods/</code>, ' +
        '<code>ops.json</code>, or <code>server.properties</code>.</strong> ' +
        'Check the path (<code>' + esc(diag.path) + '</code>) really points at the Minecraft server\'s data dir.' +
        '</div>';
    }

    const playersHeader = '<h3>Online players' +
      (rcon ? '' : ' <span class="mc-rcon-hint">(set MC_RCON_PASSWORD to enable op/deop)</span>') +
      '</h3>';

    // Player count: recent samples from the payload plus 14 days from the server
    const recent = (mc.player_count_history || []).filter(Array.isArray);
    const hist = getHistory('/api/history/minecraft', repaintDetail);
    const longRun = (hist && hist.count_history) || [];
    const graphSection =
      (recent.length > 1 ? chartSection('Players, recent', 'mc-count-canvas') : '') +
      (longRun.length > 1 ? chartSection('Players, 14 days', 'mc-hist-canvas') : '');

    // Leaderboard
    const leaderboard = mc.player_leaderboard || [];
    const onlineSet = new Set((mc.players || []).map(p => p.toLowerCase()));
    const lbRows = leaderboard.map((entry, i) => {
      const online = onlineSet.has(entry.name.toLowerCase());
      return '<div class="mc-lb-row">' +
        '<span class="mc-lb-rank">#' + (i + 1) + '</span>' +
        '<span class="mc-lb-name">' + esc(entry.name) + '</span>' +
        (online ? '<span class="mc-lb-online">online</span>' : '') +
        '<span class="mc-lb-time">' + fmtGameTime(entry.seconds) + '</span>' +
        '</div>';
    }).join('');
    const lbSection = '<div class="detail-section"><h3>Leaderboard · time online</h3>' +
      (lbRows
        ? '<div class="mc-leaderboard">' + lbRows + '</div>'
        : '<div class="empty">no players tracked yet, accumulates while the server is running</div>') +
      '</div>';

    const rebuilt = setDetail(
      '<div class="detail-section">' +
        '<div class="mc-detail-banner">' + favHtml +
          '<div><div class="mc-detail-name">' + esc(mc.version || 'Minecraft Server') + '</div>' +
          '<div class="mc-motd">' + motdLines + '</div></div>' +
        '</div>' +
      '</div>' +
      (diagHtml ? '<div class="detail-section">' + diagHtml + '</div>' : '') +
      '<div class="detail-section"><div class="detail-stats">' + stats + '</div></div>' +
      graphSection +
      lbSection +
      '<div class="detail-section">' + playersHeader +
        '<div class="mc-players">' + playersBlock + '</div>' +
      '</div>' +
      '<div class="detail-section"><h3>Operators (' + allOps.length + ')</h3>' +
        '<div class="mc-players">' + opsBlock + '</div>' +
      '</div>' +
      '<div class="detail-section"><h3>Mods (' + (mc.mod_count || 0) + ')' +
        (mc.mod_source && mc.mod_source !== 'none'
          ? ' <span class="mc-rcon-hint">via ' + esc(mc.mod_source) + '</span>'
          : ' <span class="mc-rcon-hint">no source: SLP did not advertise mods and MC_DATA_DIR/mods is empty or missing</span>') +
        '</h3>' +
        (mc.mod_count > 0 ? '<div class="mods-grid">' + mods + '</div>' : '<div class="empty">No mods detected</div>') +
      '</div>');

    const players = (points) => ({ series: [{ label: 'Players', color: '--s3', points }], fmt: v => v.toFixed(0), zero: true, whole: true });
    mountChart('mc-count-canvas', players(recent));
    mountChart('mc-hist-canvas', players(longRun));

    if (!rebuilt) return;
    wireMcOpButtons();
  }

  function wireMcOpButtons() {
    document.querySelectorAll('.mc-op-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const action = btn.getAttribute('data-action');
        const player = btn.getAttribute('data-player');
        if (!confirm((action === 'op' ? 'Make ' : 'Remove operator from ') + player + '?')) return;
        btn.disabled = true;
        const original = btn.textContent;
        btn.textContent = '…';
        try {
          const r = await fetch('/api/minecraft/' + action, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ player }),
          });
          const data = await r.json().catch(() => ({}));
          if (r.ok && data.ok) {
            flashBtn(btn, '✓', 'ok', original);
            // Force a refresh so the button flips state.
            setTimeout(renderDetail, 800);
          } else {
            const msg = data.error || 'failed';
            flashBtn(btn, msg, 'warn', original);
            alert(action + ' failed: ' + msg);
            console.error('mc op action failed', data);
          }
        } catch (err) {
          flashBtn(btn, 'failed', 'warn', original);
          console.error(err);
        } finally {
          btn.disabled = false;
        }
      });
    });
  }

  // Track which torrent hashes the user has selected for bulk actions.
  // Cleared on each detail-view (re)entry so it doesn't leak between sessions.
  let qbSelected = new Set();

  function renderQbDetail(qb) {
    if (!qb.available) {
      $('detail-meta').textContent = 'unavailable';
      setDetail('<div class="detail-section"><div class="empty">' +
        esc(qb.error || 'qbittorrent unavailable') + '</div></div>');
      return;
    }
    $('detail-meta').textContent = qb.total + (qb.total === 1 ? ' torrent' : ' torrents');
    const stats =
      statItem('Down', fmtRate(qb.dl_speed), 'accent') +
      statItem('Up', fmtRate(qb.ul_speed), 'up') +
      statItem('Downloading', qb.downloading) +
      statItem('Seeding', qb.seeding) +
      statItem('Paused', qb.paused) +
      statItem('Total', qb.total) +
      statItem('Session down', fmtBytes(qb.dl_total || 0)) +
      statItem('Session up', fmtBytes(qb.ul_total || 0));

    // Drop selections for hashes that no longer exist (torrent removed upstream)
    const liveHashes = new Set((qb.torrents || []).map(t => t.hash));
    qbSelected = new Set([...qbSelected].filter(h => liveHashes.has(h)));

    const torrents = (qb.torrents || []).map(t => {
      const stCls = stateClass(t.state);
      const right = t.dl_speed > 0 ? '↓ ' + fmtRate(t.dl_speed) :
                    t.ul_speed > 0 ? '↑ ' + fmtRate(t.ul_speed) : '';
      const checked = qbSelected.has(t.hash) ? ' checked' : '';
      return '<div class="tor-item" data-hash="' + esc(t.hash) + '">' +
        '<div class="tor-row-top">' +
          '<label class="tor-select"><input type="checkbox" class="qb-select"' + checked +
            ' data-hash="' + esc(t.hash) + '" aria-label="select torrent"></label>' +
          '<div class="tor-name">' + esc(t.name) + '</div>' +
          '<div class="tor-row-actions">' +
            '<button class="qb-action-btn" data-action="recheck" data-hash="' + esc(t.hash) + '" title="Force recheck this torrent">Recheck</button>' +
            '<button class="qb-action-btn" data-action="reannounce" data-hash="' + esc(t.hash) + '" title="Reannounce this torrent to trackers">Reannounce</button>' +
          '</div>' +
        '</div>' +
        '<div class="tor-meta">' +
          '<span class="tor-state ' + stCls + '">' + esc(t.state) + '</span>' +
          '<span>' + fmtBytes(t.size) + ' · ratio ' + t.ratio + (t.category ? ' · ' + esc(t.category) : '') + '</span>' +
          '<span>' + right + (t.eta && t.eta < 8640000 ? ' · ETA ' + fmtEta(t.eta) : '') + '</span>' +
        '</div>' +
        '<div class="bar"><div class="bar-fill" style="width:' + t.progress + '%"></div></div>' +
      '</div>';
    }).join('') || '<div class="empty">no torrents</div>';

    const actionsBar =
      '<div class="qb-actions-bar">' +
        '<button class="qb-action-btn" data-action="recheck" data-target="all">Recheck all</button>' +
        '<button class="qb-action-btn" data-action="reannounce" data-target="all">Reannounce all</button>' +
        '<button class="qb-action-btn primary" data-action="recheck" data-target="selected">Recheck selected</button>' +
        '<button class="qb-action-btn primary" data-action="reannounce" data-target="selected">Reannounce selected</button>' +
        '<span class="qb-selected-count" id="qb-selected-count"></span>' +
      '</div>';

    const rebuilt = setDetail(
      '<div class="detail-section"><div class="detail-stats">' + stats + '</div></div>' +
      '<div class="detail-section"><h3>Torrents</h3>' + actionsBar +
        '<div class="tor-list">' + torrents + '</div></div>');

    updateQbSelectedCount();
    if (!rebuilt) return;
    wireQbActions();
  }

  function updateQbSelectedCount() {
    const el = $('qb-selected-count');
    if (!el) return;
    el.textContent = qbSelected.size
      ? qbSelected.size + ' selected'
      : 'no selection';
  }

  function wireQbActions() {
    document.querySelectorAll('.qb-select').forEach(cb => {
      cb.addEventListener('change', () => {
        const h = cb.getAttribute('data-hash');
        if (cb.checked) qbSelected.add(h); else qbSelected.delete(h);
        updateQbSelectedCount();
      });
    });
    document.querySelectorAll('.qb-action-btn').forEach(btn => {
      btn.addEventListener('click', () => qbDoAction(btn));
    });
  }

  async function qbDoAction(btn) {
    const action = btn.getAttribute('data-action');
    const target = btn.getAttribute('data-target');
    const hash = btn.getAttribute('data-hash');
    let hashes;
    if (hash) {
      hashes = [hash];
    } else if (target === 'selected') {
      if (qbSelected.size === 0) {
        flashBtn(btn, 'No selection', 'warn');
        return;
      }
      hashes = [...qbSelected];
    } else {
      hashes = 'all';
    }
    btn.disabled = true;
    const original = btn.textContent;
    btn.textContent = '…';
    try {
      const r = await fetch('/api/qbittorrent/' + action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hashes }),
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.ok) {
        flashBtn(btn, '✓', 'ok', original);
      } else {
        flashBtn(btn, 'failed', 'warn', original);
        console.error('qb action failed', data);
      }
    } catch (e) {
      flashBtn(btn, 'failed', 'warn', original);
      console.error(e);
    } finally {
      btn.disabled = false;
    }
  }

  function flashBtn(btn, msg, cls, restore) {
    btn.textContent = msg;
    btn.classList.add('flash-' + cls);
    setTimeout(() => {
      btn.classList.remove('flash-' + cls);
      if (restore !== undefined) btn.textContent = restore;
    }, 1200);
  }

  function renderSabDetail(sab) {
    if (!sab.available) {
      $('detail-meta').textContent = 'unavailable';
      setDetail('<div class="detail-section"><div class="empty">' +
        esc(sab.error || 'sabnzbd unavailable') + '</div></div>');
      return;
    }
    $('detail-meta').textContent = sab.status + ' · ' + sab.queue_count + (sab.queue_count === 1 ? ' item' : ' items');
    const stats =
      statItem('Status', esc(sab.status), sab.paused ? 'warn' : 'ok') +
      statItem('Speed', (sab.speed || '0') + '/s', 'accent') +
      statItem('Size left', esc(sab.size_left || '0 B')) +
      statItem('Time left', esc(sab.time_left || '--')) +
      statItem('Queue', sab.queue_count) +
      statItem('Disk free (incomplete)', esc(sab.diskspace1 || '--') + ' GB') +
      statItem('Disk free (complete)', esc(sab.diskspace2 || '--') + ' GB');

    const slots = (sab.slots || []).map(s => {
      const pct = s.percent.toFixed(0);
      return '<div class="slot-item">' +
        '<div class="slot-name">' + esc(s.filename) + '</div>' +
        '<div class="slot-meta">' +
          '<span>' + esc(s.status) + (s.category ? ' · ' + esc(s.category) : '') + '</span>' +
          '<span>' + esc(s.size_left || '') + ' / ' + esc(s.size || '') + '</span>' +
          '<span>ETA ' + esc(s.time_left || '--') + '</span>' +
        '</div>' +
        '<div class="bar"><div class="bar-fill ' + barClass(s.percent) + '" style="width:' + pct + '%"></div></div>' +
      '</div>';
    }).join('') || '<div class="empty">queue empty</div>';

    setDetail('<div class="detail-section"><div class="detail-stats">' + stats + '</div></div>' +
      '<div class="detail-section"><h3>Queue</h3><div class="slot-list">' + slots + '</div></div>');
  }

  // ── Finding and adding titles (Sonarr and Radarr) ────────────────────────────

  const ADDERS = {
    sonarr: { name: 'Sonarr', heading: 'Add a TV show', noun: 'show' },
    radarr: { name: 'Radarr', heading: 'Add a movie', noun: 'movie' },
  };
  const MONITOR = [['all', 'All episodes'], ['future', 'Future episodes only'], ['firstSeason', 'First season'], ['pilot', 'Pilot only']];
  let _add = null;       // search state for the open page, dropped on leaving it
  let _focusAdd = false; // set when the page was opened from a card's Add button

  const newAdder = (service) => ({ service, term: '', busy: '', error: '', results: null, options: null, open: null, choice: {}, added: new Set() });

  // The last quality, folder and monitor choice, kept in this browser.
  function savedChoice(service) {
    try { return JSON.parse(localStorage.getItem('bd-add-' + service)) || {}; } catch (_) { return {}; }
  }

  // The search box stays put while polls refresh the list under it.
  function setArrDetail(service, html) {
    if (!_add || _add.service !== service) _add = newAdder(service);
    const a = ADDERS[service];
    const rebuilt = setDetail(
      '<div class="detail-section adder" id="adder"><h3><label for="add-term">' + a.heading + '</label></h3>' +
        '<form class="add-search" id="add-search" role="search"><input id="add-term" type="search" maxlength="200" autocomplete="off" placeholder="Search by title">' +
        '<button type="submit" class="save">Search</button></form><div id="add-results" aria-live="polite"></div></div>' +
      '<div class="arr-body" id="arr-body"></div>');
    if (rebuilt) { $('add-term').value = _add.term; drawAdder(); }
    if (_focusAdd) { _focusAdd = false; $('add-term').focus(); }
    setHTML($('arr-body'), html);
  }

  function drawAdder() {
    const s = _add;
    if (!s || !$('add-results')) return;
    let html = s.open === null ? addError() : ''; // otherwise shown in the open form
    if (s.busy === 'search') html += empty('Searching…');
    else if (s.results && !s.results.length) html += empty('Nothing found. Check the spelling or add the year.');
    else if (s.results) html += '<div class="add-list">' + s.results.map(addResult).join('') + '</div>';
    setHTML($('add-results'), html);
  }

  const addError = () => _add.error ? '<p class="add-error" role="alert">' + esc(_add.error) + '</p>' : '';

  function addResult(r) {
    const s = _add, tv = s.service === 'sonarr';
    const facts = [r.year, r.network, tv && r.seasons ? plural(r.seasons, 'season') : '', r.runtime ? r.runtime + ' min' : ''].filter(Boolean);
    const open = s.open === r.id;
    const action = s.added.has(r.id) ? '<span class="sonarr-badge downloaded">Added</span>'
      : r.in_library ? '<span class="sonarr-badge">In library</span>'
      : open ? '' : '<button type="button" class="qb-action-btn primary" data-add-open="' + r.id + '" aria-label="Add ' + esc(r.title) + '">Add</button>';
    return '<div class="sonarr-detail-ep">' +
      '<div class="poster"><span aria-hidden="true">' + esc((r.title || '?').charAt(0)) + '</span>' +
        (r.poster ? '<img src="/api/' + s.service + '/poster/' + r.id + '" alt="" loading="lazy" decoding="async">' : '') + '</div>' +
      '<div><div class="sonarr-episode"><div class="sonarr-left"><span class="sonarr-show">' + esc(r.title) + '</span>' +
        '<span class="sonarr-ep-title">' + esc(facts.join(', ')) + '</span></div>' + action + '</div>' +
        (r.overview ? '<div class="sonarr-detail-overview add-overview">' + esc(r.overview) + '</div>' : '') +
        (open ? addForm() : '') + '</div></div>';
  }

  function addForm() {
    const s = _add, o = s.options, c = s.choice;
    if (!o) return empty('Loading options…');
    if (!o.folders.length) return empty('No root folder is set up in ' + ADDERS[s.service].name + '. Add one there first.');
    const select = (name, label, list) => '<div class="field"><label for="add-' + name + '">' + label + '</label><select id="add-' + name + '" name="' + name + '">' +
      list.map(([v, text]) => '<option value="' + esc(v) + '"' + (String(v) === String(c[name]) ? ' selected' : '') + '>' + esc(text) + '</option>').join('') + '</select></div>';
    return '<form class="add-form" id="add-form">' +
      select('profile', 'Quality', o.profiles.map(p => [p.id, p.name])) +
      select('folder', 'Folder', o.folders.map(f => [f.path, f.path + (f.free != null ? ' (' + fmtBytes(f.free) + ' free)' : '')])) +
      (s.service === 'sonarr' ? select('monitor', 'Monitor', MONITOR) : '') +
      '<label class="add-check"><input type="checkbox" name="search"' + (c.search === false ? '' : ' checked') + '>Search for it straight away</label>' + addError() +
      '<div class="set-save"><button type="submit" class="save"' + (s.busy ? ' disabled' : '') + '>' + (s.busy ? 'Adding…' : 'Add ' + ADDERS[s.service].noun) + '</button>' +
        '<button type="button" class="link" data-add-cancel>Cancel</button></div></form>';
  }

  // Fetch JSON, turning any failure into a message worth showing.
  async function arrFetch(url, init) {
    let r;
    try { r = await fetch(url, { cache: 'no-store', ...init }); }
    catch (_) { throw new Error('Could not reach the dashboard.'); }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || 'Something went wrong (HTTP ' + r.status + ').');
    return data;
  }

  // Runs one step at a time. If the user leaves the page, _add is replaced and
  // the late answer only touches the old state.
  async function addStep(busy, step) {
    const s = _add;
    s.busy = busy; s.error = '';
    drawAdder();
    try { await step(s); } catch (e) { s.error = e.message; }
    s.busy = '';
    if (s === _add) drawAdder();
  }

  function wireAdder() {
    document.querySelectorAll('.card-add').forEach(a => a.addEventListener('click', (e) => {
      if (_layoutUnlocked) e.preventDefault(); else _focusAdd = true;
    }));
    const body = $('detail-body');
    body.addEventListener('input', (e) => { if (e.target.id === 'add-term' && _add) _add.term = e.target.value; });
    body.addEventListener('change', (e) => {
      if (!e.target.closest('#add-form')) return;
      _add.choice[e.target.name] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    });
    body.addEventListener('click', (e) => {
      if (!e.target.closest('#adder') || _add.busy) return;
      const btn = e.target.closest('[data-add-open]');
      if (btn) {
        _add.open = Number(btn.dataset.addOpen);
        addStep('options', async (s) => {
          if (!s.options) {
            try { s.options = await arrFetch('/api/' + s.service + '/options'); }
            catch (err) { s.open = null; throw err; }
          }
          // Start from the last choice, unless it no longer exists.
          const last = { ...savedChoice(s.service), ...s.choice }, o = s.options;
          const keep = (list, v) => list.map(String).includes(String(v)) ? v : list[0];
          s.choice = { search: last.search !== false, monitor: keep(MONITOR.map(m => m[0]), last.monitor),
            profile: keep(o.profiles.map(p => p.id), last.profile), folder: keep(o.folders.map(f => f.path), last.folder) };
        });
      } else if (e.target.closest('[data-add-cancel]')) {
        _add.open = null;
        _add.error = '';
        drawAdder();
      }
    });
    body.addEventListener('submit', (e) => {
      if (e.target.id !== 'add-search' && e.target.id !== 'add-form') return;
      e.preventDefault();
      if (_add.busy) return;
      if (e.target.id === 'add-search') {
        const term = _add.term.trim();
        if (!term) return;
        _add.open = null;
        addStep('search', async (s) => {
          s.results = null;
          s.results = (await arrFetch('/api/' + s.service + '/search?term=' + encodeURIComponent(term))).results;
        });
        return;
      }
      addStep('add', async (s) => {
        const id = s.open, c = s.choice;
        const payload = { id, profile: Number(c.profile), folder: c.folder, search: c.search };
        if (s.service === 'sonarr') payload.monitor = c.monitor;
        await arrFetch('/api/' + s.service + '/add', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
        });
        s.added.add(id);
        s.open = null;
        try { localStorage.setItem('bd-add-' + s.service, JSON.stringify(c)); } catch (_) {}
      });
    });
  }

  // ── Radarr ───────────────────────────────────────────────────────────────────

  // Same shape as an episode, so posters and the banner are shared with Sonarr.
  const asItem = (m) => ({ service: 'radarr', series_id: m.id, show: m.title, day_label: m.day_label, air_date: m.date,
    title: '', network: m.studio, runtime: m.runtime });

  function renderRadarr(radarr) {
    const list = $('radarr-list');
    $('radarr-count').textContent = '';
    if (!radarr.available) { setHTML(list, empty('Radarr unavailable' + (radarr.error ? ': ' + esc(radarr.error) : ''))); return; }
    if (!radarr.movies.length) { setHTML(list, empty('No releases in the next 60 days')); return; }
    const lead = radarr.movies.find(m => !m.downloaded) || radarr.movies[0];
    const rest = radarr.movies.filter(m => m !== lead);
    setHTML(list, nextUp({ first: asItem(lead), code: lead.release, got: lead.downloaded }) + (rest.length ? '<div class="shelf">' + rest.map(m =>
      '<div class="shelf-item">' + poster(asItem(m), m.downloaded) + '<b title="' + esc(m.title) + '">' + esc(m.title) + '</b>' +
      '<span>' + m.release + '</span><small>' + esc(shortDay(asItem(m))) + '</small></div>').join('') + '</div>' : ''));
  }

  function renderRadarrDetail(radarr) {
    if (!radarr.available) {
      $('detail-meta').textContent = 'unavailable';
      setArrDetail('radarr', '<div class="detail-section">' + empty(esc(radarr.error || 'Radarr unavailable')) + '</div>');
      return;
    }
    const movies = radarr.movies;
    $('detail-meta').textContent = plural(movies.length, 'release') + ' · next 60 days';
    if (!movies.length) { setArrDetail('radarr', '<div class="detail-section">' + empty('No releases in the next 60 days') + '</div>'); return; }
    const lead = movies.find(m => !m.downloaded) || movies[0];
    setArrDetail('radarr', nextUp({ first: asItem(lead), code: lead.release, got: lead.downloaded }) +
      '<div class="detail-section"><h3>Upcoming releases</h3>' + movies.map(m =>
        '<div class="sonarr-detail-ep">' + poster(asItem(m), false) + '<div><div class="sonarr-episode">' +
          '<div class="sonarr-left"><span class="sonarr-show">' + esc(m.title) + (m.year ? ' (' + m.year + ')' : '') + '</span>' +
            '<span class="sonarr-ep-title">' + m.release + ', ' + esc(shortDay(asItem(m))) + '</span></div>' +
          '<span class="sonarr-badge' + (m.downloaded ? ' downloaded">Downloaded' : '">Upcoming') + '</span></div>' +
          (m.overview ? '<div class="sonarr-detail-overview">' + esc(m.overview) + '</div>' : '') +
        '</div></div>').join('') + '</div>');
  }

  function renderSonarrDetail(sonarr) {
    if (!sonarr.available) {
      $('detail-meta').textContent = 'unavailable';
      setArrDetail('sonarr', '<div class="detail-section"><div class="empty">' +
        esc(sonarr.error || 'sonarr unavailable') + '</div></div>');
      return;
    }
    const eps = sonarr.episodes || [];
    const downloaded = eps.filter(e => e.downloaded).length;
    $('detail-meta').textContent = eps.length + (eps.length === 1 ? ' episode' : ' episodes') +
      ' · next 14 days';

    const stats =
      statItem('Total episodes', eps.length) +
      statItem('Downloaded', downloaded, 'ok') +
      statItem('Upcoming', eps.length - downloaded, 'warn') +
      statItem('Unique shows', new Set(eps.map(e => e.show)).size);

    let body = '<div class="detail-section"><div class="detail-stats">' + stats + '</div></div>';
    if (!eps.length) {
      body += '<div class="detail-section"><div class="empty">no episodes in the next 14 days</div></div>';
    } else {
      const days = [], dayMap = {};
      eps.forEach(ep => {
        if (!dayMap[ep.air_date]) { dayMap[ep.air_date] = []; days.push(ep.air_date); }
        dayMap[ep.air_date].push(ep);
      });
      const groups = groupEpisodes(eps);
      body += nextUp(groups.find(g => !g.got) || groups[0]);
      body += days.map(d => {
        const items = dayMap[d].map(ep => {
          const epNum = epCode(ep.season, ep.episode);
          const badge = ep.downloaded
            ? '<span class="sonarr-badge downloaded">Downloaded</span>'
            : '<span class="sonarr-badge upcoming">Upcoming</span>';
          const overview = ep.overview
            ? '<div class="sonarr-detail-overview">' + esc(ep.overview) + '</div>' : '';
          return '<div class="sonarr-detail-ep">' + poster(ep, false) + '<div>' +
            '<div class="sonarr-episode">' +
              '<div class="sonarr-left">' +
                '<span class="sonarr-show">' + esc(ep.show) + (ep.network ? ' · ' + esc(ep.network) : '') + '</span>' +
                '<span class="sonarr-ep-title">' + esc(ep.title) + '</span>' +
              '</div>' +
              '<div class="sonarr-right"><span class="sonarr-ep-num">' + epNum + '</span>' + badge + '</div>' +
            '</div>' +
            overview +
          '</div></div>';
        }).join('');
        return '<div class="detail-section"><h3>' + esc(dayMap[d][0].day_label) + '</h3>' + items + '</div>';
      }).join('');
    }
    setArrDetail('sonarr', body);
  }

  function renderPlexDetail(plex) {
    if (!plex.available) {
      $('detail-meta').textContent = 'unavailable';
      setDetail('<div class="detail-section"><div class="empty">' +
        esc(plex.error || 'plex unavailable') + '</div></div>');
      return;
    }
    const sessions = plex.sessions || [];
    $('detail-meta').textContent = sessions.length + (sessions.length === 1 ? ' stream' : ' streams');
    const transcoding = sessions.filter(s => s.transcoding).length;

    const stats =
      statItem('Active streams', sessions.length, 'accent') +
      statItem('Direct play', sessions.length - transcoding, 'ok') +
      statItem('Transcoding', transcoding, transcoding ? 'warn' : '') +
      statItem('Paused', sessions.filter(s => s.state === 'paused').length);

    let body = '<div class="detail-section"><div class="detail-stats">' + stats + '</div></div>';
    if (!sessions.length) {
      body += '<div class="detail-section"><div class="empty">no active streams</div></div>';
    } else {
      const items = sessions.map(s => {
        let title = s.title;
        let subtitle = '';
        if (s.show) {
          const epNum = (s.season != null && s.episode != null)
            ? 'S' + String(s.season).padStart(2, '0') + 'E' + String(s.episode).padStart(2, '0') + ' · ' : '';
          title = s.show;
          subtitle = epNum + s.title;
        } else if (s.year) {
          subtitle = String(s.year);
        }
        const dur = s.duration ? Math.floor(s.duration / 60000) + ' min' : '';
        const tags = [
          '<span class="plex-tag">' + esc(s.type || 'media') + '</span>',
          s.library ? '<span class="plex-tag">' + esc(s.library) + '</span>' : '',
          s.transcoding
            ? '<span class="plex-tag warn">transcode: ' + esc(s.video_decision) + '/' + esc(s.audio_decision) + '</span>'
            : '<span class="plex-tag ok">direct play</span>',
          s.state === 'paused' ? '<span class="plex-tag warn">paused</span>' : '',
        ].filter(Boolean).join('');
        return '<div class="plex-detail-session">' +
          '<div class="plex-detail-title">' + esc(title) + '</div>' +
          (subtitle ? '<div class="plex-detail-subtitle">' + esc(subtitle) + '</div>' : '') +
          '<div class="plex-meta"><span>' + esc(s.user) + ' · ' + esc(s.player) +
            (s.platform ? ' (' + esc(s.platform) + ')' : '') + '</span>' +
            '<span>' + s.progress_pct + '%' + (dur ? ' of ' + dur : '') + '</span></div>' +
          '<div class="bar"><div class="bar-fill" style="width:' + s.progress_pct + '%"></div></div>' +
          '<div class="plex-detail-tags">' + tags + '</div>' +
        '</div>';
      }).join('');
      body += '<div class="detail-section"><h3>Sessions</h3>' + items + '</div>';
    }
    setDetail(body);
  }

  // ── System drilldown renderers ───────────────────────────────────────────────

  function renderResourcesDetail(data) {
    const cpu = data.cpu || {};
    const mem = data.memory || {};
    $('detail-meta').textContent = 'CPU ' + (cpu.percent || 0).toFixed(0) + '% · MEM ' + (mem.percent || 0).toFixed(0) + '%';

    const statsHtml =
      statItem('CPU', (cpu.percent || 0).toFixed(0) + '%', barClass(cpu.percent || 0)) +
      statItem('Frequency', cpu.freq_mhz ? (cpu.freq_mhz / 1000).toFixed(2) + ' GHz' : '--') +
      statItem('Cores', (cpu.cores || '--') + ' / ' + (cpu.threads || '--') + 't') +
      statItem('Load avg', (cpu.load_1m || 0).toFixed(2) + ' · ' + (cpu.load_5m || 0).toFixed(2) + ' · ' + (cpu.load_15m || 0).toFixed(2)) +
      statItem('Memory', fmtBytes(mem.used) + ' / ' + fmtBytes(mem.total), barClass(mem.percent || 0)) +
      statItem('Available', fmtBytes(mem.available)) +
      (mem.swap_total > 0 ? statItem('Swap', fmtBytes(mem.swap_used) + ' / ' + fmtBytes(mem.swap_total) + ' (' + (mem.swap_percent || 0).toFixed(0) + '%)') : '');

    const hist = getHistory('/api/history/system', repaintDetail) || {};
    const has = (k) => hist[k] && hist[k].length > 1;
    setDetail(
      '<div class="detail-section"><div class="detail-stats">' + statsHtml + '</div></div>' +
      (has('cpu') ? chartSection('CPU, 14 days', 'cpu-hist-canvas') : '') +
      (has('mem') ? chartSection('Memory, 14 days', 'mem-hist-canvas') : ''));
    const pct = v => v.toFixed(0) + '%';
    if (has('cpu')) mountChart('cpu-hist-canvas', { series: [{ label: 'CPU', color: '--s4', points: hist.cpu }], fmt: pct, zero: true });
    if (has('mem')) mountChart('mem-hist-canvas', { series: [{ label: 'Memory', color: '--s1', points: hist.mem }], fmt: pct, zero: true, max: 100 });
  }

  function renderUnifiDetail(data) {
    if (!data.available) {
      $('detail-meta').textContent = 'unavailable';
      setDetail('<div class="detail-section"><div class="empty">' +
        esc(data.error || 'UniFi unavailable') + '</div></div>');
      return;
    }

    $('detail-meta').textContent = data.clients + ' clients';

    const hasWan = data.wan_status != null;
    let statsHtml =
      statItem('Clients', data.clients) +
      statItem('Devices', data.ap_online + ' / ' + data.ap_total + ' online');
    if (hasWan) {
      const wanCls = data.wan_status === 'ok' ? 'ok' : 'crit';
      statsHtml =
        statItem('WAN', data.wan_status === 'ok' ? 'connected' : 'error', wanCls) +
        (data.wan_ip ? statItem('WAN IP', data.wan_ip) : '') +
        statItem('↓ Down', fmtRate(data.wan_down_bps), 'accent') +
        statItem('↑ Up',   fmtRate(data.wan_up_bps),   'up') +
        statsHtml;
    }

    let body = '<div class="detail-section"><div class="detail-stats">' + statsHtml + '</div></div>';

    const clients = data.client_list || [];
    if (clients.length) {
      body += '<div class="detail-section"><h3>Clients (' + clients.length + ')</h3>' +
        '<div class="iface-list">' +
        clients.map(c => {
          const type = icon(c.type === 'wireless' ? 'wifi' : 'wired');
          const rssi = c.rssi != null ? ' · ' + c.rssi + ' dBm' : '';
          const hasRates = (c.dl_bps || 0) > 0 || (c.ul_bps || 0) > 0;
          const rateStr = hasRates
            ? fmtRate(c.dl_bps) + ' ↓ · ' + fmtRate(c.ul_bps) + ' ↑'
            : fmtBytes(c.dl_bytes || 0) + ' ↓ · ' + fmtBytes(c.ul_bytes || 0) + ' ↑';
          return '<div class="iface-item">' +
            '<div class="iface-head">' +
              '<span class="iface-name">' + type + ' ' + esc(c.hostname || c.ip || '--') + '</span>' +
              '<span class="iface-rates">' + rateStr + '</span>' +
            '</div>' +
            (c.ip ? '<div class="iface-totals">' + esc(c.ip) + rssi + '</div>' : '') +
          '</div>';
        }).join('') +
        '</div></div>';
    }

    const devices = data.device_list || [];
    if (devices.length) {
      body += '<div class="detail-section"><h3>Devices (' + devices.length + ')</h3>' +
        '<div class="iface-list">' +
        devices.map(d => {
          const statusCls = d.online ? 'dot dot-on' : 'dot dot-off';
          let html = '<div class="iface-item">' +
            '<div class="iface-head">' +
              '<span class="iface-name"><span class="' + statusCls + '" style="margin-right:6px"></span>' + esc(d.name) + '</span>' +
              '<span class="iface-rates">' + esc(d.model || d.type || '') + '</span>' +
            '</div>' +
            (d.version ? '<div class="iface-totals">v' + esc(d.version) + (d.clients ? ' · ' + d.clients + ' clients' : '') + '</div>' : '');

          if (d.snmp) {
            const s = d.snmp;
            if (s.uptime) {
              html += '<div class="iface-totals" style="color:var(--ink-2)">uptime ' + fmtUptime(s.uptime) + (s.sysname ? ' · ' + esc(s.sysname) : '') + '</div>';
            }
            const ifaces = (s.interfaces || []).filter(i => i.up || i.in_bytes > 0 || i.out_bytes > 0);
            if (ifaces.length) {
              html += '<div class="iface-list" style="margin-top:4px;border-top:1px solid var(--line)">' +
                ifaces.map(iface => {
                  const portDot = iface.up ? 'dot dot-on' : 'dot dot-off';
                  const speed = iface.speed_bps >= 1e9 ? (iface.speed_bps / 1e9).toFixed(0) + 'G'
                              : iface.speed_bps >= 1e6 ? (iface.speed_bps / 1e6).toFixed(0) + 'M'
                              : '';
                  const hasRates = (iface.in_bps || 0) > 0 || (iface.out_bps || 0) > 0;
                  const trafficStr = hasRates
                    ? fmtRate(iface.in_bps) + ' ↓ · ' + fmtRate(iface.out_bps) + ' ↑'
                    : fmtBytes(iface.in_bytes) + ' ↓ · ' + fmtBytes(iface.out_bytes) + ' ↑';
                  const errStr = (iface.in_err || iface.out_err)
                    ? '<div class="iface-totals" style="color:var(--crit)">' + iface.in_err + ' in err · ' + iface.out_err + ' out err</div>'
                    : '';
                  return '<div class="iface-item">' +
                    '<div class="iface-head">' +
                      '<span class="iface-name"><span class="' + portDot + '" style="margin-right:4px"></span>' +
                        esc(iface.name) + (speed ? ' <span class="meta-dim">' + speed + '</span>' : '') + '</span>' +
                      '<span class="iface-rates">' + trafficStr + '</span>' +
                    '</div>' + errStr +
                  '</div>';
                }).join('') +
              '</div>';
            }
          }

          html += '</div>';
          return html;
        }).join('') +
        '</div></div>';
    }

    setDetail(body);
  }

  function renderCabinetDetail(data) {
    if (!data.available) {
      $('detail-meta').textContent = 'unavailable';
      setDetail('<div class="detail-section"><div class="empty">' +
        esc(data.error || 'sensor unavailable') + '</div></div>');
      return;
    }

    const stale = data.stale ? ' (last reading)' : '';
    $('detail-meta').textContent = data.temperature_c.toFixed(1) + '°C · ' + data.humidity.toFixed(0) + '%' + stale;

    const hist = getHistory('/api/history/cabinet', repaintDetail) || {};
    const has = (k) => hist[k] && hist[k].length > 1;
    setDetail(
      '<div class="detail-section"><div class="detail-stats">' +
        statItem('Temperature', data.temperature_c.toFixed(1) + '°C') +
        statItem('Humidity',    data.humidity.toFixed(1) + '%') +
      '</div></div>' +
      (has('temp') ? chartSection('Temperature, 24 hours', 'cab-temp-canvas') : '') +
      (has('humidity') ? chartSection('Humidity, 24 hours', 'cab-hum-canvas') : ''));
    if (has('temp')) mountChart('cab-temp-canvas', { series: [{ label: 'Temperature', color: '--s2', points: hist.temp }], fmt: v => v.toFixed(1) + '°' });
    if (has('humidity')) mountChart('cab-hum-canvas', { series: [{ label: 'Humidity', color: '--s1', points: hist.humidity }], fmt: v => v.toFixed(0) + '%' });
  }

  function renderTempsDetail(data) {
    const sensors = data.sensors || [];
    const fans    = data.fans    || [];

    const fanLabel = fans.length ? ' · ' + fans.length + (fans.length === 1 ? ' fan' : ' fans') : '';
    $('detail-meta').textContent = sensors.length + (sensors.length === 1 ? ' sensor' : ' sensors') + fanLabel;

    let body = '';

    if (sensors.length === 0) {
      body = '<div class="detail-section"><div class="empty">no sensors detected (mount /sys in container)</div></div>';
      setDetail(body);
      return;
    }

    // Stats row
    const hottest = sensors.reduce((a, b) => b.current > a.current ? b : a);
    const statsHtml =
      statItem('Sensors', sensors.length) +
      statItem('Hottest', esc(hottest.label) + ' · ' + hottest.current.toFixed(1) + '°C',
               tempClass(hottest.current, hottest.high, hottest.critical)) +
      statItem('Fans', fans.length);
    body += '<div class="detail-section"><div class="detail-stats">' + statsHtml + '</div></div>';

    // Live trend. The palette holds 8 colours, so further sensors are list only.
    const charted = sensors.slice(0, SERIES_VARS.length);
    const hist = getHistory('/api/history/system', repaintDetail);
    const longRun = (hist && hist.temp) || [];
    if (tempHistory.length > 1) {
      body += chartSection('Live', 'temp-detail-canvas', legendHtml(charted.map((s, i) =>
        [s.label, SERIES_VARS[i], s.current.toFixed(1) + '°C', tempClass(s.current, s.high, s.critical)])), true);
    }
    if (longRun.length > 1) body += chartSection('14 days', 'temp-hist-canvas');

    // Full sensor list
    body += '<div class="detail-section"><h3>Sensors (' + sensors.length + ')</h3>' +
      '<div class="sensor-detail-list">' +
      sensors.map((s, si) => {
        const color = SERIES_VARS[si] ? 'var(' + SERIES_VARS[si] + ')' : 'var(--ink-3)';
        const cls = tempClass(s.current, s.high, s.critical);
        const limits = [
          s.high     ? 'high ' + s.high + '°C'     : '',
          s.critical ? 'crit ' + s.critical + '°C' : '',
        ].filter(Boolean).join(' · ');
        return '<div class="sensor-detail-item">' +
          '<span class="sensor-detail-dot" style="background:' + color + '"></span>' +
          '<span class="sensor-detail-chip">' + esc(s.chip) + '</span>' +
          '<span class="sensor-detail-label">' + esc(s.label) + '</span>' +
          '<span class="sensor-detail-temp ' + cls + '">' + s.current.toFixed(1) + '°C</span>' +
          (limits ? '<span class="sensor-detail-limits">' + esc(limits) + '</span>' : '') +
          '</div>';
      }).join('') +
      '</div></div>';

    // Fan list
    if (fans.length) {
      body += '<div class="detail-section"><h3>Fans (' + fans.length + ')</h3>' +
        '<div class="fan-detail-list">' +
        fans.map(f => {
          return '<div class="fan-detail-item">' +
            '<span class="fan-detail-label">' + esc(f.label) + '</span>' +
            '<span class="fan-detail-rpm">' + f.rpm.toLocaleString() + ' RPM</span>' +
            '</div>';
        }).join('') +
        '</div></div>';
    }

    setDetail(body);
    const deg = v => v.toFixed(0) + '°';
    if (tempHistory.length > 1) {
      mountChart('temp-detail-canvas', {
        series: charted.map((s, i) => ({ label: s.label, color: SERIES_VARS[i], points: tempHistory.map(f => [f[0], f[1][s.label]]) })),
        fmt: deg,
      });
    }
    if (longRun.length > 1) mountChart('temp-hist-canvas', { series: [{ label: 'Temperature', color: '--s2', points: longRun }], fmt: deg });
  }

  function renderNetworkDetail(data) {
    const ifaces = data.interfaces || [];
    $('detail-meta').textContent = ifaces.length + (ifaces.length === 1 ? ' interface' : ' interfaces');

    const statsHtml =
      statItem('↓ Down', fmtRate(data.rate_recv_bps), 'accent') +
      statItem('↑ Up',   fmtRate(data.rate_sent_bps), 'up') +
      statItem('Interfaces', ifaces.length) +
      (data.total_bytes_recv ? statItem('Total received', fmtBytes(data.total_bytes_recv)) : '') +
      (data.total_bytes_sent ? statItem('Total sent',     fmtBytes(data.total_bytes_sent)) : '');

    let body = '<div class="detail-section"><div class="detail-stats">' + statsHtml + '</div></div>';

    const hist = getHistory('/api/history/system', repaintDetail) || {};
    const longRun = hist.net_recv && hist.net_recv.length > 1;
    const legend = legendHtml([['Down', '--down'], ['Up', '--up']]);
    if (netHistory.length > 1) body += chartSection('Live', 'net-detail-canvas', legend, true);
    if (longRun) body += chartSection('14 days', 'net-hist-canvas', legend);

    // Per-interface breakdown
    if (ifaces.length) {
      body += '<div class="detail-section"><h3>Interfaces</h3>' +
        '<div class="iface-list">' +
        ifaces.map(iface => {
          return '<div class="iface-item">' +
            '<div class="iface-head">' +
              '<span class="iface-name">' + esc(iface.name) + '</span>' +
              '<span class="iface-rates">' +
                '↓ ' + fmtRate(iface.rate_recv_bps || 0) +
                ' &nbsp; ↑ ' + fmtRate(iface.rate_sent_bps || 0) +
              '</span>' +
            '</div>' +
            '<div class="iface-totals">' +
              'recv ' + fmtBytes(iface.bytes_recv || 0) +
              ' · sent ' + fmtBytes(iface.bytes_sent || 0) +
            '</div>' +
            '</div>';
        }).join('') +
        '</div></div>';
    }

    setDetail(body);
    const spec = (recv, sent) => ({
      series: [{ label: 'Down', color: '--down', points: recv }, { label: 'Up', color: '--up', points: sent }],
      fmt: fmtRate, zero: true, bytes: true,
    });
    if (netHistory.length > 1) mountChart('net-detail-canvas', spec(netHistory.map(f => [f[0], f[1]]), netHistory.map(f => [f[0], f[2]])));
    if (longRun) mountChart('net-hist-canvas', spec(hist.net_recv, hist.net_sent || []));
  }

  function _deviceIcon(type) {
    const t = (type || '').toLowerCase();
    return icon({ smartphone: 'phone', tablet: 'phone', computer: 'computer', speaker: 'speaker', tv: 'tv',
      automobile: 'car', gameconsole: 'game' }[t] || 'music');
  }

  function _timeAgo(iso) {
    const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
    if (diff < 1)  return 'just now';
    if (diff < 60) return diff + 'm ago';
    const h = Math.floor(diff / 60);
    if (h < 24)    return h + 'h ago';
    return Math.floor(h / 24) + 'd ago';
  }

  function renderSpotifyDetail(data) {
    const pb = data.playback || {};

    if (!pb.authorized) {
      $('detail-meta').textContent = 'not authorised';
      setDetail('<div class="detail-section"><div class="spotify-auth">' +
          '<p>Authorise Brainless-Dash to read and control Spotify playback.</p>' +
          '<a href="/api/spotify/auth" class="spotify-auth-btn">Connect Spotify</a>' +
        '</div></div>');
      return;
    }

    if (!pb.active) {
      _spPlaying = false;
      $('detail-meta').textContent = 'idle';

      // Still render recently played and devices when idle
      const idleDevices = data.devices || [];
      const idleRecent  = data.recently_played || [];
      let idleBody = '<div class="detail-section"><div class="spotify-idle">No active playback</div></div>';

      if (idleDevices.length) {
        idleBody += '<div class="detail-section"><h3>Devices</h3><div class="sp-device-list">' +
          idleDevices.map(dev => {
            const activeCls = dev.is_active ? ' sp-device-active' : '';
            const switchAttrs = !dev.is_active
              ? ' data-device-id="' + esc(dev.id) + '" role="button" tabindex="0" title="Switch to this device"'
              : '';
            const metaParts = [dev.type];
            if (dev.is_active) metaParts.push('<span class="sp-device-playing">· playing</span>');
            if (dev.volume != null) metaParts.push(dev.volume + '%');
            return '<div class="sp-device-item' + activeCls + '"' + switchAttrs + '>' +
              '<span class="sp-device-icon">' + _deviceIcon(dev.type) + '</span>' +
              '<div class="sp-device-info">' +
                '<div class="sp-device-name">' + esc(dev.name) + '</div>' +
                '<div class="sp-device-meta">' + metaParts.join(' ') + '</div>' +
              '</div></div>';
          }).join('') +
        '</div></div>';
      }

      if (data.recent_scope_missing) {
        idleBody += '<div class="detail-section"><h3>Recently Played</h3>' +
          '<div class="sp-scope-hint">Re-authorise Spotify to see history: the app needs the <code>user-read-recently-played</code> scope. ' +
            '<a href="/api/spotify/auth">Re-authorise</a></div></div>';
      } else if (idleRecent.length) {
        idleBody += '<div class="detail-section"><h3>Recently Played</h3><div class="sp-track-list">' +
          idleRecent.map(t => {
            const artEl = t.art_url
              ? '<img class="sp-track-art" src="' + esc(t.art_url) + '" alt="">'
              : '<div class="sp-track-art"></div>';
            const sub = [t.artist, t.album].filter(Boolean).join(' · ');
            return '<div class="sp-track-item">' +
              artEl +
              '<div class="sp-track-info">' +
                '<div class="sp-track-name">' + esc(t.name) + '</div>' +
                (sub ? '<div class="sp-track-sub">' + esc(sub) + '</div>' : '') +
              '</div>' +
              '<span class="sp-track-dur sp-track-ago">' + (t.played_at ? _timeAgo(t.played_at) : '') + '</span>' +
            '</div>';
          }).join('') +
        '</div></div>';
      }

      if (!setDetail(idleBody)) return;

      // Wire device transfer buttons
      document.querySelectorAll('.sp-device-item[data-device-id]').forEach(el => {
        const deviceId = el.getAttribute('data-device-id');
        const transfer = () => _spotifyControl('transfer', { device_id: deviceId });
        el.addEventListener('click', transfer);
        el.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); transfer(); }
        });
      });
      return;
    }

    $('detail-meta').textContent = pb.device_name || 'playing';

    // Update progress interpolation state
    _spLastPoll   = Date.now();
    _spProgressMs = pb.progress_ms || 0;
    _spDurationMs = pb.duration_ms || 0;
    _spPlaying    = pb.is_playing;
    _startSpProgressTimer();

    const artHtml = pb.art_url
      ? '<img class="sp-detail-art" src="' + esc(pb.art_url) + '" alt="">'
      : '<div class="sp-detail-art sp-art-empty"></div>';

    const ctx = data.context || {};
    const ctxHtml = ctx.name
      ? '<div class="sp-context">Playing from <span class="sp-context-name">' + esc(ctx.name) + '</span>' +
          (ctx.owner ? ' by ' + esc(ctx.owner) : '') + '</div>'
      : '';

    const shuffleCls = pb.shuffle ? ' active' : '';
    const repeatCls  = pb.repeat !== 'off' ? ' active' : '';
    const repeatTitle = pb.repeat === 'track' ? 'Repeat: track' : pb.repeat === 'context' ? 'Repeat: playlist' : 'Repeat: off';
    const nextRepeat  = { off: 'context', context: 'track', track: 'off' }[pb.repeat] || 'off';

    const volHtml = pb.volume != null
      ? '<label class="spotify-vol">' +
          '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02z"/></svg>' +
          '<input type="range" class="spotify-vol-range" id="sp-det-vol" min="0" max="100" value="' + pb.volume + '" aria-label="Volume">' +
        '</label>'
      : '';

    // Section 1: Now Playing
    const nowPlayingHtml =
      '<div class="detail-section">' +
        '<div class="sp-detail-now-playing">' +
          artHtml +
          '<div class="sp-detail-info">' +
            '<div class="sp-detail-track">' + esc(pb.track || '--') + '</div>' +
            '<div class="sp-detail-artist">' + esc(pb.artist || '--') + '</div>' +
            (pb.album ? '<div class="sp-detail-album">' + esc(pb.album) + '</div>' : '') +
            ctxHtml +
            '<div class="sp-detail-progress">' +
              '<span id="sp-det-pos" class="spotify-time">' + '</span>' +
              '<div class="bar sp-prog-bar" id="sp-seek-bar" style="cursor:pointer">' +
                '<div class="bar-fill spotify-prog-fill" id="sp-det-bar"></div>' +
              '</div>' +
              '<span class="spotify-time">' + fmtMs(pb.duration_ms) + '</span>' +
            '</div>' +
            '<div class="spotify-controls">' +
              '<button class="spotify-btn' + shuffleCls + '" id="sp-det-shuffle" title="' + (pb.shuffle ? 'Shuffle on' : 'Shuffle off') + '" aria-pressed="' + pb.shuffle + '">' +
                '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z"/></svg>' +
              '</button>' +
              '<button class="spotify-btn" id="sp-det-prev" title="Previous">' +
                '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z"/></svg>' +
              '</button>' +
              '<button class="spotify-btn spotify-btn-play" id="sp-det-toggle" title="' + (pb.is_playing ? 'Pause' : 'Play') + '">' +
                (pb.is_playing
                  ? '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>'
                  : '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>') +
              '</button>' +
              '<button class="spotify-btn" id="sp-det-next" title="Next">' +
                '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/></svg>' +
              '</button>' +
              '<button class="spotify-btn' + repeatCls + '" id="sp-det-repeat" title="' + repeatTitle + '" aria-label="' + repeatTitle + '">' +
                (pb.repeat === 'track'
                  ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4zm-4-2V9h-1l-2 1v1h1.5v4H13z"/></svg>'
                  : '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"/></svg>') +
              '</button>' +
              volHtml +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    // Section 2: Up Next
    const queue = data.queue || [];
    const queueHtml =
      '<div class="detail-section"><h3>Up Next</h3>' +
        '<div class="sp-track-list">' +
          (queue.length
            ? queue.map(t => {
                const artEl = t.art_url
                  ? '<img class="sp-track-art" src="' + esc(t.art_url) + '" alt="">'
                  : '<div class="sp-track-art"></div>';
                const sub = [t.artist, t.album].filter(Boolean).join(' · ');
                return '<div class="sp-track-item">' +
                  artEl +
                  '<div class="sp-track-info">' +
                    '<div class="sp-track-name">' + esc(t.name) + '</div>' +
                    (sub ? '<div class="sp-track-sub">' + esc(sub) + '</div>' : '') +
                  '</div>' +
                  '<span class="sp-track-dur">' + fmtMs(t.duration_ms) + '</span>' +
                '</div>';
              }).join('')
            : '<div class="empty">queue empty</div>') +
        '</div>' +
      '</div>';

    // Section 3: Devices
    const devices = data.devices || [];
    const devicesHtml =
      '<div class="detail-section"><h3>Devices</h3>' +
        '<div class="sp-device-list">' +
          (devices.length
            ? devices.map(dev => {
                const activeCls = dev.is_active ? ' sp-device-active' : '';
                const switchAttrs = !dev.is_active
                  ? ' data-device-id="' + esc(dev.id) + '" role="button" tabindex="0" title="Switch to this device"'
                  : '';
                const metaParts = [dev.type];
                if (dev.is_active) metaParts.push('<span class="sp-device-playing">· playing</span>');
                if (dev.volume != null) metaParts.push(dev.volume + '%');
                return '<div class="sp-device-item' + activeCls + '"' + switchAttrs + '>' +
                  '<span class="sp-device-icon">' + _deviceIcon(dev.type) + '</span>' +
                  '<div class="sp-device-info">' +
                    '<div class="sp-device-name">' + esc(dev.name) + '</div>' +
                    '<div class="sp-device-meta">' + metaParts.join(' ') + '</div>' +
                  '</div>' +
                '</div>';
              }).join('')
            : '<div class="empty">no devices found</div>') +
        '</div>' +
      '</div>';

    // Section 4: Recently Played
    const recentlyPlayed = data.recently_played || [];
    let recentHtml;
    if (data.recent_scope_missing) {
      recentHtml =
        '<div class="detail-section"><h3>Recently Played</h3>' +
          '<div class="sp-scope-hint">Re-authorise Spotify to see history: the app needs the <code>user-read-recently-played</code> scope. ' +
            '<a href="/api/spotify/auth">Re-authorise</a>' +
          '</div>' +
        '</div>';
    } else {
      recentHtml =
        '<div class="detail-section"><h3>Recently Played</h3>' +
          '<div class="sp-track-list">' +
            (recentlyPlayed.length
              ? recentlyPlayed.map(t => {
                  const artEl = t.art_url
                    ? '<img class="sp-track-art" src="' + esc(t.art_url) + '" alt="">'
                    : '<div class="sp-track-art"></div>';
                  const sub = [t.artist, t.album].filter(Boolean).join(' · ');
                  return '<div class="sp-track-item">' +
                    artEl +
                    '<div class="sp-track-info">' +
                      '<div class="sp-track-name">' + esc(t.name) + '</div>' +
                      (sub ? '<div class="sp-track-sub">' + esc(sub) + '</div>' : '') +
                    '</div>' +
                    '<span class="sp-track-dur sp-track-ago">' + (t.played_at ? _timeAgo(t.played_at) : '') + '</span>' +
                  '</div>';
                }).join('')
              : '<div class="empty">no history</div>') +
          '</div>' +
        '</div>';
    }

    const rebuilt = setDetail(nowPlayingHtml + queueHtml + devicesHtml + recentHtml);
    _paintSpProgress();
    if (!rebuilt) return;

    // Wire controls
    $('sp-det-shuffle').addEventListener('click', () => _spotifyControl('shuffle', { state: !pb.shuffle }));
    $('sp-det-prev').addEventListener('click',    () => _spotifyControl('previous'));
    $('sp-det-toggle').addEventListener('click',  () => _spotifyControl(pb.is_playing ? 'pause' : 'play'));
    $('sp-det-next').addEventListener('click',    () => _spotifyControl('next'));
    $('sp-det-repeat').addEventListener('click',  () => _spotifyControl('repeat', { mode: nextRepeat }));

    // Seek bar
    const seekBar = $('sp-seek-bar');
    if (seekBar && _spDurationMs) {
      seekBar.addEventListener('click', (e) => {
        const rect = seekBar.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const position_ms = Math.floor(ratio * _spDurationMs);
        _spotifyControl('seek', { position_ms });
      });
    }

    // Volume slider with 400ms debounce
    const volSlider = $('sp-det-vol');
    if (volSlider) {
      let volTimer = null;
      volSlider.addEventListener('input', () => {
        clearTimeout(volTimer);
        volTimer = setTimeout(() => _spotifyControl('volume', { volume_percent: parseInt(volSlider.value, 10) }), 400);
      });
    }

    // Device transfer
    document.querySelectorAll('.sp-device-item[data-device-id]').forEach(el => {
      const deviceId = el.getAttribute('data-device-id');
      const transfer = () => _spotifyControl('transfer', { device_id: deviceId });
      el.addEventListener('click', transfer);
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); transfer(); }
      });
    });
  }

  function renderStorageDetail(data) {
    const disks = data.disks || [];
    let totalUsed = 0, totalSize = 0;
    disks.forEach(d => { totalUsed += d.used; totalSize += d.total; });
    const overall = totalSize > 0 ? ((totalUsed / totalSize) * 100) : 0;

    $('detail-meta').textContent = disks.length + (disks.length === 1 ? ' mount' : ' mounts');

    const statsHtml =
      statItem('Used',    fmtBytes(totalUsed),           'accent') +
      statItem('Free',    fmtBytes(totalSize - totalUsed), 'ok') +
      statItem('Total',   fmtBytes(totalSize)) +
      statItem('Overall', overall.toFixed(0) + '%',      barClass(overall));

    let body = '<div class="detail-section"><div class="detail-stats">' + statsHtml + '</div></div>';

    if (disks.length) {
      body += '<div class="detail-section"><h3>Mounts (' + disks.length + ')</h3>' +
        '<div class="disk-list">' +
        disks.map(disk => {
          return '<div class="disk-item">' +
            '<div class="disk-head">' +
              '<span class="disk-name">' + esc(disk.name) + '</span>' +
              '<div class="disk-head-right">' +
                (disk.fstype ? '<span class="disk-fstype">' + esc(disk.fstype) + '</span>' : '') +
                '<span class="disk-stats">' + fmtBytes(disk.used) + ' / ' + fmtBytes(disk.total) +
                  ' (' + disk.percent.toFixed(0) + '%)</span>' +
              '</div>' +
            '</div>' +
            '<div class="bar"><div class="bar-fill ' + barClass(disk.percent) +
              '" style="width:' + disk.percent + '%"></div></div>' +
            '<div class="disk-detail-sub">' +
              '<span class="disk-mount">' + esc(disk.mount) + '</span>' +
              '<span class="disk-free">free: ' + fmtBytes(disk.free) + '</span>' +
            '</div>' +
            '</div>';
        }).join('') +
        '</div></div>';
    } else {
      body += '<div class="detail-section"><div class="empty">no mounts found</div></div>';
    }

    if (data.array_status) {
      body += '<div class="detail-section"><h3>Array status</h3>' +
        '<pre class="mdstat-block">' + esc(data.array_status) + '</pre>' +
        '</div>';
    }

    setDetail(body);
  }

  // ── Settings ─────────────────────────────────────────────────────────────────

  const _openSettings = new Set(); // modules whose fields are expanded

  function settingsField(mod, f) {
    const id = 'set-' + f.key;
    const val = f.value == null ? '' : f.value;
    const attrs = ' id="' + id + '" name="' + f.key + '" data-initial="' + esc(val) + '" aria-describedby="' + id + '-note"';
    let input;
    if (f.type === 'choice') {
      input = '<select' + attrs + '>' + f.options.map(([v, label]) =>
        '<option value="' + esc(v) + '"' + (v === val ? ' selected' : '') + '>' + esc(label) + '</option>').join('') + '</select>';
    } else {
      const numeric = f.type === 'port' || f.type === 'number';
      input = '<input' + attrs + ' type="' + (f.type === 'secret' ? 'password' : 'text') + '" value="' + esc(val) + '"' +
        ' autocomplete="' + (f.type === 'secret' ? 'new-password' : 'off') + '" autocapitalize="none" spellcheck="false"' +
        (numeric ? ' inputmode="numeric"' : f.type === 'url' ? ' inputmode="url"' : '') +
        ' placeholder="' + esc(f.type === 'secret' ? (f.set ? 'Saved. Leave empty to keep it' : 'Not set') : f.hint || '') + '">';
    }
    const actions =
      (f.type === 'secret' && f.set ? '<button type="button" class="link" data-act="clear" data-key="' + f.key + '">Remove</button>' : '') +
      (f.saved && f.container ? '<button type="button" class="link" data-act="inherit" data-key="' + f.key + '">Use container value</button>' : '');
    const note = [f.help ? esc(f.help) : '', !f.saved && f.container ? 'Set by the container template.' : '',
      f.saved && f.container ? 'Overrides the container template.' : ''].filter(Boolean).join(' ');
    return '<div class="field"><label for="' + id + '">' + esc(f.label) + '</label>' + input +
      '<p class="note" id="' + id + '-note">' + note + '</p>' + (actions ? '<div class="field-acts">' + actions + '</div>' : '') + '</div>';
  }

  function settingsStatus(m) {
    return '<span class="set-status ' + (m.id === 'general' ? '' : m.status.state) + '">' + esc(m.id === 'general' ? 'How often the page updates' : m.status.text) + '</span>';
  }

  function settingsBlock(m) {
    const logo = m.id === 'general' ? icon('gear', 'card-logo line') : document.querySelector('#card-' + m.id + ' .card-logo').outerHTML;
    const open = m.fields.length > 0 && _openSettings.has(m.id);
    const title = logo + '<span><b>' + esc(m.title) + '</b><span id="status-' + m.id + '">' + settingsStatus(m) + '</span></span>';
    return '<div class="set-head">' +
        (m.fields.length
          ? '<button type="button" class="set-open" id="open-' + m.id + '" data-act="open" aria-expanded="' + open + '">' + title + icon('chevron', 'ico chev') + '</button>'
          : '<div class="set-open">' + title + '</div>') +
        (m.id === 'general' ? '' : '<button type="button" class="switch" id="switch-' + m.id + '" data-act="toggle" role="switch" aria-checked="' + m.enabled +
          '" aria-label="' + esc(m.title) + '"><i></i></button>') +
      '</div>' +
      '<p class="set-error" role="alert"></p>' +
      (open ? '<form novalidate>' + m.fields.map(f => settingsField(m, f)).join('') +
        '<div class="set-save"><button type="submit" class="save">Save</button><span class="saved" role="status"></span></div></form>' : '');
  }

  function renderSettings(data) {
    data.modules.forEach(m => { _settings[m.id] = m; });
    $('detail-meta').textContent = data.modules.filter(m => m.id !== 'general' && m.enabled).length + ' of ' + (data.modules.length - 1) + ' modules on';
    if (!$('settings')) {
      const ids = (group) => MODULE_ORDER.filter(id => id !== 'settings' && $('card-' + id).dataset.group === group);
      const section = (label, list) => '<h2>' + label + '</h2><div class="set-list">' + list.map(id =>
        '<section class="set" data-set="' + id + '">' + settingsBlock(_settings[id]) + '</section>').join('') + '</div>';
      setDetail('<div id="settings">' +
        GROUPS.slice(1).map(([id, label]) => section(label, ids(id))).join('') + section('Dashboard', ['general']) + '</div>');
      return;
    }
    // Polls only refresh the status lines, so nothing typed is ever lost.
    data.modules.forEach(m => setHTML($('status-' + m.id), settingsStatus(m)));
  }

  let _settings = {};

  function redrawSetting(id) {
    const el = document.querySelector('[data-set="' + id + '"]');
    const focus = document.activeElement && document.activeElement.id;
    el.innerHTML = settingsBlock(_settings[id]);
    if (focus && $(focus)) $(focus).focus({ preventScroll: true });
    return el;
  }

  async function saveSetting(id, payload) {
    const el = document.querySelector('[data-set="' + id + '"]');
    const fail = (msg, field) => {
      el.querySelector('.set-error').textContent = msg;
      const input = field && $('set-' + field);
      if (input) { input.setAttribute('aria-invalid', 'true'); input.focus(); }
      return false;
    };
    el.querySelector('.set-error').textContent = '';
    el.querySelectorAll('[aria-invalid]').forEach(i => i.removeAttribute('aria-invalid'));
    el.setAttribute('aria-busy', 'true');
    try {
      const r = await fetch('/api/settings/' + id, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      const data = await r.json();
      if (!r.ok) return fail(data.error || 'Could not save', data.field);
      renderSettings(data);
      if (id === 'general') {
        REFRESH_MS = Number(_settings.general.fields[0].value) || REFRESH_MS;
        _restartTimer();
      }
      if (id === 'weather') $('card-weather').style.display = 'none'; // fetched again in the new units
      tick(true); // cards and navigation follow the change straight away
      return true;
    } catch (e) {
      return fail('Could not reach the dashboard. Nothing was saved.');
    } finally {
      el.removeAttribute('aria-busy');
    }
  }

  function wireSettings() {
    $('detail-body').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-act]');
      const box = e.target.closest('[data-set]');
      if (!btn || !box) return;
      const id = box.dataset.set, key = btn.dataset.key;
      if (btn.dataset.act === 'open') {
        if (!_openSettings.delete(id)) _openSettings.add(id);
        redrawSetting(id);
      } else if (btn.dataset.act === 'toggle') {
        const enabled = btn.getAttribute('aria-checked') !== 'true';
        btn.setAttribute('aria-checked', enabled); // move at once, put back on failure
        if (!await saveSetting(id, { enabled })) { btn.setAttribute('aria-checked', !enabled); return; }
        // Turning on a module that still needs details opens its form.
        if (enabled && _settings[id].status.state === 'setup' && _settings[id].fields.length) { _openSettings.add(id); redrawSetting(id); }
      } else if (await saveSetting(id, { values: { [key]: btn.dataset.act === 'clear' ? '' : null } })) {
        redrawSetting(id);
      }
    });
    $('detail-body').addEventListener('submit', async (e) => {
      const box = e.target.closest('[data-set]');
      if (!box) return;
      e.preventDefault();
      const values = {};
      box.querySelectorAll('input, select').forEach(i => { if (i.value !== i.dataset.initial) values[i.name] = i.value; });
      const id = box.dataset.set;
      if (!Object.keys(values).length) { box.querySelector('.saved').textContent = 'Nothing to save'; return; }
      if (await saveSetting(id, { values })) redrawSetting(id).querySelector('.saved').textContent = 'Saved';
    });
  }

  function attachModuleClicks() {
    document.querySelectorAll('[data-module]').forEach(card => {
      const mod = card.getAttribute('data-module');
      if (!MODULES[mod]) return;
      const go = (e) => {
        if (_layoutUnlocked) return;
        if (e.target.closest('a, button, input, label')) return;
        e.preventDefault();
        location.hash = '#/' + mod;
      };
      card.addEventListener('click', go);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') go(e);
      });
    });
  }

  function _restartTimer() {
    clearInterval(_refreshTimer);
    _refreshTimer = setInterval(() => { if (currentModule) renderDetail(); else tick(); }, REFRESH_MS);
  }

  async function init() {
    _applyCardOrder();
    attachModuleClicks();
    wireSettings();
    wireAdder();
    try { _group = localStorage.getItem('bd-group') || 'all'; } catch (_) {}
    document.querySelector('.content').dataset.group = _group;
    $('layout-lock-btn').innerHTML = icon('lock');
    window.addEventListener('hashchange', navigate);
    window.addEventListener('resize', redrawAll);
    if (document.fonts) document.fonts.ready.then(redrawAll);
    $('dock').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-goto]');
      if (btn) setGroup(btn.dataset.goto);
    });
    $('layout-lock-btn').addEventListener('click', () => {
      if (_layoutUnlocked) _setLayoutLocked(); else _setLayoutUnlocked();
    });
    try {
      const r = await fetch('/api/config', { cache: 'no-store' });
      if (r.ok) {
        const cfg = await r.json();
        if (cfg.refresh_ms && cfg.refresh_ms >= 500) REFRESH_MS = cfg.refresh_ms;
      }
    } catch (e) { /* use default */ }
    applyRoute();
    tick(true);
    _restartTimer();
  }

  init();
})();
