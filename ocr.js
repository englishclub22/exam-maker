/* PaperQuiz — reads photos and scanned pages (OCR).
   Tesseract.js runs as WebAssembly inside this browser tab: no server, no API
   key, nothing uploaded. The library and the language data are fetched from a
   CDN the first time a teacher needs them, then cached by the browser.
   Exposes window.ExamOcr.read(sources, options). */
(function (root) {
  'use strict';

  var VERSION = '5.1.1';
  var CDN = 'https://cdn.jsdelivr.net/npm/';
  var SCRIPT_URL = CDN + 'tesseract.js@' + VERSION + '/dist/tesseract.min.js';
  var WORKER_URL = CDN + 'tesseract.js@' + VERSION + '/dist/worker.min.js';
  var CORE_URL = CDN + 'tesseract.js-core@' + VERSION;
  var LANG_URL = 'https://tessdata.projectnaptha.com/4.0.0';

  var LANGS = { auto: 'auto', en: 'eng', ar: 'ara', both: 'ara+eng' };

  var worker = null;
  var workerLangs = null;
  var scriptPromise = null;
  var sink = null;

  var AR_DIGITS = { '\u0660': '0', '\u0661': '1', '\u0662': '2', '\u0663': '3', '\u0664': '4', '\u0665': '5', '\u0666': '6', '\u0667': '7', '\u0668': '8', '\u0669': '9', '\u06F0': '0', '\u06F1': '1', '\u06F2': '2', '\u06F3': '3', '\u06F4': '4', '\u06F5': '5', '\u06F6': '6', '\u06F7': '7', '\u06F8': '8', '\u06F9': '9' };

  /* ---------- loading ---------- */

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error('the text reader could not be downloaded')); };
      document.head.appendChild(s);
    });
  }

  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (!scriptPromise) {
      scriptPromise = loadScript(SCRIPT_URL).then(function () {
        if (!window.Tesseract) throw new Error('the text reader did not start');
        return window.Tesseract;
      });
      scriptPromise.catch(function () { scriptPromise = null; });
    }
    return scriptPromise;
  }

  function getWorker(langs) {
    if (worker && workerLangs === langs) return Promise.resolve(worker);
    var old = worker;
    worker = null;
    workerLangs = null;
    var ready = old ? old.terminate().catch(function () {}) : Promise.resolve();
    return ready.then(function () {
      return loadTesseract();
    }).then(function (T) {
      return T.createWorker(langs, 1, {
        workerPath: WORKER_URL,
        corePath: CORE_URL,
        langPath: LANG_URL,
        logger: function (m) {
          if (!sink || !m) return;
          if (m.status === 'recognizing text') sink({ phase: 'reading', progress: m.progress || 0 });
          else if (/load|initiali|language|core|worker/i.test(String(m.status))) sink({ phase: 'loading', progress: 0 });
        }
      });
    }).then(function (w) {
      worker = w;
      workerLangs = langs;
      return w;
    });
  }

  function release() {
    var w = worker;
    worker = null;
    workerLangs = null;
    sink = null;
    if (w) w.terminate().catch(function () {});
  }

  /* ---------- images ---------- */

  function naturalSize(source) {
    if (!source) return null;
    if (source.naturalWidth) return { w: source.naturalWidth, h: source.naturalHeight };
    if (source.videoWidth) return { w: source.videoWidth, h: source.videoHeight };
    if (source.width && source.height) return { w: source.width, h: source.height };
    return null;
  }

  function toCanvas(source) {
    if (source && source.tagName === 'CANVAS') return Promise.resolve(source);
    if (typeof createImageBitmap === 'function' && (source instanceof Blob || source instanceof File)) {
      return createImageBitmap(source).then(function (bmp) {
        var c = drawToCanvas(bmp, bmp.width, bmp.height);
        if (bmp.close) bmp.close();
        return c;
      }).catch(function () { return fromImageTag(source); });
    }
    return fromImageTag(source);
  }

  function fromImageTag(source) {
    return new Promise(function (resolve, reject) {
      var url = null;
      var img = source;
      if (!img || !img.tagName) {
        url = URL.createObjectURL(source);
        img = new Image();
        img.onload = function () {
          var c = drawToCanvas(img, img.naturalWidth, img.naturalHeight);
          URL.revokeObjectURL(url);
          resolve(c);
        };
        img.onerror = function () {
          URL.revokeObjectURL(url);
          reject(new Error('that picture could not be opened'));
        };
        img.src = url;
        return;
      }
      resolve(drawToCanvas(img, img.naturalWidth || img.width, img.naturalHeight || img.height));
    });
  }

  /* A page is read best when it is about 1800 pixels wide: phone photos are
     larger than that, small scans are smaller. */
  function drawToCanvas(source, w, h) {
    var scale = 1;
    if (w > 0) scale = Math.min(2.5, Math.max(0.4, 1800 / w));
    var pixels = w * h * scale * scale;
    if (pixels > 9e6) scale = Math.sqrt(9e6 / (w * h));
    var canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (ctx.imageSmoothingQuality) ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  /* Grey + light contrast stretch: phone photos come back unevenly lit, and
     this is enough to help without the artefacts heavy binarising creates. */
  function clean(canvas) {
    var ctx = canvas.getContext('2d');
    var img;
    try { img = ctx.getImageData(0, 0, canvas.width, canvas.height); } catch (e) { return canvas; }
    var d = img.data;
    var n = d.length / 4;
    var hist = new Uint32Array(256);
    var i, g;
    for (i = 0; i < n; i++) {
      g = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) | 0;
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = g;
      hist[g]++;
    }
    var lo = 0, hi = 255, acc = 0;
    for (i = 0; i < 256; i++) { acc += hist[i]; if (acc >= n * 0.02) { lo = i; break; } }
    acc = 0;
    for (i = 255; i >= 0; i--) { acc += hist[i]; if (acc >= n * 0.02) { hi = i; break; } }
    if (hi - lo > 24 && hi > lo) {
      var k = 255 / (hi - lo);
      var lut = new Uint8ClampedArray(256);
      for (i = 0; i < 256; i++) lut[i] = (i - lo) * k;
      for (i = 0; i < n; i++) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = lut[d[i * 4]];
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  /* ---------- recognising ---------- */

  function letters(s) {
    return (String(s || '').match(/[A-Za-z\u0600-\u06FF]/g) || []).length;
  }

  function tidy(text) {
    return String(text || '')
      .replace(/\r\n?/g, '\n')
      .replace(/[\u00A0\u2007\u202F]/g, ' ')
      .replace(/[\u200B-\u200D\uFEFF\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/g, '')
      .replace(/[\u0660-\u0669\u06F0-\u06F9]/g, function (c) { return AR_DIGITS[c] || c; })
      .replace(/[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /* Arabic line numbers are the weakest thing Tesseract reads: the digit and
     the full stop swap places, or the digit comes back as a symbol. The number
     always sits at the start of the line, so it is put back in order. Only
     lines that clearly start a question are touched, and only in Arabic. */
  var KEY_HEAD = /(نموذج\s*الإجابة|نموذج\s*الاجابة|الإجابات|الاجابات|مفتاح\s*الإجابة|ANSWER\s*KEY)/i;

  function repairArabicNumbering(text) {
    var lines = String(text || '').split('\n');
    var out = [];
    var next = 1;
    var hits = 0;
    var inKey = false;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (KEY_HEAD.test(line)) { inKey = true; out.push(line); continue; }
      if (inKey) { out.push(line); continue; }
      var s = line.replace(/^[\s]+/, '');
      s = s.replace(/^[.\u066B]\s*([0-9]{1,3})(?=\s|$)/, '$1. ');
      var m = /^([^.]{0,3})\s*[.\u066B]\s*([\s\S]*)$/.exec(s);
      if (!m) { out.push(line); continue; }
      var marker = m[1].trim();
      var rest = m[2];
      if (marker && !/^[0-9©#*"'\u201C\u201D\u00AB\u00BB|+\-\u0621-\u064A]{1,2}$/.test(marker)) { out.push(line); continue; }
      if (!/[\u0621-\u064A]/.test(rest)) { out.push(line); continue; }
      if ((rest.match(/[\u0621-\u064A]{2,}/g) || []).length < 3) { out.push(line); continue; }
      out.push(next + '. ' + rest.replace(/^\s+/, ''));
      next++;
      hits++;
    }
    return { text: out.join('\n'), hits: hits };
  }

  function recognize(canvas, langs, map) {
    return getWorker(langs).then(function (w) {
      sink = function (e) { if (map) map(e.phase === 'loading' ? 0 : e.progress, e.phase); };
      return w.recognize(canvas);
    }).then(function (res) {
      var data = (res && res.data) || {};
      return { text: data.text || '', confidence: typeof data.confidence === 'number' ? data.confidence : 0 };
    }).then(function (r) {
      sink = null;
      return r;
    }, function (err) {
      sink = null;
      throw err;
    });
  }

  /* An English-only pass over an Arabic page comes back with low confidence.
     That is the signal to try Arabic on the same page and keep whichever pass
     read it better, so a teacher never has to pick a language up front. */
  function needsArabic(res) {
    var t = String(res.text || '');
    if (/[\u0600-\u06FF]/.test(t)) return false;
    if (letters(t) < 60) return true;
    return res.confidence < 72;
  }

  async function read(sources, opts) {
    opts = opts || {};
    var onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : function () {};
    var wanted = LANGS[opts.lang] ? opts.lang : 'auto';
    var list = Array.prototype.slice.call(sources || []).filter(Boolean);
    if (!list.length) throw new Error('there was nothing to read');
    var total = list.length;
    var langs = wanted === 'auto' ? null : LANGS[wanted];
    var pages = [];
    var confs = [];

    for (var p = 0; p < total; p++) {
      var canvas = clean(await toCanvas(list[p]));
      var base = p / total;
      var span = 1 / total;
      var res;

      if (!langs) {
        onProgress({ phase: 'probe', page: p + 1, pages: total, overall: base + span * 0.15 });
        var probe = await recognize(canvas, 'eng', function (frac, phase) {
          onProgress({ phase: phase, page: p + 1, pages: total, overall: base + span * 0.7 * frac });
        });
        if (needsArabic(probe)) {
          var second = await recognize(canvas, LANGS.ar, function (frac, phase) {
            onProgress({ phase: phase, page: p + 1, pages: total, overall: base + span * (0.3 + 0.7 * frac) });
          });
          if (second.confidence > probe.confidence + 3) {
            langs = LANGS.ar;
            res = second;
          } else {
            langs = LANGS.en;
            res = probe;
          }
        } else {
          langs = LANGS.en;
          res = probe;
        }
      } else {
        res = await recognize(canvas, langs, function (frac, phase) {
          onProgress({ phase: phase, page: p + 1, pages: total, overall: base + span * frac });
        });
      }

      pages.push({ text: tidy(res.text), confidence: res.confidence });
      confs.push(res.confidence);
      onProgress({ phase: 'page-done', page: p + 1, pages: total, overall: (p + 1) / total });
    }

    var text = pages.map(function (pg) { return pg.text; }).filter(function (t) { return t.trim(); }).join('\n\n');
    var repaired = 0;
    if (/[\u0621-\u064A]/.test(text)) {
      var fixed = repairArabicNumbering(text);
      if (fixed.hits >= 2) { text = fixed.text; repaired = fixed.hits; }
    }
    var mean = confs.length ? confs.reduce(function (a, b) { return a + b; }, 0) / confs.length : 0;
    return { text: text, pages: pages, confidence: Math.round(mean), repaired: repaired, langs: workerLangs || langs || 'eng' };
  }

  root.ExamOcr = {
    LANGS: LANGS,
    read: read,
    release: release,
    isReady: function () { return !!worker; }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
