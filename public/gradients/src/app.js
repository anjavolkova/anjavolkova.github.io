/* Backdrop — UI wiring. Runs in the browser and inside the Figma plugin
   (window.BACKDROP_FIGMA === true), where exports go to the canvas instead of a download. */
(function () {
  'use strict';
  const { GradientRenderer, MODES, PARAMS, DEFAULTS } = window.GradientLab;
  const PRESETS = window.GradientPresets || [];
  const IN_FIGMA = !!window.BACKDROP_FIGMA;
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, attrs = {}, kids = []) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null) continue; if (k === 'text') n.textContent = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v);
    }
    [].concat(kids).forEach(c => c && n.append(c));
    return n;
  };
  const clone = o => JSON.parse(JSON.stringify(o));
  // Browser: localStorage. Figma: the plugin's clientStorage (localStorage is unavailable in plugin
  // windows), mirrored in memory here and saved through the plugin a moment after each change.
  const figData = {};
  let figSaveTimer = null, figLoaded = false;
  const store = IN_FIGMA ? {
    get(k, d) { return k in figData ? clone(figData[k]) : d; },
    set(k, v) {
      figData[k] = clone(v);
      if (!figLoaded) return;            // don't overwrite saved data before it has been read back
      clearTimeout(figSaveTimer);
      figSaveTimer = setTimeout(() => parent.postMessage({ pluginMessage: { type: 'storage-set', data: figData } }, '*'), 400);
    },
  } : {
    get(k, d) { try { const v = localStorage.getItem('backdrop:' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('backdrop:' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  };

  // ---------- state ----------
  let state = Object.assign(clone(DEFAULTS), clone(PRESETS[0] || {}));
  delete state.name;
  const saved = store.get('state', null);
  if (saved && typeof saved === 'object') state = Object.assign(clone(DEFAULTS), saved);
  let size = store.get('size', { w: 1920, h: 1080 });
  const undo = [], redo = [];
  let playing = true, phase = 0, lastT = performance.now();

  // ---------- renderer ----------
  const canvas = $('#stage-canvas');
  let renderer;
  try { renderer = new GradientRenderer(canvas); }
  catch (e) { $('#stage-error').hidden = false; $('#stage-error').textContent = 'Could not start WebGL2: ' + e.message; return; }

  function previewSize() {
    const box = $('#stage-box').getBoundingClientRect();
    const ar = size.w / size.h;
    let w = box.width, h = w / ar;
    if (h > box.height) { h = box.height; w = h * ar; }
    canvas.style.width = Math.floor(w) + 'px';
    canvas.style.height = Math.floor(h) + 'px';
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    const cap = 1800 / Math.max(pw, ph);                          // keep the live preview light
    if (cap < 1) { pw = Math.round(pw * cap); ph = Math.round(ph * cap); }
    // The shader is resolution-independent except pixel-scale AA and grain; scale grain to match export look.
    return { w: Math.max(2, pw), h: Math.max(2, ph) };
  }
  let pv = { w: 2, h: 2 };
  const ro = new ResizeObserver(() => { pv = previewSize(); draw(); });
  ro.observe($('#stage-box'));

  function draw() { renderer.render(state, pv.w, pv.h, phase, pv.w / outSize().w); }
  function tick(t) {
    const dt = (t - lastT) / 1000; lastT = t;
    if (playing && state.cycles > 0) { phase = (phase + dt / state.loop) % 1; draw(); updateScrub(); }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // ---------- history ----------
  let pending = null;
  function commit(before) {
    undo.push(before); if (undo.length > 100) undo.shift(); redo.length = 0;
    store.set('state', state); refreshUndo();
  }
  function change(mutator, { live = false } = {}) {
    if (!pending) pending = clone(state);
    mutator(state);
    draw();
    if (!live) { commit(pending); pending = null; }
  }
  function endLive() { if (pending) { commit(pending); pending = null; } }
  function restore(s) { state = Object.assign(clone(DEFAULTS), s); store.set('state', state); syncControls(); draw(); refreshUndo(); }
  function doUndo() { if (!undo.length) return; redo.push(clone(state)); restore(undo.pop()); }
  function doRedo() { if (!redo.length) return; undo.push(clone(state)); restore(redo.pop()); }
  function refreshUndo() { $('#undo').disabled = !undo.length; $('#redo').disabled = !redo.length; }
  $('#undo').addEventListener('click', doUndo);
  $('#redo').addEventListener('click', doRedo);
  document.addEventListener('keydown', e => {
    if (e.target.matches('input[type=text],input[type=number],textarea')) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
    else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); doRedo(); }
    else if (e.key === ' ' && !e.target.matches('button,input,select')) { e.preventDefault(); togglePlay(); }
  });

  // ---------- presets ----------
  const thumbCanvas = document.createElement('canvas');
  let thumbR = null;
  try { thumbR = new GradientRenderer(thumbCanvas); } catch (e) { /* thumbnails optional */ }
  function thumb(s) {
    if (!thumbR) return '';
    thumbR.render(Object.assign(clone(DEFAULTS), s), 160, 160, 0.15, 160 / 1080);
    return thumbCanvas.toDataURL('image/jpeg', 0.85);
  }
  function applyPreset(p) {
    change(st => { const keepLoop = st.loop; Object.assign(st, clone(DEFAULTS), clone(p)); delete st.name; st.loop = keepLoop; });
    syncControls();
  }
  function renderPresets() {
    const grid = $('#presets'); grid.textContent = '';
    const mine = store.get('mine', []);
    const all = PRESETS.map(p => ({ p, mine: false })).concat(mine.map(p => ({ p, mine: true })));
    all.forEach(({ p, mine: isMine }, i) => {
      const b = el('button', { class: 'preset', type: 'button', title: p.name, onclick: () => applyPreset(p) });
      const img = el('img', { alt: '', src: thumb(p), width: 80, height: 80 });
      b.append(img, el('span', { text: p.name }));
      if (isMine) {
        const x = el('span', { class: 'del', role: 'button', 'aria-label': 'Delete ' + p.name, text: '×' });
        x.addEventListener('click', ev => {
          ev.stopPropagation();
          const list = store.get('mine', []); list.splice(i - PRESETS.length, 1); store.set('mine', list); renderPresets();
        });
        b.append(x);
      }
      grid.append(b);
    });
  }
  $('#save-preset').addEventListener('click', () => {
    const name = ($('#preset-name').value || '').trim() || 'My look ' + (store.get('mine', []).length + 1);
    const list = store.get('mine', []); list.push(Object.assign(clone(state), { name })); store.set('mine', list);
    $('#preset-name').value = ''; renderPresets(); toast('Saved “' + name + '”' + (IN_FIGMA ? '' : ' in this browser'));
  });

  // ---------- randomize ----------
  const rnd = (a, b) => a + Math.random() * (b - a);
  function randomPalette() {
    const h = Math.random() * 360, spread = rnd(30, 140), n = 3 + Math.floor(Math.random() * 3);
    const dark = Math.random() < 0.7;
    return Array.from({ length: n }, (_, i) => {
      const t = i / (n - 1);
      const l = dark ? 0.85 - t * 0.7 : 0.25 + t * 0.6;
      return hsl((h + spread * t) % 360, rnd(0.6, 1), l);
    });
  }
  function hsl(h, s, l) {
    const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
    return '#' + [f(0), f(8), f(4)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
  }
  $('#shuffle').addEventListener('click', () => {
    change(s => {
      s.mode = MODES[Math.floor(Math.random() * MODES.length)].id;
      s.count = Math.round(rnd(3, 18)); s.thick = rnd(0.4, 1); s.shape = rnd(0.1, 0.9); s.variation = rnd(0.3, 0.95);
      s.soft = rnd(0.05, 0.8); s.colorMix = rnd(0, 1); s.angle = Math.random() < 0.6 ? 0 : Math.round(rnd(0, 360));
      s.warp = Math.random() < 0.6 ? 0 : rnd(0.05, 0.4); s.seed = Math.round(rnd(1, 99)); s.colors = randomPalette();
      s.cx = 0; s.cy = 0; s.scale = 1; s.colorShift = 0; s.aux = rnd(0.3, 1); s.rib = Math.random() < 0.5 ? 0 : rnd(0.2, 0.8);
      const m = MODES.find(x => x.id === s.mode);
      s.variant = m.variants ? Math.floor(Math.random() * m.variants.options.length) : 0;
      if (s.mode === 'bars') { s.shape = rnd(0, 0.5); s.aux = rnd(0.7, 1); }
      if (s.mode === 'flow') s.count = Math.round(rnd(3, 7));
      if (s.mode === 'fluted') s.count = Math.round(rnd(12, 40));
    });
    syncControls();
  });
  $('#reseed').addEventListener('click', () => { change(s => { s.seed = Math.round(rnd(1, 999)); }); });

  // ---------- mode ----------
  const modeBox = $('#modes');
  MODES.forEach(m => {
    modeBox.append(el('button', { type: 'button', 'data-mode': m.id, text: m.name, onclick: () => {
      if (state.mode === m.id) return;
      change(s => { s.mode = m.id; Object.assign(s, clone(m.defaults || {})); }); syncControls();
    } }));
  });

  $('#variant').addEventListener('change', e => { change(s => { s.variant = +e.target.value; }); });
  $('#layout').addEventListener('change', e => { change(s => { s.layout = +e.target.value; }); syncControls(); });

  // ---------- colours ----------
  function renderColors() {
    const box = $('#colors'); box.textContent = '';
    state.colors.forEach((c, i) => {
      const inp = el('input', { type: 'color', value: c, 'aria-label': 'Color ' + (i + 1) });
      inp.addEventListener('input', () => change(s => { s.colors[i] = inp.value; }, { live: true }));
      inp.addEventListener('change', endLive);
      const wrap = el('div', { class: 'swatch' }, [inp]);
      if (state.colors.length > 2) {
        wrap.append(el('button', { type: 'button', class: 'rm', 'aria-label': 'Remove color ' + (i + 1), text: '×',
          onclick: () => { change(s => { s.colors.splice(i, 1); }); renderColors(); } }));
      }
      box.append(wrap);
    });
    $('#add-color').disabled = state.colors.length >= 8;
    const tgt = $('#sw-target'), prev = tgt.value;
    tgt.textContent = '';
    tgt.append(el('option', { value: 'add', text: 'Adds it to the palette' }));
    state.colors.forEach((c, i) => tgt.append(el('option', { value: 'c' + i, text: 'Replaces color ' + (i + 1) })));
    tgt.append(el('option', { value: 'bg', text: 'Sets the background' }));
    tgt.value = [...tgt.options].some(o => o.value === prev) ? prev : 'add';
    $('#bg').value = state.bg;
    $('#grad-bar').style.background = 'linear-gradient(90deg,' + state.colors.join(',') + ')';
  }
  $('#add-color').addEventListener('click', () => {
    change(s => { s.colors.push(hsl(Math.random() * 360, 0.8, 0.6)); }); renderColors();
  });
  $('#reverse').addEventListener('click', () => { change(s => { s.colors.reverse(); }); renderColors(); });
  $('#new-palette').addEventListener('click', () => { change(s => { s.colors = randomPalette(); }); renderColors(); });
  $('#bg').addEventListener('input', e => change(s => { s.bg = e.target.value; }, { live: true }));
  $('#bg').addEventListener('change', endLive);

  // ---------- sliders ----------
  const sliders = {};
  const groups = {};
  PARAMS.forEach(p => {
    if (!groups[p.group]) {
      const det = el('details', { class: 'group' }); det.open = true;
      det.append(el('summary', { text: p.group }));
      groups[p.group] = det; $('#sliders').append(det);
    }
    const id = 'p-' + p.key;
    const range = el('input', { type: 'range', id, min: p.min, max: p.max, step: p.step });
    const num = el('input', { type: 'number', min: p.min, max: p.max, step: p.step, 'aria-label': p.label, class: 'num' });
    const lab = el('label', { for: id, text: p.label });
    range.addEventListener('input', () => { num.value = range.value; change(s => { s[p.key] = +range.value; }, { live: true }); paintRange(range); });
    range.addEventListener('change', endLive);
    range.addEventListener('dblclick', () => { change(s => { s[p.key] = DEFAULTS[p.key]; }); syncControls(); });
    num.addEventListener('change', () => {
      const v = Math.min(p.max, Math.max(p.min, +num.value || 0));
      change(s => { s[p.key] = v; }); syncControls();
    });
    const row = el('div', { class: 'row' }, [el('div', { class: 'row-top' }, [lab, num]), range]);
    sliders[p.key] = { range, num, lab, p };
    groups[p.group].append(row);
  });
  function paintRange(r) {
    const pct = (r.value - r.min) / (r.max - r.min) * 100;
    r.style.setProperty('--pct', pct + '%');
  }

  function syncControls() {
    for (const [k, { range, num, lab, p }] of Object.entries(sliders)) {
      range.value = state[k]; num.value = +(+state[k]).toFixed(3); paintRange(range);
      const mode = MODES.find(m => m.id === state.mode) || MODES[0];
      lab.textContent = (mode.labels && mode.labels[k]) || p.label;
      range.closest('.row').hidden = !!(mode.hide && mode.hide.includes(k)) || ((k === 'seamPos' || k === 'seamBlur' || k === 'rowB') && !(state.layout > 0));
    }
    modeBox.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === state.mode));
    const md = MODES.find(m => m.id === state.mode) || MODES[0];
    const vr = $('#variant-row'), vs = $('#variant');
    vr.hidden = !md.variants;
    if (md.variants) {
      $('#variant-label').textContent = md.variants.label;
      vs.textContent = '';
      md.variants.options.forEach((o, i) => vs.append(el('option', { value: i, text: o })));
      vs.value = String(Math.min(state.variant | 0, md.variants.options.length - 1));
    }
    $('#layout-row').hidden = !md.layouts;
    if (md.layouts) {
      const ls = $('#layout'); ls.textContent = '';
      md.layouts.forEach((o, i) => ls.append(el('option', { value: i, text: o })));
      ls.value = String(Math.min(state.layout | 0, md.layouts.length - 1));
    }
    $('#bg-row').classList.toggle('off', !md.usesBg);
    $('#bg-note').hidden = !!md.usesBg;
    renderColors();
    $('#play').textContent = playing ? 'Pause' : 'Play';
  }

  // ---------- playback ----------
  function togglePlay() { playing = !playing; lastT = performance.now(); $('#play').textContent = playing ? 'Pause' : 'Play'; }
  $('#play').addEventListener('click', togglePlay);
  const scrub = $('#scrub');
  function updateScrub() { scrub.value = Math.round(phase * 1000); paintRange(scrub); $('#time').textContent = (phase * state.loop).toFixed(1) + ' / ' + state.loop + ' s'; }
  scrub.addEventListener('input', () => { phase = scrub.value / 1000; playing = false; $('#play').textContent = 'Play'; draw(); updateScrub(); });

  // ---------- size ----------
  const SIZES = [
    ['1:1', 1080, 1080], ['4:5', 1080, 1350], ['9:16', 1080, 1920], ['16:9', 1920, 1080], ['3:2', 1800, 1200], ['Desktop', 2560, 1600],
  ];
  const sizeBox = $('#sizes');
  SIZES.forEach(([n, w, h]) => sizeBox.append(el('button', { type: 'button', 'data-w': w, 'data-h': h, text: n, onclick: () => setSize(w, h) })));
  // Full phone screens (portrait, physical pixels). Apple figures from apple.com tech specs.
  const PHONES = [
    ['iPhone 17 / 17 Pro', 1206, 2622], ['iPhone 17 Pro Max', 1320, 2868], ['iPhone Air', 1260, 2736],
    ['iPhone 16 / 15', 1179, 2556], ['Android (1080 × 2400)', 1080, 2400],
  ];
  const phoneSel = $('#phone');
  const sw = Math.round(Math.min(screen.width, screen.height) * (window.devicePixelRatio || 1));
  const sh = Math.round(Math.max(screen.width, screen.height) * (window.devicePixelRatio || 1));
  const phoneOpts = [];
  const coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  if (!IN_FIGMA && coarse && sw >= 300 && sh / sw > 1.6) phoneOpts.push(['This phone', sw, sh]);   // only when opened on a phone
  phoneOpts.push(...PHONES);
  phoneOpts.forEach(([n, w, h], i) => phoneSel.append(el('option', { value: i, text: n + ' · ' + w + '×' + h })));
  phoneSel.addEventListener('change', () => { const o = phoneOpts[+phoneSel.value]; if (o) setSize(o[1], o[2]); });
  $('#rotate').addEventListener('click', () => setSize(size.h, size.w));
  function setSize(w, h) {
    size = { w: Math.max(16, Math.min(8192, Math.round(w))), h: Math.max(16, Math.min(8192, Math.round(h))) };
    store.set('size', size);
    $('#w').value = size.w; $('#h').value = size.h;
    sizeBox.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.w === size.w && +b.dataset.h === size.h));
    const pi = phoneOpts.findIndex(o => o[1] === size.w && o[2] === size.h);
    phoneSel.value = pi >= 0 ? String(pi) : '';
    pv = previewSize(); draw();
  }
  $('#w').addEventListener('change', () => setSize(+$('#w').value || size.w, size.h));
  $('#h').addEventListener('change', () => setSize(size.w, +$('#h').value || size.h));
  $('#scale').addEventListener('change', () => store.set('mult', $('#scale').value));
  $('#scale').value = store.get('mult', '1');
  const outSize = () => { const m = +$('#scale').value || 1; return { w: Math.round(size.w * m / 2) * 2, h: Math.round(size.h * m / 2) * 2 }; };

  // ---------- export ----------
  const exCanvas = document.createElement('canvas');
  let exR = null;
  const exporter = () => (exR = exR || new GradientRenderer(exCanvas));
  const slug = () => 'backdrop-' + state.mode + '-' + Date.now().toString(36);

  let downloads = null;
  if (window.claude && typeof window.claude.use === 'function') {
    window.claude.use('downloads').then(d => { downloads = d; }).catch(() => {});
  }
  async function saveFile(blob, filename) {
    if (downloads) {
      try { await downloads.save({ filename, data: blob }); toast('Saved ' + filename); }
      catch (e) { toast(e && e.code === 'declined' ? 'Download cancelled' : 'Could not save: ' + (e && (e.message || e.code))); }
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: filename }); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Downloaded ' + filename);
  }
  function stillBlob(type, q) {
    const { w, h } = outSize();
    if (IN_FIGMA && (w > 4096 || h > 4096)) throw new Error('Figma images max out at 4096 px per side. Lower the size.');
    exporter().render(state, w, h, phase);
    return new Promise((res, rej) => exCanvas.toBlob(b => b ? res(b) : rej(new Error('Encoding failed')), type, q));
  }
  async function exportStill(kind) {
    try {
      busy(true, 'Rendering…');
      const blob = await stillBlob(kind === 'jpg' ? 'image/jpeg' : 'image/png', 0.95);
      if (IN_FIGMA) { await sendToFigma('image', blob); }
      else await saveFile(blob, slug() + '.' + kind);
    } catch (e) { toast(e.message); }
    finally { busy(false); }
  }
  $('#ex-png').addEventListener('click', () => exportStill('png'));
  $('#ex-jpg').addEventListener('click', () => exportStill('jpg'));

  async function encodeMp4(onProgress) {
    const { w, h } = outSize();
    const fps = +$('#fps').value || 30;
    const frames = Math.max(1, Math.round(state.loop * fps));
    const codecs = ['avc1.640034', 'avc1.640033', 'avc1.64002A', 'avc1.4d0034', 'avc1.42003E'];
    let config = null;
    for (const codec of codecs) {
      const c = { codec, width: w, height: h, bitrate: Math.min(60e6, Math.round(w * h * fps * 0.2)), framerate: fps, avc: { format: 'avc' } };
      try { if ((await VideoEncoder.isConfigSupported(c)).supported) { config = c; break; } } catch (e) { /* try next */ }
    }
    if (!config) throw new Error('This browser cannot encode H.264 at ' + w + '×' + h + '. Try a smaller size or WebM.');
    const muxer = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: 'avc', width: w, height: h, frameRate: fps }, fastStart: 'in-memory' });
    let err = null;
    const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: e => { err = e; } });
    enc.configure(config);
    const r = exporter();
    for (let i = 0; i < frames; i++) {
      if (err) throw err;
      if (cancelled) { enc.close(); throw new Error('Cancelled'); }
      r.render(state, w, h, i / frames);
      const vf = new VideoFrame(exCanvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
      enc.encode(vf, { keyFrame: i % (fps * 2) === 0 });
      vf.close();
      while (enc.encodeQueueSize > 6) await new Promise(r2 => setTimeout(r2, 4));
      if (i % 4 === 0) { onProgress(i / frames); await new Promise(r2 => setTimeout(r2, 0)); }
    }
    await enc.flush(); enc.close(); muxer.finalize();
    return new Blob([muxer.target.buffer], { type: 'video/mp4' });
  }

  async function encodeWebm(onProgress) {
    // Real-time capture: plays the loop once while recording.
    const { w, h } = outSize();
    const fps = +$('#fps').value || 30;
    const types = IN_FIGMA ? ['video/webm;codecs=vp8', 'video/webm'] : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    const mime = types.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
    if (!mime) throw new Error('This browser cannot record WebM.');
    const r = exporter();
    r.render(state, w, h, 0);
    const stream = exCanvas.captureStream(fps);
    // Figma takes videos up to 100 MB: keep the bitrate under that for the loop length
    const cap = IN_FIGMA ? Math.min(25e6, 0.8 * 100e6 * 8 / state.loop) : 40e6;
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: Math.round(Math.min(cap, w * h * fps * 0.2)) });
    const parts = [];
    rec.ondataavailable = e => e.data.size && parts.push(e.data);
    const done = new Promise(res => { rec.onstop = res; });
    const started = new Promise(res => { rec.onstart = res; });
    rec.start();
    await started;
    const t0 = performance.now(), dur = state.loop * 1000;
    await new Promise(res => {
      const step = () => {
        const p = (performance.now() - t0) / dur;
        if (p >= 1 || cancelled) return res();
        r.render(state, w, h, p); onProgress(p); requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    rec.stop(); await done;
    if (cancelled) throw new Error('Cancelled');
    return new Blob(parts, { type: 'video/webm' });
  }

  let cancelled = false;
  async function exportVideo(fmt) {
    if (state.cycles === 0) { toast('Speed is 0, so nothing moves. Raise “Speed” first.'); return; }
    cancelled = false;
    busy(true, 'Encoding…', true);
    try {
      const prog = p => { $('#busy-bar').style.width = Math.round(p * 100) + '%'; };
      let blob, ext;
      const canMp4 = 'VideoEncoder' in window && !!window.Mp4Muxer;
      if (fmt === 'mp4' && canMp4) { blob = await encodeMp4(prog); ext = 'mp4'; }
      else if (fmt === 'mp4' && !IN_FIGMA) throw new Error('MP4 needs WebCodecs (Chrome, Edge, Safari 16.4+, Firefox 130+). Try WebM.');
      else {
        // Figma's plugin window has no WebCodecs, so record the loop live as WebM (VP8)
        if (IN_FIGMA) $('#busy-label').textContent = 'Recording the loop (' + state.loop + ' s)…';
        blob = await encodeWebm(prog); ext = 'webm';
      }
      if (IN_FIGMA) await sendToFigma('video', blob);
      else await saveFile(blob, slug() + '.' + ext);
    } catch (e) { toast(e.message || String(e)); }
    finally { busy(false); }
  }
  $('#ex-mp4').addEventListener('click', () => exportVideo('mp4'));
  $('#ex-webm').addEventListener('click', () => exportVideo('webm'));
  $('#busy-cancel').addEventListener('click', () => { cancelled = true; });

  // settings as JSON (copy / paste / file)
  $('#copy-json').addEventListener('click', async () => {
    const txt = JSON.stringify(Object.assign({ app: 'backdrop', v: 1 }, state));
    try { await navigator.clipboard.writeText(txt); toast('Settings copied'); }
    catch (e) { $('#json').value = txt; $('#json').select(); toast('Copy blocked here: the settings are in the box, select and copy them'); }
  });
  $('#load-json').addEventListener('click', () => {
    try {
      const o = JSON.parse($('#json').value);
      const next = {};
      for (const k of Object.keys(DEFAULTS)) if (k in o) next[k] = o[k];
      if (next.colors && (!Array.isArray(next.colors) || !next.colors.every(c => /^#[0-9a-f]{6}$/i.test(c)))) throw new Error('bad colors');
      change(s => Object.assign(s, next)); syncControls(); toast('Settings loaded');
    } catch (e) { toast('That is not valid Backdrop settings JSON'); }
  });

  // ---------- Figma bridge ----------
  function sendToFigma(kind, blob) {
    return blob.arrayBuffer().then(buf => {
      const { w, h } = outSize();
      const name = 'Backdrop · ' + (MODES.find(m => m.id === state.mode) || {}).name;
      const settings = Object.assign(clone(state), { _size: size });
      parent.postMessage({ pluginMessage: { type: kind, bytes: new Uint8Array(buf), width: w, height: h, name, settings } }, '*');
      toast(kind === 'video' ? 'Sending video to Figma…' : 'Placing image in Figma…');
    });
  }
  if (IN_FIGMA) {
    document.documentElement.classList.add('in-figma');
    $('#ex-png').textContent = 'Place image';
    $('#ex-mp4').textContent = 'Place video';
    $('#ex-jpg').hidden = true; $('#ex-webm').hidden = true;
    $('#match-sel').hidden = false;
    let sel = null;
    window.addEventListener('message', e => {
      const m = e.data && e.data.pluginMessage; if (!m) return;
      if (m.type === 'storage') {
        Object.assign(figData, m.data || {});
        figLoaded = true;
        if (figData.state) { state = Object.assign(clone(DEFAULTS), figData.state); syncControls(); }
        if (figData.mult) $('#scale').value = figData.mult;
        if (figData.size) setSize(figData.size.w, figData.size.h); else draw();
        renderPresets();
      } else if (m.type === 'selection') {
        sel = m;
        $('#load-layer').hidden = !m.design;
        $('#match-sel').disabled = !m.width;
        $('#sel-info').textContent = m.width ? 'Selected: ' + m.count + ' layer' + (m.count > 1 ? 's' : '') + ', ' + Math.round(m.width) + '×' + Math.round(m.height) + ' — exports fill it' : 'Nothing selected — exports land as a new frame';
      } else if (m.type === 'done') toast(m.message);
      else if (m.type === 'error') toast(m.message);
    });
    // ---- swatches from the Figma file ----
    let swGroups = [];
    const HEX = /^#[0-9a-f]{6}$/i;
    function applySwatch(hex) {
      if (!HEX.test(hex)) return;
      const t = $('#sw-target').value;
      if (t === 'bg') change(s => { s.bg = hex; });
      else if (t && t[0] === 'c') change(s => { s.colors[+t.slice(1)] = hex; });
      else if (state.colors.length < 8) change(s => { s.colors.push(hex); });
      else { toast('The palette holds 8 colors. Pick “Replaces color …” instead.'); return; }
      renderColors();
    }
    function renderSwatches() {
      const box = $('#sw-groups'); box.textContent = '';
      const q = ($('#sw-filter').value || '').trim().toLowerCase();
      let shown = 0;
      swGroups.forEach(g => {
        const items = g.items ? g.items.filter(it => !q || it.name.toLowerCase().includes(q) || g.name.toLowerCase().includes(q)) : null;
        if (items && !items.length) return;
        const head = el('div', { class: 'swg-head' }, [el('b', { text: g.name, title: g.name }), el('small', { text: g.kind })]);
        if (items) {
          head.append(el('button', { type: 'button', text: 'Use as palette', title: 'Replace the palette with these colors (first 8)', onclick: () => {
            const cols = items.map(i => i.hex).filter(h => HEX.test(h)).slice(0, 8);
            if (cols.length < 2) { applySwatch(cols[0]); return; }
            change(s => { s.colors = cols; }); renderColors();
          } }));
        } else {
          head.append(el('button', { type: 'button', text: g.loading ? 'Loading…' : 'Load colors', disabled: g.loading ? '' : null, onclick: () => {
            g.loading = true; renderSwatches();
            parent.postMessage({ pluginMessage: { type: 'load-library', key: g.key } }, '*');
          } }));
        }
        const list = el('div', { class: 'sw-list' });
        (items || []).forEach(it => {
          const b = el('button', { type: 'button', class: 'sw', title: it.name + ' · ' + it.hex, 'aria-label': it.name + ' ' + it.hex, onclick: () => applySwatch(it.hex) });
          b.style.background = HEX.test(it.hex) ? it.hex : '#000';
          list.append(b);
        });
        box.append(el('div', { class: 'swg' }, [head, list]));
        shown++;
      });
      if (!shown) box.append(el('p', { class: 'hint', text: q ? 'No swatches match.' : 'No color variables, color styles or enabled libraries found. Select layers to pick up their colors.' }));
    }
    window.addEventListener('message', e => {
      const m = e.data && e.data.pluginMessage; if (!m) return;
      if (m.type === 'swatches') {
        const loaded = new Map(swGroups.filter(g => g.kind === 'Library' && g.items).map(g => [g.id, g.items]));
        swGroups = (m.groups || []).map(g => (loaded.has(g.id) ? Object.assign(g, { items: loaded.get(g.id) }) : g));
        renderSwatches();
      } else if (m.type === 'library') {
        const g = swGroups.find(x => x.key === m.key);
        if (g) { g.loading = false; g.items = m.items; if (m.error) toast('Library: ' + m.error); }
        renderSwatches();
      }
    });
    $('#sw-filter').addEventListener('input', renderSwatches);
    $('#sw-refresh').addEventListener('click', () => parent.postMessage({ pluginMessage: { type: 'refresh-swatches' } }, '*'));

    $('#load-layer').addEventListener('click', () => {
      if (!sel || !sel.design) return;
      const d = sel.design, next = {};
      for (const k of Object.keys(DEFAULTS)) if (k in d) next[k] = d[k];
      change(s => Object.assign(s, next)); syncControls();
      if (d._size && d._size.w) setSize(d._size.w, d._size.h);
      toast('Loaded the design from “' + (sel.name || 'layer') + '”');
    });
    parent.postMessage({ pluginMessage: { type: 'ready' } }, '*');
    $('#match-sel').addEventListener('click', () => { if (sel && sel.width) setSize(sel.width, sel.height); });
  }

  // ---------- UI helpers ----------
  let toastTimer;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3600);
  }
  function busy(on, label, cancellable) {
    $('#busy').hidden = !on; $('#busy-label').textContent = label || '';
    $('#busy-bar').style.width = '0%'; $('#busy-cancel').hidden = !cancellable;
    document.querySelectorAll('.export button').forEach(b => { b.disabled = on; });
  }

  $('#reset').addEventListener('click', () => { change(s => { const m = s.mode; Object.assign(s, clone(DEFAULTS)); s.mode = m; }); syncControls(); });

  // ---------- boot ----------
  renderPresets();
  syncControls();
  setSize(size.w, size.h);
  refreshUndo();
  updateScrub();
})();
