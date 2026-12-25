/*
 * Rogue Party, browser version: the page side of the Android shim (see web/src/main/java). Loads every image asset,
 * then starts the TeaVM-compiled game (main). Drawing, text measuring, sound, storage and page events live here.
 */
(function () {
  'use strict';
  var RP = window.RP = {};
  RP.dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
  RP.mem = {};

  /**
   * Density for the game's layouts (dp to CSS px): large windows scale the phone layout up (a 400 dp tall landscape
   * screen); a window shorter than a small phone (360 dp, e.g. a phone browser with its address bar) scales it down a
   * little instead of cramping it.
   */
  var FOOTER_H = 42;

  function computeScale() {
    var w = appWidth(), h = appHeight(), land = w >= h;
    var up = Math.min(w / (land ? 860 : 400), h / (land ? 400 : 860));
    if (up >= 1) return Math.min(3, up);
    return Math.max(0.8, Math.min(1, w / (land ? 640 : 360), h / (land ? 360 : 640)));
  }

  /**
   * A computer (a mouse and a wide window): a compact footer banner sits at the bottom.
   * Phones and tablets keep the whole screen.
   */
  function desktop() {
    var fine = !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
    return fine && window.innerWidth >= 1000 && window.innerWidth > window.innerHeight;
  }
  function footerHeight() { return desktop() ? FOOTER_H : 0; }
  function appWidth() { return window.innerWidth; }
  function appHeight() { return Math.max(240, window.innerHeight - footerHeight()); }
  RP.isDesktop = desktop;
  RP.appWidth = appWidth;
  RP.appHeight = appHeight;

  /** Places the game and the desktop bottom banner. */
  RP.place = function () {
    var app = document.getElementById('app');
    if (!app) return;
    var fh = footerHeight();
    app.style.left = '0'; app.style.right = '0';
    app.style.bottom = fh + 'px';
    var foot = document.getElementById('rp-footer');
    if (foot) foot.style.display = fh > 0 ? 'flex' : 'none';
  };
  RP.uiScale = computeScale();

  /** Privacy & Permissions: the desktop footer links it; everywhere else (phones, tablets) the main menu has a button. */
  RP.privacy = {
    inMenu: function () { return !desktop(); },
    open: function () { var w = window.open('privacy.html', '_blank', 'noopener'); if (!w) location.href = 'privacy.html'; }
  };

  // ------------------------------------------------------------ errors
  RP.fatal = function (msg) {
    console.error('[RoguePartyError] ' + msg);
    var box = document.getElementById('fatal');
    if (!box) {
      box = document.createElement('div');
      box.id = 'fatal';
      box.addEventListener('click', function () { box.style.display = 'none'; });
      document.body.appendChild(box);
    }
    box.style.display = 'block';
    box.textContent = 'Something went wrong (tap to hide):\n' + msg;
  };
  window.addEventListener('error', function (e) { RP.fatal(String(e.message || e)); });

  // ------------------------------------------------------------ storage
  RP.keys = function (prefix) {
    var out = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(prefix) === 0) out.push(k);
      }
    } catch (e) {
      for (var m in RP.mem) if (m.indexOf(prefix) === 0) out.push(m);
    }
    return out;
  };

  // ------------------------------------------------------------ DOM helpers
  RP.observe = function (el, cb) {
    if (typeof ResizeObserver === 'undefined') {
      var last = '';
      var poll = function () {
        var r = el.getBoundingClientRect(), k = r.width + 'x' + r.height;
        if (k !== last) { last = k; cb(r.width, r.height); }
        requestAnimationFrame(poll);
      };
      requestAnimationFrame(poll);
      return;
    }
    new ResizeObserver(function () {
      var r = el.getBoundingClientRect();
      cb(r.width, r.height);
    }).observe(el);
  };

  RP.options = function (sel, items) {
    while (sel.firstChild) sel.removeChild(sel.firstChild);
    for (var i = 0; i < items.length; i++) {
      var o = document.createElement('option');
      o.textContent = items[i];
      o.value = String(i);
      sel.appendChild(o);
    }
  };

  RP.toast = function (s, ms) {
    var t = document.createElement('div');
    t.className = 'toast';
    t.textContent = s;
    document.body.appendChild(t);
    requestAnimationFrame(function () { t.classList.add('on'); });
    setTimeout(function () { t.classList.remove('on'); setTimeout(function () { t.remove(); }, 400); }, ms);
  };

  // ------------------------------------------------------------ colours, gradients, filters
  function css(c) {
    return 'rgba(' + ((c >>> 16) & 255) + ',' + ((c >>> 8) & 255) + ',' + (c & 255) + ',' + (((c >>> 24) & 255) / 255) + ')';
  }
  RP.css = css;
  var scratch = document.createElement('canvas').getContext('2d');

  RP.linear = function (x0, y0, x1, y1, colors, pos) {
    var g = scratch.createLinearGradient(x0, y0, x1, y1);
    for (var i = 0; i < colors.length; i++) g.addColorStop(Math.max(0, Math.min(1, pos[i])), css(colors[i]));
    return g;
  };

  RP.radial = function (x, y, r, colors, pos) {
    var g = scratch.createRadialGradient(x, y, 0, x, y, r);
    for (var i = 0; i < colors.length; i++) g.addColorStop(Math.max(0, Math.min(1, pos[i])), css(colors[i]));
    return g;
  };

  RP.colorMatrix = function (id, values) {
    var svg = document.getElementById('rpfilters');
    if (!svg) {
      svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.id = 'rpfilters';
      svg.setAttribute('width', '0');
      svg.setAttribute('height', '0');
      svg.style.position = 'absolute';
      document.body.appendChild(svg);
    }
    var f = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
    f.id = id;
    f.setAttribute('color-interpolation-filters', 'sRGB');
    var m = document.createElementNS('http://www.w3.org/2000/svg', 'feColorMatrix');
    m.setAttribute('type', 'matrix');
    m.setAttribute('values', values);
    f.appendChild(m);
    svg.appendChild(f);
  };

  // ------------------------------------------------------------ bitmaps
  RP.canvas = function (w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, w | 0);
    c.height = Math.max(1, h | 0);
    return c;
  };

  RP.getPixels = function (c, x, y, w, h) {
    var d = c.getContext('2d').getImageData(x, y, w, h).data, out = new Array(w * h);
    for (var i = 0, j = 0; i < out.length; i++, j += 4) out[i] = ((d[j + 3] << 24) | (d[j] << 16) | (d[j + 1] << 8) | d[j + 2]) | 0;
    return out;
  };

  RP.putPixels = function (c, px, w, h) {
    var g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
    for (var i = 0, j = 0; i < w * h; i++, j += 4) {
      var v = px[i];
      d[j] = (v >>> 16) & 255; d[j + 1] = (v >>> 8) & 255; d[j + 2] = v & 255; d[j + 3] = (v >>> 24) & 255;
    }
    g.putImageData(img, 0, 0);
  };

  RP.scaled = function (src, w, h, smooth) {
    var c = RP.canvas(w, h), g = c.getContext('2d');
    g.imageSmoothingEnabled = !!smooth;
    g.drawImage(src, 0, 0, w, h);
    return c;
  };

  RP.copy = function (src) {
    var c = RP.canvas(src.width, src.height);
    c.getContext('2d').drawImage(src, 0, 0);
    return c;
  };

  // ------------------------------------------------------------ drawing
  var measureCache = new Map();
  RP.measure = function (font, s) {
    var k = font + '\u0001' + s, v = measureCache.get(k);
    if (v !== undefined) return v;
    scratch.font = font;
    v = scratch.measureText(s).width;
    if (measureCache.size > 4000) measureCache.clear();
    measureCache.set(k, v);
    return v;
  };

  RP.drawColor = function (g, color, w, h) {
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.fillStyle = css(color);
    g.fillRect(0, 0, w, h);
    g.restore();
  };

  function style(g, p, stroke) {
    var col = p._css || (p._css = css(p.color));
    var a = ((p.color >>> 24) & 255) / 255;
    if (p.shader) { g.globalAlpha = a; if (stroke) g.strokeStyle = p.shader; else g.fillStyle = p.shader; }
    else { g.globalAlpha = 1; if (stroke) g.strokeStyle = col; else g.fillStyle = col; }
    if (stroke) {
      g.lineWidth = p.width > 0 ? p.width : 1;
      g.lineCap = p.cap;
      g.lineJoin = p.join;
    }
    g.filter = p.filter || 'none';
  }

  function paintPath(g, p, rule) {
    if (p.style === 0 || p.style === 2) { style(g, p, false); g.fill(rule || 'nonzero'); }
    if (p.style === 1 || p.style === 2) { style(g, p, true); g.stroke(); }
    g.globalAlpha = 1;
    g.filter = 'none';
  }

  RP.rect = function (g, p, l, t, r, b) {
    g.beginPath();
    g.rect(l, t, r - l, b - t);
    paintPath(g, p);
  };

  function roundPath(g, l, t, r, b, rx, ry) {
    var w = r - l, h = b - t;
    rx = Math.max(0, Math.min(rx, w / 2)); ry = Math.max(0, Math.min(ry, h / 2));
    if (rx <= 0 || ry <= 0) { g.rect(l, t, w, h); return; }
    g.moveTo(l + rx, t);
    g.lineTo(r - rx, t);
    g.ellipse(r - rx, t + ry, rx, ry, 0, -Math.PI / 2, 0);
    g.lineTo(r, b - ry);
    g.ellipse(r - rx, b - ry, rx, ry, 0, 0, Math.PI / 2);
    g.lineTo(l + rx, b);
    g.ellipse(l + rx, b - ry, rx, ry, 0, Math.PI / 2, Math.PI);
    g.lineTo(l, t + ry);
    g.ellipse(l + rx, t + ry, rx, ry, 0, Math.PI, Math.PI * 1.5);
    g.closePath();
  }

  RP.roundRect = function (g, p, l, t, r, b, rx, ry) {
    if (r <= l || b <= t) return;
    g.beginPath();
    roundPath(g, l, t, r, b, rx, ry);
    paintPath(g, p);
  };

  RP.oval = function (g, p, l, t, r, b) {
    if (r <= l || b <= t) return;
    g.beginPath();
    g.ellipse((l + r) / 2, (t + b) / 2, (r - l) / 2, (b - t) / 2, 0, 0, Math.PI * 2);
    paintPath(g, p);
  };

  RP.arc = function (g, p, l, t, r, b, start, sweep, center) {
    if (r <= l || b <= t || sweep === 0) return;
    var cx = (l + r) / 2, cy = (t + b) / 2, a0 = start * Math.PI / 180, a1 = (start + sweep) * Math.PI / 180;
    g.beginPath();
    if (center) g.moveTo(cx, cy);
    if (Math.abs(sweep) >= 360) g.ellipse(cx, cy, (r - l) / 2, (b - t) / 2, 0, 0, Math.PI * 2);
    else g.ellipse(cx, cy, (r - l) / 2, (b - t) / 2, 0, a0, a1, sweep < 0);
    if (center) g.closePath();
    paintPath(g, p);
  };

  RP.lines = function (g, p, pts) {
    g.beginPath();
    for (var i = 0; i + 3 < pts.length; i += 4) { g.moveTo(pts[i], pts[i + 1]); g.lineTo(pts[i + 2], pts[i + 3]); }
    style(g, p, true);
    g.stroke();
    g.globalAlpha = 1;
    g.filter = 'none';
  };

  RP.path = function (g, p, c) {
    var rule = c[0] === 1 ? 'evenodd' : 'nonzero';
    g.beginPath();
    var i = 1, n = c.length;
    while (i < n) {
      var k = c[i++];
      switch (k) {
        case 0: g.moveTo(c[i], c[i + 1]); i += 2; break;
        case 1: g.lineTo(c[i], c[i + 1]); i += 2; break;
        case 2: g.quadraticCurveTo(c[i], c[i + 1], c[i + 2], c[i + 3]); i += 4; break;
        case 3: g.bezierCurveTo(c[i], c[i + 1], c[i + 2], c[i + 3], c[i + 4], c[i + 5]); i += 6; break;
        case 4: g.closePath(); break;
        case 5: g.rect(c[i], c[i + 1], c[i + 2] - c[i], c[i + 3] - c[i + 1]); i += 4; break;
        case 6: g.moveTo(c[i + 2], (c[i + 1] + c[i + 3]) / 2);
          g.ellipse((c[i] + c[i + 2]) / 2, (c[i + 1] + c[i + 3]) / 2, Math.abs(c[i + 2] - c[i]) / 2, Math.abs(c[i + 3] - c[i + 1]) / 2, 0, 0, Math.PI * 2);
          i += 4; break;
        case 7: roundPath(g, c[i], c[i + 1], c[i + 2], c[i + 3], c[i + 4], c[i + 5]); i += 6; break;
        case 8: case 9: {
          var cx = (c[i] + c[i + 2]) / 2, cy = (c[i + 1] + c[i + 3]) / 2, rx = Math.abs(c[i + 2] - c[i]) / 2, ry = Math.abs(c[i + 3] - c[i + 1]) / 2;
          var a0 = c[i + 4] * Math.PI / 180, a1 = (c[i + 4] + c[i + 5]) * Math.PI / 180;
          if (k === 8) g.moveTo(cx + rx * Math.cos(a0), cy + ry * Math.sin(a0));
          g.ellipse(cx, cy, rx, ry, 0, a0, a1, c[i + 5] < 0);
          i += 6; break;
        }
        default: i = n;
      }
    }
    paintPath(g, p, rule);
  };

  RP.text = function (g, p, s, x, y) {
    g.font = p.font;
    g.textAlign = p.align;
    g.textBaseline = 'alphabetic';
    if (p.style === 0 || p.style === 2) { style(g, p, false); g.fillText(s, x, y); }
    if (p.style === 1 || p.style === 2) { style(g, p, true); g.strokeText(s, x, y); }
    g.globalAlpha = 1;
    g.filter = 'none';
  };

  RP.image = function (g, p, img, sl, st, sr, sb, dl, dt, dr, db) {
    var sw = sr - sl, sh = sb - st, dw = dr - dl, dh = db - dt;
    if (sw <= 0 || sh <= 0 || dw === 0 || dh === 0 || !img || img.width === 0) return;
    g.imageSmoothingEnabled = p ? !!p.smooth : false;
    g.imageSmoothingQuality = 'high';
    g.globalAlpha = p ? ((p.color >>> 24) & 255) / 255 : 1;
    g.filter = p && p.filter ? p.filter : 'none';
    g.drawImage(img, sl, st, sw, sh, dl, dt, dw, dh);
    g.globalAlpha = 1;
    g.filter = 'none';
  };

  // ------------------------------------------------------------ sound (Web Audio)
  var MUSIC_VER = '?v=9a124c1';                                   // build.sh stamps '?v=<hash>' so sw.js caches MP3s permanently
  var audio = RP.audio = {
    ctx: null, defs: {}, buffers: {}, src: null, gain: null,
    want: null, wantTrack: null, reqId: 0,
    tracks: {}, rawTracks: {}, fetching: {}, decoding: {}
  };
  function unlock() {
    if (!audio.ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { audio.ctx = new AC(); } catch (e) { return; }
    }
    if (audio.ctx.state === 'suspended') audio.ctx.resume().then(startWanted);
    else startWanted();
  }
  function startWanted() {
    if (audio.wantTrack && !audio.src) {
      audio.playMusicTrack(audio.wantTrack[0], audio.wantTrack[1], audio.wantTrack[2], audio.wantTrack[3]);
    } else if (audio.want && !audio.src) {
      audio.playMusic(audio.want[0], audio.want[1], audio.want[2]);
    }
  }
  ['pointerdown', 'keydown', 'touchend'].forEach(function (t) { window.addEventListener(t, unlock, true); });

  audio.define = function (name, pcm, rate) {
    var f = new Float32Array(pcm.length);
    for (var i = 0; i < pcm.length; i++) f[i] = pcm[i] / 32768;
    audio.defs[name] = { data: f, rate: rate };
    delete audio.buffers[name];
  };
  audio.has = function (name) { return !!audio.defs[name]; };
  function buffer(name) {
    var b = audio.buffers[name];
    if (b) return b;
    var d = audio.defs[name];
    if (!d || !audio.ctx) return null;
    b = audio.ctx.createBuffer(1, d.data.length, d.rate);
    b.getChannelData(0).set(d.data);
    audio.buffers[name] = b;
    return b;
  }
  audio.play = function (name, vol) {
    if (!audio.ctx || audio.ctx.state !== 'running') return;
    var b = buffer(name);
    if (!b) return;
    var s = audio.ctx.createBufferSource(), gn = audio.ctx.createGain();
    s.buffer = b; gn.gain.value = vol;
    s.connect(gn); gn.connect(audio.ctx.destination);
    s.start();
  };

  function fetchTrackBytes(name) {
    if (audio.tracks[name]) return Promise.resolve(null);
    if (audio.rawTracks[name]) return Promise.resolve(audio.rawTracks[name]);
    if (audio.fetching[name]) return audio.fetching[name];
    var url = 'assets/music/' + name + '.mp3' + MUSIC_VER;
    var p = fetch(url).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.arrayBuffer();
    }).then(function (ab) {
      audio.rawTracks[name] = ab;
      delete audio.fetching[name];
      return ab;
    }).catch(function () {
      delete audio.fetching[name];
      return null;
    });
    audio.fetching[name] = p;
    return p;
  }

  function decodeTrack(name) {
    if (audio.tracks[name]) return Promise.resolve(audio.tracks[name]);
    if (audio.decoding[name]) return audio.decoding[name];
    var p = fetchTrackBytes(name).then(function (ab) {
      if (audio.tracks[name]) return audio.tracks[name];
      if (!ab || !audio.ctx) return null;
      // Copy ArrayBuffer because decodeAudioData detaches its input
      var copy = ab.slice(0);
      return new Promise(function (resolve) {
        try {
          var res = audio.ctx.decodeAudioData(copy, function (buf) {
            audio.tracks[name] = buf;
            delete audio.rawTracks[name];               // free compressed bytes once decoded
            resolve(buf);
          }, function () { resolve(null); });
          if (res && res.then) res.then(function (buf) {
            if (buf && !audio.tracks[name]) {
              audio.tracks[name] = buf;
              delete audio.rawTracks[name];
              resolve(buf);
            }
          }).catch(function () { resolve(null); });
        } catch (e) { resolve(null); }
      });
    }).then(function (buf) {
      delete audio.decoding[name];
      return buf;
    });
    audio.decoding[name] = p;
    return p;
  }

  audio.prefetchMusic = function (name) {
    if (!name || audio.tracks[name]) return;
    if (audio.ctx) decodeTrack(name);
    else fetchTrackBytes(name);
  };

  function stopSourceSmooth() {
    if (audio.src) {
      var oldSrc = audio.src, oldGain = audio.gain;
      audio.src = null; audio.gain = null;
      try {
        if (oldGain && audio.ctx && audio.ctx.state === 'running') {
          var now = audio.ctx.currentTime;
          oldGain.gain.cancelScheduledValues(now);
          oldGain.gain.setValueAtTime(oldGain.gain.value, now);
          oldGain.gain.linearRampToValueAtTime(0, now + 0.08);
          oldSrc.stop(now + 0.09);
        } else {
          oldSrc.stop();
        }
      } catch (e) {
        try { oldSrc.stop(); } catch (e2) {}
      }
    }
  }

  function startMusicBuffer(b, loopStart, dur, vol) {
    if (!b || !audio.ctx || audio.ctx.state !== 'running') return;
    stopSourceSmooth();
    var s = audio.ctx.createBufferSource(), gn = audio.ctx.createGain();
    s.buffer = b;
    s.loop = true;
    var ls = Math.max(0, Math.min(loopStart || 0, Math.max(0, b.duration - 0.5)));
    var le = dur > 0 ? Math.min(b.duration, dur) : b.duration;
    s.loopStart = ls;
    s.loopEnd = le > ls + 0.25 ? le : b.duration;
    var now = audio.ctx.currentTime;
    gn.gain.setValueAtTime(0.001, now);
    gn.gain.linearRampToValueAtTime(vol, now + 0.07);
    s.connect(gn); gn.connect(audio.ctx.destination);
    s.start(now);
    audio.src = s;
    audio.gain = gn;
  }

  audio.playMusicTrack = function (name, loopStart, dur, vol) {
    audio.reqId++;
    var myReq = audio.reqId;
    stopSourceSmooth();
    audio.want = null;
    audio.wantTrack = [name, loopStart, dur, vol];
    if (!audio.ctx || audio.ctx.state !== 'running') {
      fetchTrackBytes(name);                            // warm the MP3 in the background before user gesture
      return;
    }
    var cached = audio.tracks[name];
    if (cached) { startMusicBuffer(cached, loopStart, dur, vol); return; }
    decodeTrack(name).then(function (buf) {
      if (!buf || audio.reqId !== myReq || !audio.wantTrack) return;
      startMusicBuffer(buf, loopStart, dur, vol);
    });
  };

  audio.playMusic = function (name, loopStart, vol) {
    audio.reqId++;
    stopSourceSmooth();
    audio.wantTrack = null;
    audio.want = [name, loopStart, vol];
    if (!audio.ctx || audio.ctx.state !== 'running') return;
    var b = buffer(name);
    if (!b) return;
    startMusicBuffer(b, loopStart, b.duration, vol);
  };

  audio.setMusicVolume = function (vol) {
    if (audio.wantTrack) audio.wantTrack[3] = vol;
    if (audio.want) audio.want[2] = vol;
    if (audio.gain && audio.ctx) {
      try {
        var now = audio.ctx.currentTime;
        audio.gain.gain.cancelScheduledValues(now);
        audio.gain.gain.setValueAtTime(audio.gain.gain.value, now);
        audio.gain.gain.linearRampToValueAtTime(Math.max(0.0001, vol), now + 0.04);
      } catch (e) {
        try { audio.gain.gain.value = vol; } catch (e2) {}
      }
    }
  };

  audio.stopMusic = function () {
    audio.reqId++;
    stopSourceSmooth();
    audio.want = null;
    audio.wantTrack = null;
  };

  // ------------------------------------------------------------ phones: full screen like the app (once per visit)
  var askedFull = false;
  window.addEventListener('pointerdown', function (e) {
    if (askedFull || e.pointerType !== 'touch') return;
    askedFull = true;
    var d = document.documentElement;
    try {
      if (document.fullscreenElement || !document.fullscreenEnabled || !d.requestFullscreen) return;
      if (window.matchMedia && !window.matchMedia('(display-mode: browser)').matches) return;   // installed: already full
      var p = d.requestFullscreen({ navigationUI: 'hide' });
      if (p && p.catch) p.catch(function () {});
    } catch (err) {}
  }, true);
  // On touch screens the browser fires a click after the finger lifts, at the same spot. When that tap opened a dialog
  // (drawn on a canvas, which acts on the finger lifting), the click lands on the dialog: it closed it at once, or
  // pressed whatever button lay under the finger. A click only counts on what the press started on.
  var downOn = null;
  window.addEventListener('pointerdown', function (e) { downOn = e.target; }, true);
  window.addEventListener('click', function (e) {
    var d = downOn, t = e.target;
    downOn = null;
    if (e.detail === 0 || !d || !t) return;                             // keyboard clicks, or nothing to compare
    if (d.isConnected && (d === t || d.contains(t) || t.contains(d))) return;
    e.stopPropagation(); e.preventDefault();
  }, true);
  window.addEventListener('contextmenu', function (e) { if (e.target && e.target.tagName === 'CANVAS') e.preventDefault(); });

  // ------------------------------------------------------------ Add to Home Screen (the main menu's button)
  var install = RP.install = { prompt: null };
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); install.prompt = e; });
  window.addEventListener('appinstalled', function () { install.prompt = null; });
  function standalone() {
    try {
      if (navigator.standalone) return true;                            // iOS, opened from the home screen
      return window.matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)').matches
          && !document.fullscreenElement;                               // (not merely full screen in the browser)
    } catch (e) { return false; }
  }
  function ios() {
    var ua = navigator.userAgent || '';
    return /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }
  function phone() {
    try { if (window.matchMedia('(pointer: coarse)').matches) return true; } catch (e) {}
    return /Android|iPhone|iPad|iPod|Mobile/.test(navigator.userAgent || '');
  }
  install.canOffer = function () { return !standalone() && (phone() || !!install.prompt); };
  install.run = function () {
    if (install.prompt) {
      var p = install.prompt;
      install.prompt = null;
      try { p.prompt(); } catch (e) { return 'Open your browser\'s menu and choose "Add to Home screen" or "Install app".'; }
      return '';
    }
    if (ios()) {
      var safari = /Safari/.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);
      return (safari ? 'Tap' : 'Open this page in Safari, then tap') + ' the Share button (the square with an arrow, at the bottom or top of the screen), ' +
          'then "Add to Home Screen", then Add. Rogue Party then opens full screen from its icon, with your saves.';
    }
    return 'Open your browser\'s menu (\u22EE or \u2630) and choose "Add to Home screen" or "Install app". ' +
        'Rogue Party then opens full screen from its icon, with your saves.';
  };

  // ------------------------------------------------------------ page events
  function typing() {
    var a = document.activeElement;
    if (!a) return false;
    var tag = a.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || a.isContentEditable;
  }
  RP.hooks = function (back, resize, hide, show, key) {
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); back(); return; }
      if (!key || e.ctrlKey || e.metaKey || e.altKey || typing()) return;
      if (key(e.key)) e.preventDefault();
    });
    try {
      history.replaceState({ rp: 0 }, '');
      history.pushState({ rp: 1 }, '');
      window.addEventListener('popstate', function () {
        history.pushState({ rp: 1 }, '');
        back();
      });
    } catch (e) {}
    var timer = 0, held = false;
    function typing() {                                           // a text field has the keyboard up
      var a = document.activeElement;
      return !!a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && /^(text|search|email|number|password|tel|url)?$/.test(a.type || '')));
    }
    function relayout() {
      RP.place();
      RP.dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
      RP.uiScale = computeScale();
      resize();
    }
    window.addEventListener('resize', function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        // A phone's keyboard shrinks the window on browsers that ignore interactive-widget: re-laying out then
        // would rebuild the screen under the text field and close the keyboard. Wait until typing is done.
        if (typing()) { held = true; return; }
        relayout();
      }, 200);
    });
    document.addEventListener('focusout', function () {
      if (!held) return;
      setTimeout(function () { if (held && !typing()) { held = false; relayout(); } }, 300);
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) hide(); else show();
    });
  };

  // ------------------------------------------------------------ assets (tiered packs + prioritized background decode)
  var assets = {};
  var packBlobs = {};
  var decoding = {};
  var urgentQueue = [];
  var priorityQueue = [];
  var idleQueue = [];
  var deferredUrgent = [];
  var deferredPriority = [];
  var deferredSet = {};
  var queuedSet = {};
  var packsPending = 2;
  var assetReadyCb = null;
  var notifyTimer = 0;
  var pumpScheduled = false;
  var bgActive = 0;

  function scheduleNotify() {
    if (!assetReadyCb || notifyTimer) return;
    notifyTimer = setTimeout(function () {
      notifyTimer = 0;
      if (assetReadyCb) { try { assetReadyCb(); } catch (e) {} }
    }, 28);
  }

  RP.onAssetReady = function (cb) { assetReadyCb = cb; };

  function toCanvas(img, w, h) {
    var c = RP.canvas(w, h);
    c.getContext('2d').drawImage(img, 0, 0);
    return c;
  }

  function decodeBlob(path, blob, done) {
    if (assets[path]) { if (done) done(); return; }
    if (typeof createImageBitmap === 'function') {
      createImageBitmap(blob).then(function (bm) {
        assets[path] = toCanvas(bm, bm.width, bm.height);
        if (bm.close) bm.close();
        delete packBlobs[path];
        delete decoding[path];
        scheduleNotify();
        if (done) done();
      }).catch(function () {
        decodeViaImg(path, blob, done);
      });
    } else {
      decodeViaImg(path, blob, done);
    }
  }

  function decodeViaImg(path, blob, done) {
    var url = URL.createObjectURL(blob);
    var img = new Image();
    img.onload = function () {
      assets[path] = toCanvas(img, img.naturalWidth, img.naturalHeight);
      URL.revokeObjectURL(url);
      delete packBlobs[path];
      delete decoding[path];
      scheduleNotify();
      if (done) done();
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      delete decoding[path];
      if (done) done();
    };
    img.src = url;
  }

  function fetchDirect(path, done) {
    if (assets[path]) { delete decoding[path]; if (done) done(); return; }
    var tries = 0;
    function attempt() {
      var img = new Image();
      img.onload = function () {
        assets[path] = toCanvas(img, img.naturalWidth, img.naturalHeight);
        delete decoding[path];
        scheduleNotify();
        if (done) done();
      };
      img.onerror = function () {
        if (++tries < 3) { setTimeout(attempt, 200 * tries); return; }
        delete decoding[path];
        if (done) done();
      };
      img.src = 'assets/' + path + (tries ? '?r=' + Date.now() + tries : '');
    }
    attempt();
  }

  function deferPath(path, urgent) {
    if (!path || assets[path] || decoding[path] || deferredSet[path]) return;
    deferredSet[path] = true;
    if (urgent) deferredUrgent.push(path);
    else deferredPriority.push(path);
  }

  function flushDeferred() {
    if (deferredUrgent.length > 0) {
      var keepU = [];
      for (var i = 0; i < deferredUrgent.length; i++) {
        var u = deferredUrgent[i];
        if (assets[u] || decoding[u]) { delete deferredSet[u]; continue; }
        if (packBlobs[u] || packsPending <= 0) {
          delete deferredSet[u];
          urgentQueue.push(u);
        } else {
          keepU.push(u);
        }
      }
      deferredUrgent = keepU;
    }
    if (deferredPriority.length > 0) {
      var readyP = [], keepP = [];
      for (var j = 0; j < deferredPriority.length; j++) {
        var p = deferredPriority[j];
        if (assets[p] || decoding[p]) { delete deferredSet[p]; continue; }
        if (packBlobs[p] || packsPending <= 0) {
          delete deferredSet[p];
          readyP.push(p);
        } else {
          keepP.push(p);
        }
      }
      deferredPriority = keepP;
      for (var k = readyP.length - 1; k >= 0; k--) priorityQueue.unshift(readyP[k]);
    }
  }

  function requestUrgent(path) {
    if (!path || assets[path] || decoding[path] || path.indexOf('sprites/p_') === 0) return;
    var blob = packBlobs[path];
    if (blob) {
      decoding[path] = true;
      decodeBlob(path, blob);
      return;
    }
    if (packsPending > 0 && (path.indexOf('sprites/m_') === 0 || path.indexOf('sprites/h_') === 0)) {
      deferPath(path, true);
      return;
    }
    decoding[path] = true;
    fetchDirect(path);
  }

  RP.asset = function (path) {
    var got = assets[path];
    if (got) return got;
    requestUrgent(path);
    return null;
  };
  RP.hasAsset = function (path) {
    if (assets[path]) return true;
    requestUrgent(path);
    return false;
  };
  RP.isAssetReady = function (path) {
    return !!(path && assets[path]);
  };

  function unpackBuffer(buf) {
    var dv = new DataView(buf);
    var hdrLen = dv.getUint32(0, true);
    var hdrStr = new TextDecoder('utf-8').decode(new Uint8Array(buf, 4, hdrLen));
    var entries = JSON.parse(hdrStr);
    var base = 4 + hdrLen;
    var out = [];
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      var blob = new Blob([buf.slice(base + e[1], base + e[1] + e[2])], { type: 'image/webp' });
      out.push([e[0], blob]);
    }
    return out;
  }

  function pumpBackground() {
    pumpScheduled = false;
    while (bgActive < 4) {
      var path = null;
      var direct = false;
      while (urgentQueue.length > 0 && !path) {
        var u = urgentQueue.shift();
        if (assets[u] || decoding[u]) continue;
        if (packBlobs[u]) { path = u; }
        else if (packsPending > 0) { deferPath(u, true); }
        else { path = u; direct = true; }
      }
      while (!path && priorityQueue.length > 0) {
        var p = priorityQueue.shift();
        if (assets[p] || decoding[p]) continue;
        if (packBlobs[p]) { path = p; }
        else if (packsPending > 0) { deferPath(p, false); }
        else { path = p; direct = true; }
      }
      while (!path && idleQueue.length > 0) {
        var d = idleQueue.shift();
        if (!assets[d] && !decoding[d] && packBlobs[d]) path = d;
      }
      if (!path) return;
      bgActive++;
      decoding[path] = true;
      var finish = function () {
        bgActive--;
        schedulePump();
      };
      if (direct) fetchDirect(path, finish);
      else decodeBlob(path, packBlobs[path], finish);
    }
  }

  function schedulePump() {
    if (pumpScheduled) return;
    if (urgentQueue.length === 0 && priorityQueue.length === 0 && idleQueue.length === 0) return;
    pumpScheduled = true;
    if (urgentQueue.length > 0 || priorityQueue.length > 0) {
      setTimeout(pumpBackground, 8);
    } else if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(pumpBackground, { timeout: 250 });
    } else {
      setTimeout(pumpBackground, 40);
    }
  }

  /** Prioritizes a pipe-separated list of asset paths (e.g. active party, current battle, run theme & level monsters). */
  RP.prioritize = function (csv) {
    if (!csv) return;
    var parts = csv.split('|');
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      if (!p || assets[p] || decoding[p]) continue;
      priorityQueue.unshift(p);
    }
    schedulePump();
  };

  function fetchPack(url, addToIdle) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.arrayBuffer();
    }).then(function (buf) {
      var items = unpackBuffer(buf);
      for (var i = 0; i < items.length; i++) {
        var p = items[i][0], blob = items[i][1];
        if (!assets[p]) {
          packBlobs[p] = blob;
          if (addToIdle && !queuedSet[p]) {
            queuedSet[p] = true;
            idleQueue.push(p);
          }
        }
      }
      packsPending = Math.max(0, packsPending - 1);
      flushDeferred();
      schedulePump();
    }).catch(function (e) {
      console.warn('pack load fallback:', url, e);
      packsPending = Math.max(0, packsPending - 1);
      flushDeferred();
      schedulePump();
    });
  }

  function loadCorePack(done) {
    var bar = document.getElementById('bar');
    if (bar) bar.style.width = '20%';
    fetch('assets/pack-core-9a124c1.bin').then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.arrayBuffer();
    }).then(function (buf) {
      if (bar) bar.style.width = '45%';
      var items = unpackBuffer(buf);
      var total = items.length, left = total;
      if (total === 0) { done(); return; }
      for (var i = 0; i < items.length; i++) {
        (function (p, blob) {
          decoding[p] = true;
          decodeBlob(p, blob, function () {
            left--;
            if (bar) bar.style.width = Math.round(45 + 55 * (total - left) / total) + '%';
            if (left === 0) done();
          });
        })(items[i][0], items[i][1]);
      }
    }).catch(function () {
      // Fallback if pack-core.bin is unavailable (e.g. dev server without build.sh)
      fetch('assets/list-9a124c1.json').then(function (r) { return r.json(); }).then(function (list) {
        var core = list.filter(function (p) { return p.indexOf('ui/') === 0 || p.indexOf('backgrounds/') === 0; });
        var left = core.length;
        if (left === 0) { done(); return; }
        core.forEach(function (p) { fetchDirect(p, function () { if (--left === 0) done(); }); });
      }).catch(function () { done(); });
    });
  }

  /** The sheets draw on a canvas, which doesn't fetch @font-face fonts by itself: ask for them early. */
  function preloadFonts() {
    try {
      if (!document.fonts || !document.fonts.load) return;
      ['700 16px "Barlow Condensed"', '600 16px "Barlow Condensed"', '400 16px "Source Serif 4"', '700 16px "Source Serif 4"', 'italic 400 16px "Source Serif 4"']
        .forEach(function (f) { document.fonts.load(f).catch(function () {}); });
    } catch (e) {}
  }


  // ---- Patreon multi-device cloud sync (api.rogueparty.app) ----
  RP.cloud = (function () {
    var API_ORIGIN = 'https://api.rogueparty.app';
    var SAVE_PREFIXES = ['rp/roguepartygame/', 'rp/rogueparty/'];
    var SYNCED_AT_KEY = 'rp_cloud_synced_at';
    var DIRTY_KEY = 'rp_cloud_dirty';

    var state = {
      checked: false,
      offline: false,
      signedIn: false,
      name: '',
      tier: 0,
      tierName: '',
      canSync: false,
      unlockAll: false,
      hasCloudSave: false,
      cloudUpdatedAt: 0,
      cloudSummary: '',
      syncing: false,
      lastSyncedAt: Number(safeLsGet(SYNCED_AT_KEY) || '0') || 0,
      localDirty: safeLsGet(DIRTY_KEY) === '1',
      lastError: ''
    };

    var onStatus = null, onConflict = null, onApplied = null;
    var initialized = false;
    var applying = false;
    var uploadTimer = null;
    var popupWin = null;
    var popupPoll = null;
    var conflictNotifiedAt = 0;

    function safeLsGet(k) {
      try { return localStorage.getItem(k); } catch (e) { return null; }
    }
    function safeLsSet(k, v) {
      try { localStorage.setItem(k, v); } catch (e) {}
    }
    function safeLsRemove(k) {
      try { localStorage.removeItem(k); } catch (e) {}
    }

    function isSaveKey(k) {
      if (!k) return false;
      for (var i = 0; i < SAVE_PREFIXES.length; i++) {
        if (k.indexOf(SAVE_PREFIXES[i]) === 0) return true;
      }
      return false;
    }

    function collectSaveData() {
      var data = {};
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (!isSaveKey(k)) continue;
          var v = localStorage.getItem(k);
          if (typeof v === 'string') data[k] = v;
        }
      } catch (e) {}
      return data;
    }

    function hasLocalProgress() {
      var data = collectSaveData();
      if (data['rp/roguepartygame/run']) return true;
      if (data['rp/roguepartygame/books'] && data['rp/roguepartygame/books'].length > 2) return true;
      if (data['rp/roguepartygame/journal_seen'] && data['rp/roguepartygame/journal_seen'].length > 2) return true;
      if (data['rp/roguepartygame/builds'] && data['rp/roguepartygame/builds'].length > 2) return true;
      var ren = data['rp/roguepartygame/renown'];
      if (ren && ren.charAt(0) === 'i' && Number(ren.slice(1)) > 0) return true;
      var best = data['rp/roguepartygame/best'];
      if (best && best.charAt(0) === 'i' && Number(best.slice(1)) > 0) return true;
      return false;
    }

    function applySaveData(data, updatedAt) {
      applying = true;
      try {
        var existing = [];
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (isSaveKey(k)) existing.push(k);
        }
        for (var j = 0; j < existing.length; j++) localStorage.removeItem(existing[j]);
        var keys = Object.keys(data || {});
        for (var m = 0; m < keys.length; m++) {
          var nk = keys[m], nv = data[nk];
          if (isSaveKey(nk) && typeof nv === 'string') localStorage.setItem(nk, nv);
        }
        var ts = Number(updatedAt || Date.now()) || Date.now();
        state.lastSyncedAt = ts;
        state.cloudUpdatedAt = ts;
        state.hasCloudSave = true;
        state.localDirty = false;
        safeLsSet(SYNCED_AT_KEY, String(ts));
        safeLsRemove(DIRTY_KEY);
      } catch (e) {}
      applying = false;
      emitStatus();
      if (onApplied) try { onApplied(); } catch (e) {}
    }

    function cleanPipe(s) {
      return String(s == null ? '' : s).replace(/[|\r\n]/g, ' ');
    }

    function emitStatus() {
      if (onStatus) try { onStatus(); } catch (e) {}
    }

    function statusPipe() {
      return [
        state.checked ? '1' : '0',
        state.offline ? '1' : '0',
        state.signedIn ? '1' : '0',
        state.canSync ? '1' : '0',
        state.unlockAll ? '1' : '0',
        String(state.tier || 0),
        state.hasCloudSave ? '1' : '0',
        String(state.cloudUpdatedAt || 0),
        String(state.lastSyncedAt || 0),
        state.syncing ? '1' : '0',
        cleanPipe(state.name),
        cleanPipe(state.tierName),
        cleanPipe(state.lastError)
      ].join('|');
    }

    function stopPopupPoll() {
      if (popupPoll) { clearInterval(popupPoll); popupPoll = null; }
      popupWin = null;
    }

    function init(statusCb, conflictCb, appliedCb) {
      onStatus = statusCb;
      onConflict = conflictCb;
      onApplied = appliedCb;
      if (initialized) {
        emitStatus();
        return;
      }
      initialized = true;

      // Strip ?patreon=... query param cleanly if redirected back on mobile
      try {
        var u = new URL(location.href);
        if (u.searchParams.has('patreon')) {
          var pFlag = u.searchParams.get('patreon');
          u.searchParams.delete('patreon');
          history.replaceState(null, '', u.pathname + (u.search || '') + (u.hash || ''));
          if (pFlag === 'err') state.lastError = 'Patreon sign-in was canceled or failed.';
        }
      } catch (e) {}

      window.addEventListener('message', function (ev) {
        if (ev.origin !== API_ORIGIN) return;
        if (!ev.data || ev.data.type !== 'RP_PATREON_AUTH') return;
        stopPopupPoll();
        if (ev.data.ok) {
          state.lastError = '';
          refresh(true);
        } else {
          state.lastError = String(ev.data.error || 'Patreon sign-in failed.');
          emitStatus();
        }
      });

      refresh(false);
    }

    function refresh(force) {
      state.syncing = true;
      emitStatus();
      var url = API_ORIGIN + '/api/me' + (force ? '?refresh=1' : '');
      fetch(url, { method: 'GET', credentials: 'include' })
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .then(function (d) {
          state.checked = true;
          state.offline = false;
          state.syncing = false;
          state.lastError = '';
          state.signedIn = Boolean(d && d.signedIn);
          state.name = (d && d.name) || '';
          state.tier = Number((d && d.tier) || 0);
          state.tierName = (d && d.tierName) || '';
          state.canSync = Boolean(d && d.canSync);
          state.unlockAll = Boolean(d && d.unlockAll);
          state.hasCloudSave = Boolean(d && d.hasCloudSave);
          state.cloudUpdatedAt = Number((d && d.cloudUpdatedAt) || 0);
          state.cloudSummary = (d && d.cloudSummary) || '';
          emitStatus();

          if (state.signedIn && state.canSync) {
            reconcileAfterAuth();
          }
        })
        .catch(function () {
          state.checked = true;
          state.offline = true;
          state.syncing = false;
          emitStatus();
        });
    }

    function reconcileAfterAuth() {
      var cloudNewer = state.hasCloudSave && state.cloudUpdatedAt > state.lastSyncedAt + 1000;
      if (cloudNewer) {
        var localHasData = hasLocalProgress();
        if (!localHasData || (!state.localDirty && state.lastSyncedAt > 0)) {
          download();
        } else if (conflictNotifiedAt !== state.cloudUpdatedAt) {
          conflictNotifiedAt = state.cloudUpdatedAt;
          if (onConflict) try { onConflict(); } catch (e) {}
        }
      } else if (!state.hasCloudSave && hasLocalProgress()) {
        upload(true);
      } else if (state.localDirty) {
        upload(true);
      }
    }

    function signIn() {
      state.lastError = '';
      emitStatus();
      var startUrl = API_ORIGIN + '/auth/patreon/start?mode=popup';
      var w = 540, h = 680;
      var left = Math.max(0, Math.round((screen.width - w) / 2));
      var top = Math.max(0, Math.round((screen.height - h) / 2));
      var win = null;
      try {
        win = window.open(startUrl, 'rp_patreon_oauth', 'width=' + w + ',height=' + h + ',left=' + left + ',top=' + top);
      } catch (e) {}
      if (!win) {
        // Mobile Safari / PWA / popup blocked: fall back to clean same-tab redirect
        location.href = API_ORIGIN + '/auth/patreon/start?mode=redirect';
        return;
      }
      popupWin = win;
      stopPopupPoll();
      popupWin = win;
      popupPoll = setInterval(function () {
        if (!popupWin || popupWin.closed) {
          stopPopupPoll();
          refresh(true);
        }
      }, 600);
    }

    function upload(silent) {
      if (!state.signedIn || !state.canSync) return;
      if (uploadTimer) { clearTimeout(uploadTimer); uploadTimer = null; }
      state.syncing = true;
      state.lastError = '';
      emitStatus();

      var data = collectSaveData();
      fetch(API_ORIGIN + '/api/save', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: data })
      })
        .then(function (r) {
          return r.json().then(function (j) { return { ok: r.ok, status: r.status, body: j }; });
        })
        .then(function (res) {
          state.syncing = false;
          if (!res.ok) {
            state.lastError = res.status === 403 ? 'Active Patreon subscription required to sync.' : 'Cloud upload failed.';
            emitStatus();
            if (!silent) RP.toast(state.lastError, 2600);
            return;
          }
          var ts = Number((res.body && res.body.updatedAt) || Date.now());
          state.hasCloudSave = true;
          state.cloudUpdatedAt = ts;
          state.lastSyncedAt = ts;
          state.localDirty = false;
          safeLsSet(SYNCED_AT_KEY, String(ts));
          safeLsRemove(DIRTY_KEY);
          emitStatus();
          if (!silent) RP.toast('Save uploaded to cloud!', 2200);
        })
        .catch(function () {
          state.syncing = false;
          state.lastError = 'Could not reach sync server.';
          emitStatus();
          if (!silent) RP.toast('Could not reach sync server.', 2400);
        });
    }

    function download() {
      if (!state.signedIn || !state.canSync) return;
      state.syncing = true;
      state.lastError = '';
      emitStatus();
      fetch(API_ORIGIN + '/api/save', { method: 'GET', credentials: 'include' })
        .then(function (r) {
          return r.json().then(function (j) { return { ok: r.ok, status: r.status, body: j }; });
        })
        .then(function (res) {
          state.syncing = false;
          if (!res.ok) {
            state.lastError = res.status === 403 ? 'Active Patreon subscription required to download.' : 'Cloud download failed.';
            emitStatus();
            RP.toast(state.lastError, 2600);
            return;
          }
          if (!res.body || !res.body.exists || !res.body.data) {
            emitStatus();
            RP.toast('No cloud save found yet.', 2200);
            return;
          }
          applySaveData(res.body.data, res.body.updatedAt);
        })
        .catch(function () {
          state.syncing = false;
          state.lastError = 'Could not reach sync server.';
          emitStatus();
          RP.toast('Could not reach sync server.', 2400);
        });
    }

    function signOut() {
      if (uploadTimer) { clearTimeout(uploadTimer); uploadTimer = null; }
      fetch(API_ORIGIN + '/api/logout', { method: 'POST', credentials: 'include' })
        .catch(function () {})
        .finally(function () {
          state.signedIn = false;
          state.name = '';
          state.tier = 0;
          state.tierName = '';
          state.canSync = false;
          state.unlockAll = false;
          state.hasCloudSave = false;
          state.cloudUpdatedAt = 0;
          state.syncing = false;
          state.lastError = '';
          emitStatus();
          RP.toast('Signed out of Patreon.', 2000);
        });
    }

    function notifyLocalChange(key) {
      if (applying || !isSaveKey(key)) return;
      state.localDirty = true;
      safeLsSet(DIRTY_KEY, '1');
      if (!state.signedIn || !state.canSync) return;
      if (uploadTimer) clearTimeout(uploadTimer);
      uploadTimer = setTimeout(function () {
        uploadTimer = null;
        upload(true);
      }, 2500);
    }

    return {
      init: init,
      refresh: refresh,
      signIn: signIn,
      upload: upload,
      download: download,
      signOut: signOut,
      notifyLocalChange: notifyLocalChange,
      statusPipe: statusPipe
    };
  })();

  RP.copyText = function (text) {
    var done = function () { RP.toast('Run summary copied!', 2200); };
    var fallback = function () {
      try {
        var ta = document.createElement('textarea');
        ta.value = text || '';
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        done();
      } catch (e) {
        RP.toast('Could not copy to clipboard.', 2400);
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text || '').then(done, fallback);
    } else {
      fallback();
    }
  };

  RP.downloadPng = function (canvas, filename) {
    if (!canvas) return;
    var name = filename || 'rogue-party-run.png';
    var trigger = function (href, revoke) {
      var a = document.createElement('a');
      a.href = href;
      a.download = name;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (revoke) setTimeout(function () { try { URL.revokeObjectURL(href); } catch (e) {} }, 2500);
      RP.toast('Share card saved!', 2200);
    };
    try {
      if (canvas.toBlob) {
        canvas.toBlob(function (blob) {
          if (blob) {
            trigger(URL.createObjectURL(blob), true);
          } else {
            trigger(canvas.toDataURL('image/png'), false);
          }
        }, 'image/png');
      } else {
        trigger(canvas.toDataURL('image/png'), false);
      }
    } catch (e) {
      RP.toast('Could not save share card.', 2400);
    }
  };

  RP.boot = function () {
    preloadFonts();
    // the service worker keeps a copy of the game, so the home screen icon also starts it offline
    try {
      if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost'))
        navigator.serviceWorker.register('sw.js').catch(function () {});
    } catch (e) {}
    try { RP.place(); } catch (e) {}                                    // place game & desktop footer
    loadCorePack(function () {
      var l = document.getElementById('loading');
      if (l) l.remove();
      try { main([]); } catch (e) { RP.fatal(String(e && e.stack || e)); }
      // Background download: 1 request for hero sprites, 1 request for monster sprites.
      // Monsters decode ONLY when prioritized for the active run's theme/level or requested on demand!
      setTimeout(function () {
        fetchPack('assets/pack-heroes-9a124c1.bin', true);
        fetchPack('assets/pack-monsters-9a124c1.bin', false);
      }, 30);
    });
  };
})();
