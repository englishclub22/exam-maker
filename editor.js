/* PaperQuiz — the editor page. */
(function () {
  'use strict';

  var DRAFT_KEY = 'paperquiz.draft.v1';
  var MAX_LINK = 7000;
  var PDFJS_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js';
  var PDFJS_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';

  var SAMPLE_PAPER = [
    'Green Valley School                 English Quiz - Unit 3',
    '',
    'Name: ______________     Class: ________     Date: __________',
    '',
    '1. Choose the correct word: She ______ to school every day.',
    '   A) go      B) goes      C) going      D) gone',
    '',
    '2. The opposite of "expensive" is cheap.   ( True / False )',
    '',
    '3. Complete the sentence: They ______ (be) at home yesterday.',
    '',
    '4. Which sentence is correct?',
    "   a) He don't like coffee.",
    "   b) He doesn't like coffee.",
    '   c) He not like coffee.',
    '',
    '5. Write two sentences about your family. Use the present simple.',
    '',
    'ANSWER KEY',
    '1. B',
    '2. True',
    '3. were',
    '4. b',
    '5. Model: My family lives in Cairo. We eat dinner together every day.'
  ].join('\n');

  var els = {};
  var player = null;
  var debounceTimer = null;

  function $(id) { return document.getElementById(id); }

  var IDS = ['paste-area', 'convert-status', 'btn-convert', 'file-input', 'ocr-lang', 'ocr-progress', 'ocr-bar', 'ocr-status', 'exam-title', 'exam-subject', 'exam-grade',
    'exam-timer', 'questions-text', 'btn-format', 'format-help', 'issues', 'preview-list', 'status-pill', 'btn-share',
    'share-result', 'share-url', 'share-hint', 'btn-download', 'download-hint', 'btn-preview', 'player-modal',
    'player-root', 'player-name', 'btn-close-player', 'student-root', 'toast', 'btn-clear', 'btn-json-open',
    'json-box', 'json-area', 'btn-json-import', 'btn-json-export'];

  /* ---------- small helpers ---------- */

  var toastTimer = null;
  function toast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove('is-on'); }, 3400);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function typeLabel(q) {
    if (q.type === 'tf') return 'True or false';
    if (q.type === 'fill') return 'Short answer';
    if (q.type === 'essay') return 'Written answer';
    return 'Multiple choice';
  }

  function setConvertStatus(text, kind) {
    els['convert-status'].textContent = text;
    els['convert-status'].className = 'hint' + (kind ? ' is-' + kind : '');
  }

  /* ---------- reading the editor ---------- */

  function readExam() {
    var parsed = ExamParser.parse(els['questions-text'].value);
    var exam = parsed.exam;
    exam.title = els['exam-title'].value.trim() || 'Untitled quiz';
    exam.subject = els['exam-subject'].value.trim();
    exam.grade = els['exam-grade'].value.trim();
    var mins = parseInt(els['exam-timer'].value, 10);
    exam.timerMinutes = isFinite(mins) && mins > 0 ? Math.min(mins, 240) : 0;
    return { exam: exam, issues: parsed.issues };
  }

  function counts(issues) {
    var e = 0, w = 0;
    issues.forEach(function (i) { if (i.level === 'error') e++; else w++; });
    return { errors: e, warnings: w };
  }

  /* ---------- rendering ---------- */

  var ICON_ALERT = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.6v5.2M12 16.3v.2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  var ICON_OK = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 12.4l2.6 2.6L16 9.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function renderIssues(issues, questionCount) {
    var html = '';
    var errors = issues.filter(function (i) { return i.level === 'error'; });
    var warns = issues.filter(function (i) { return i.level !== 'error'; });
    errors.concat(warns).slice(0, 8).forEach(function (i) {
      html += '<div class="issue ' + (i.level === 'error' ? 'is-error' : 'is-warn') + '">' +
        (i.level === 'error' ? ICON_ALERT : ICON_ALERT) +
        '<span>' + esc(i.message) + '</span></div>';
    });
    if (errors.length) {
      html += '<div class="issue is-note"><span>Questions with a problem stay out of the preview until you fix them in the editor.</span></div>';
    }
    if (!html && questionCount) {
      html = '<div class="issue is-ok">' + ICON_OK + '<span>Everything reads cleanly. Preview it, then share.</span></div>';
    }
    els.issues.innerHTML = html;
  }

  function renderPreview(exam, issues) {
    var html = '';
    (exam.questions || []).forEach(function (q, i) {
      var answerLine = '';
      if (q.type === 'mcq' || q.type === 'tf') {
        answerLine = q.answer == null
          ? '<span class="pv-key is-missing">No answer yet</span>'
          : '<span class="pv-key">Answer: ' + esc(q.choices[q.answer]) + '</span>';
      } else if (q.type === 'fill') {
        answerLine = q.accepted.length
          ? '<span class="pv-key">Answer: ' + esc(q.accepted.join(' / ')) + '</span>'
          : '<span class="pv-key is-missing">No answer yet</span>';
      } else {
        answerLine = q.model
          ? '<span class="pv-key">Model answer set</span>'
          : '<span class="pv-key is-missing">No model answer</span>';
      }

      var choices = '';
      if (q.choices && q.choices.length) {
        choices = '<ul class="pv-choices">' + q.choices.map(function (c, ci) {
          var isAns = (q.type === 'mcq' || q.type === 'tf') && q.answer === ci;
          return '<li class="' + (isAns ? 'is-answer' : '') + '">' + (isAns ? '\u2713' : '\u00B7') + ' <span>' + esc(c) + '</span></li>';
        }).join('') + '</ul>';
      }
      var model = (q.type === 'essay' && q.model) ? '<p class="pv-model">Model: ' + esc(q.model) + '</p>' : '';

      html += '<li class="pv-item">' +
        '<div class="pv-head"><span class="pv-num">' + (i + 1) + '</span>' +
        '<span class="badge badge-quiet">' + typeLabel(q) + '</span>' +
        (q.points !== 1 ? '<span class="qpoints">' + q.points + ' pts</span>' : '') +
        answerLine + '</div>' +
        '<p class="pv-prompt" dir="auto">' + esc(q.prompt) + '</p>' +
        choices + model +
        '</li>';
    });
    els['preview-list'].innerHTML = html || '<li class="pv-item"><p class="pv-prompt">No questions yet. Paste a paper above, or press "Use the sample paper".</p></li>';
  }

  function updateStatus(exam, issues) {
    var c = counts(issues);
    var n = (exam.questions || []).length;
    var pill = els['status-pill'];
    if (!n) {
      pill.className = 'pill';
      pill.textContent = 'No questions yet';
    } else if (c.errors) {
      pill.className = 'pill is-problem';
      pill.textContent = c.errors + (c.errors === 1 ? ' thing to fix' : ' things to fix');
    } else if (c.warnings) {
      pill.className = 'pill is-warn';
      pill.textContent = n + (n === 1 ? ' question \u00B7 ' : ' questions \u00B7 ') + c.warnings + ' to check';
    } else {
      pill.className = 'pill is-ready';
      pill.textContent = n + (n === 1 ? ' question \u00B7 ready' : ' questions \u00B7 ready');
    }
    var ok = n > 0 && !c.errors;
    els['btn-share'].disabled = !ok;
    els['btn-download'].disabled = !ok;
    els['btn-preview'].disabled = !ok;
    els['share-hint'].textContent = '';
    if (!ok && n) els['share-hint'].textContent = 'Fix the highlighted problems first.';
  }

  function refresh() {
    var res = readExam();
    renderIssues(res.issues, res.exam.questions.length);
    renderPreview(res.exam, res.issues);
    updateStatus(res.exam, res.issues);
    saveDraft();
    return res;
  }

  function scheduleRefresh() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(refresh, 180);
  }

  /* ---------- draft ---------- */

  function saveDraft() {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        t: els['exam-title'].value, s: els['exam-subject'].value, g: els['exam-grade'].value,
        m: els['exam-timer'].value, q: els['questions-text'].value
      }));
    } catch (e) { /* storage full or blocked: not important */ }
  }

  function loadDraft() {
    try {
      var raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return false;
      var d = JSON.parse(raw);
      els['exam-title'].value = d.t || '';
      els['exam-subject'].value = d.s || '';
      els['exam-grade'].value = d.g || '';
      els['exam-timer'].value = d.m || '0';
      els['questions-text'].value = d.q || '';
      return !!(d.q && String(d.q).trim());
    } catch (e) { return false; }
  }

  /* ---------- converting ---------- */

  function applyConverted(res, opts) {
    opts = opts || {};
    var note = opts.note ? String(opts.note).replace(/\s+$/, '') + ' ' : '';
    var exam = res.exam;
    els['questions-text'].value = ExamParser.toText(exam);
    if (opts.force || !els['exam-title'].value.trim()) els['exam-title'].value = exam.title || '';
    if (opts.force || !els['exam-subject'].value.trim()) els['exam-subject'].value = exam.subject || '';
    if (opts.force || !els['exam-grade'].value.trim()) els['exam-grade'].value = exam.grade || '';
    var fresh = refresh();
    var found = exam.questions.length;
    var ready = res.stats ? res.stats.withAnswer : 0;
    var errors = counts(fresh.issues).errors;
    setConvertStatus(
      note + 'Found ' + found + (found === 1 ? ' question' : ' questions') + '. ' +
      (ready ? ready + ' with an answer' : 'no answers yet') +
      (errors ? '. ' + errors + (errors === 1 ? ' needs' : ' need') + ' your check below.' : '. Nothing to fix.'),
      errors ? 'error' : 'ok'
    );
    return found;
  }

  function convertPaste(note) {
    var raw = els['paste-area'].value.trim();
    if (!raw) {
      setConvertStatus('Paste your worksheet first, or press "Use the sample paper".', 'error');
      return;
    }
    var res;
    try { res = ExamAuto.convert(raw); } catch (e) { setConvertStatus('Something went wrong while reading the text: ' + e.message, 'error'); return; }
    if (!res.exam) {
      setConvertStatus(res.issues.length ? res.issues[0].message : 'No questions were found in that text.', 'error');
      return;
    }
    applyConverted(res, { note: note });
    document.getElementById('edit').scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast('Converted. Check the questions below.');
  }

  function loadSample() {
    els['paste-area'].value = SAMPLE_PAPER;
    var res = ExamAuto.convert(SAMPLE_PAPER);
    applyConverted(res, { force: true });
    setConvertStatus('This is a real worksheet, converted in one step. Change anything you like.', 'ok');
    toast('Sample loaded and converted.');
  }

  /* ---------- files ---------- */

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = function () { reject(new Error('the PDF reader could not be loaded')); };
      document.head.appendChild(s);
    });
  }

  function itemsToLines(items) {
    var lines = [];
    var cur = null;
    items.forEach(function (it) {
      if (!it.str || !it.str.trim()) {
        if (cur) cur.parts.push({ x: it.transform[4], w: it.width || 0, str: ' ' });
        return;
      }
      var y = it.transform[5];
      if (!cur || Math.abs(cur.y - y) > 3.2) {
        cur = { y: y, parts: [] };
        lines.push(cur);
      }
      cur.parts.push({ x: it.transform[4], w: it.width || 0, str: it.str });
    });
    return lines.sort(function (a, b) { return b.y - a.y; }).map(function (l) {
      l.parts.sort(function (a, b) { return a.x - b.x; });
      var out = '';
      l.parts.forEach(function (p, i) {
        if (i > 0) {
          var prev = l.parts[i - 1];
          var gap = p.x - (prev.x + prev.w);
          out += gap > 14 ? '      ' : (gap > 1.2 ? ' ' : '');
        }
        out += p.str;
      });
      return out.replace(/\s+$/, '');
    }).filter(function (s) { return s.trim().length; }).join('\n');
  }

  async function openPdf(file) {
    if (!window.pdfjsLib) await loadScript(PDFJS_URL);
    var lib = window.pdfjsLib;
    if (!lib) throw new Error('the PDF reader could not be loaded');
    lib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    var buffer = await file.arrayBuffer();
    return lib.getDocument({ data: new Uint8Array(buffer) }).promise;
  }

  async function pageText(page) {
    var content = await page.getTextContent();
    return itemsToLines(content.items);
  }

  async function renderPage(page) {
    var base = page.getViewport({ scale: 1 });
    var width = base.width || 1000;
    var scale = Math.max(1.5, Math.min(2.4, 1700 / width));
    var viewport = page.getViewport({ scale: scale });
    var canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: viewport }).promise;
    return canvas;
  }

  function letterCount(s) {
    return (String(s || '').match(/[A-Za-z\u0600-\u06FF]/g) || []).length;
  }

  /* ---------- progress ---------- */

  function showProgress(overall, text) {
    if (!els['ocr-progress']) return;
    els['ocr-progress'].hidden = false;
    els['ocr-bar'].style.width = Math.round(Math.max(0.03, Math.min(1, overall || 0)) * 100) + '%';
    if (text) els['ocr-status'].textContent = text;
  }

  function hideProgress() {
    if (!els['ocr-progress']) return;
    els['ocr-progress'].hidden = true;
    els['ocr-bar'].style.width = '0%';
    els['ocr-status'].textContent = '';
  }

  function ocrLine(e, label) {
    if (e.phase === 'loading') return 'Loading the text reader (first time only)…';
    if (e.phase === 'probe') return 'Reading ' + label + ' to pick the language…';
    if (e.phase === 'page-done') return 'Read ' + label + '.';
    return 'Reading ' + label + '… ' + Math.round((e.progress || 0) * 100) + '%';
  }

  var jobLang = 'auto';

  async function ocrSources(sources, label) {
    var res = await ExamOcr.read(sources, {
      lang: jobLang,
      onProgress: function (e) { showProgress(e.overall, ocrLine(e, label)); }
    });
    if (jobLang === 'auto' && res.langs) {
      jobLang = String(res.langs).indexOf('ara') > -1 ? 'both' : 'en';
    }
    return res;
  }

  /* A PDF page with real text is read directly. A page that is only a picture
     (a scan or a photo saved as PDF) is rendered and read with OCR. */
  async function pdfPiece(file) {
    var doc = await openPdf(file);
    var pages = [];
    var confs = [];
    var usedOcr = false;
    var repaired = 0;
    for (var p = 1; p <= doc.numPages; p++) {
      var page = await doc.getPage(p);
      var text = await pageText(page);
      if (letterCount(text) >= 40) {
        pages.push(text);
        showProgress(p / doc.numPages, 'Page ' + p + ' of ' + doc.numPages + ' has text.');
        continue;
      }
      showProgress(p / doc.numPages, 'Page ' + p + ' of ' + doc.numPages + ' is a scan. Reading the picture…');
      var canvas = await renderPage(page);
      var res = await ocrSources([canvas], 'page ' + p + ' of ' + doc.numPages);
      usedOcr = true;
      confs.push(res.confidence);
      repaired += res.repaired || 0;
      pages.push(res.text);
    }
    return {
      text: pages.join('\n\n'),
      ocr: usedOcr,
      repaired: repaired,
      confidence: confs.length ? Math.round(confs.reduce(function (a, b) { return a + b; }, 0) / confs.length) : 0
    };
  }

  function ocrNote(pages, confidence, repaired) {
    var note = 'Read ' + (pages === 1 ? 'the picture' : pages + ' pictures') + ' with OCR' +
      (confidence ? ' (about ' + confidence + '% confident)' : '') + '.';
    if (repaired >= 2) {
      note += ' The question numbers were hard to read, so they were put back in order.';
    }
    if (confidence && confidence < 72) {
      note += ' The text came out rough, so read the questions over and fix the words in the editor before you share.';
    }
    return note;
  }

  async function handleFiles(files) {
    var list = Array.prototype.slice.call(files || []).filter(Boolean);
    if (!list.length) return;
    var totalBytes = list.reduce(function (n, f) { return n + (f.size || 0); }, 0);
    if (totalBytes > 60 * 1024 * 1024) {
      setConvertStatus('Those files add up to more than 60 MB. Try smaller ones, or paste the text.', 'error');
      els['file-input'].value = '';
      return;
    }

    jobLang = (els['ocr-lang'] && els['ocr-lang'].value) || 'auto';
    var pieces = [];
    var confs = [];
    var repaired = 0;
    var usedOcr = false;
    var pictureCount = 0;

    try {
      for (var i = 0; i < list.length; i++) {
        var file = list[i];
        var name = String(file.name || '').toLowerCase();
        var isPdf = file.type === 'application/pdf' || /\.pdf$/.test(name);
        var isImage = /^image\//.test(file.type || '') || /\.(jpe?g|jfif|png|webp|heic|heif|bmp|gif|tiff?)$/.test(name);
        var isText = !isPdf && !isImage && (/^text\//.test(file.type || '') || /\.(txt|text|csv|md|json)$/.test(name));

        if (isText) {
          setConvertStatus('Reading ' + (file.name || 'the file') + '…', '');
          pieces.push(await file.text());
          continue;
        }

        if (isPdf) {
          setConvertStatus('Opening the PDF in your browser…', '');
          showProgress(0.02, 'Opening ' + (file.name || 'the PDF') + '…');
          var pdf = await pdfPiece(file);
          if (pdf.ocr) { usedOcr = true; repaired += pdf.repaired || 0; if (pdf.confidence) confs.push(pdf.confidence); }
          pieces.push(pdf.text);
          continue;
        }

        pictureCount++;
        var label = list.length > 1 ? 'picture ' + (i + 1) + ' of ' + list.length : 'the picture';
        showProgress(0.02, 'Opening ' + (file.name || label) + '…');
        var res = await ocrSources([file], label);
        usedOcr = true;
        confs.push(res.confidence);
        repaired += res.repaired || 0;
        pieces.push(res.text);
      }
    } catch (e) {
      hideProgress();
      els['file-input'].value = '';
      var msg = String(e && e.message || e);
      if (/could not be downloaded|could not be loaded|did not start/i.test(msg)) {
        setConvertStatus('The text reader could not be downloaded (' + msg + '). Check your connection and try again, or paste the text.', 'error');
      } else if (/picture could not be opened/i.test(msg)) {
        setConvertStatus('That picture could not be opened. Try a JPG or PNG, or paste the text.', 'error');
      } else {
        setConvertStatus('That file could not be read: ' + msg, 'error');
      }
      return;
    }

    hideProgress();
    els['file-input'].value = '';

    var text = pieces.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!text) {
      setConvertStatus(usedOcr
        ? 'No words were found in that picture. Take the photo again in better light, straight above the page, or paste the text.'
        : 'No text was found in that file. If it is a scan or a photo, upload the picture itself instead.', 'error');
      return;
    }

    els['paste-area'].value = text;
    var confidence = confs.length ? Math.round(confs.reduce(function (a, b) { return a + b; }, 0) / confs.length) : 0;
    var note = usedOcr ? ocrNote(Math.max(1, pictureCount || confs.length), confidence, repaired) : '';
    setConvertStatus((note ? note + ' ' : '') + 'Converting…', 'ok');
    convertPaste(note);
  }

  /* ---------- link packing ---------- */

  function bytesToB64url(bytes) {
    var bin = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function b64urlToBytes(str) {
    var s = String(str).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function packExam(exam) {
    var bytes = new TextEncoder().encode(JSON.stringify(exam));
    if (typeof CompressionStream === 'function') {
      try {
        var stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
        var buf = await new Response(stream).arrayBuffer();
        return '1' + bytesToB64url(new Uint8Array(buf));
      } catch (e) { /* fall through to plain text */ }
    }
    return '0' + bytesToB64url(bytes);
  }

  async function unpackExam(payload) {
    payload = String(payload || '').split('&')[0];
    var kind = payload.charAt(0);
    var bytes = b64urlToBytes(payload.slice(1));
    if (kind === '1') {
      var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      var buf = await new Response(stream).arrayBuffer();
      return JSON.parse(new TextDecoder().decode(new Uint8Array(buf)));
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  function baseUrl() {
    return location.href.split('#')[0];
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* blocked: fall back to selecting the field */ }
    return false;
  }

  async function shareLink() {
    var res = readExam();
    var c = counts(res.issues);
    if (!res.exam.questions.length || c.errors) {
      toast('Fix the highlighted problems first.');
      return;
    }
    var payload;
    try { payload = await packExam(res.exam); } catch (e) { toast('The link could not be built in this browser.'); return; }
    var url = baseUrl() + '#q=' + payload;
    els['share-result'].hidden = false;
    els['share-url'].value = url;
    if (url.length > MAX_LINK) {
      els['share-hint'].textContent = 'This quiz is too long to fit in a link (' + url.length.toLocaleString() + ' characters). Use the offline file instead: it holds any length.';
      els['share-hint'].className = 'hint is-error';
      toast('Too long for a link. Use the offline file.');
      return;
    }
    els['share-hint'].textContent = 'Copied. Paste it in a post, a message, or a class group. ' + url.length.toLocaleString() + ' characters.';
    els['share-hint'].className = 'hint is-ok';
    var copied = await copyText(url);
    els['share-url'].focus();
    els['share-url'].select();
    toast(copied ? 'Link copied.' : 'Link ready. Copy it from the box.');
  }

  /* ---------- offline file ---------- */

  async function fetchText(url) {
    var res = await fetch(url, { cache: 'force-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.text();
  }

  function buildStandalone(exam, css, js) {
    var data = JSON.stringify(exam).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    var safeJs = String(js).replace(/<\/script/gi, '<\\/script');
    var dir = ExamPlayer.detectDir(exam);
    var title = String(exam.title || 'Quiz').replace(/[<>&]/g, '');
    return '<!doctype html>\n<html lang="' + (dir === 'rtl' ? 'ar' : 'en') + '" dir="' + dir + '">\n<head>\n' +
      '<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
      '<title>' + title + '</title>\n<style>\n' + css + '\n</style>\n</head>\n<body>\n' +
      '<div id="quiz-root"></div>\n' +
      '<script>\n' + safeJs + '\n</script>\n' +
      '<script>\n(function(){\n  var exam = ' + data + ';\n  ExamPlayer.mount(document.getElementById("quiz-root"), exam, {});\n})();\n</script>\n' +
      '</body>\n</html>\n';
  }

  function slug(s) {
    return String(s || 'quiz').toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'quiz';
  }

  async function downloadHtml() {
    var res = readExam();
    var c = counts(res.issues);
    if (!res.exam.questions.length || c.errors) { toast('Fix the highlighted problems first.'); return; }
    els['download-hint'].textContent = 'Building the file…';
    els['download-hint'].className = 'hint';
    try {
      var css = await fetchText('styles.css');
      var js = (await fetchText('parser.js')) + '\n' + (await fetchText('player.js'));
      var html = buildStandalone(res.exam, css, js);
      var blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = slug(res.exam.title) + '.html';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      var kb = Math.round(blob.size / 1024);
      els['download-hint'].textContent = 'Saved as ' + a.download + ' (' + kb + ' KB). It opens with no internet.';
      els['download-hint'].className = 'hint is-ok';
      toast('File downloaded.');
    } catch (e) {
      els['download-hint'].textContent = 'The file could not be built (' + (e.message || e) + '). Check your connection and try again.';
      els['download-hint'].className = 'hint is-error';
    }
  }

  /* ---------- preview ---------- */

  function openPreview() {
    var res = readExam();
    if (!res.exam.questions.length) { toast('Add at least one question first.'); return; }
    els['player-name'].textContent = res.exam.title;
    els['player-modal'].hidden = false;
    document.body.style.overflow = 'hidden';
    if (player) player.destroy();
    player = ExamPlayer.mount(els['player-root'], res.exam, {});
    els['player-root'].parentNode.scrollTop = 0;
    var close = els['btn-close-player'];
    if (close) close.focus();
  }

  function closePreview() {
    if (player) { player.destroy(); player = null; }
    els['player-modal'].hidden = true;
    document.body.style.overflow = '';
    els['btn-preview'].focus();
  }

  /* ---------- student mode ---------- */

  async function studentMode(payload) {
    document.body.classList.add('student-mode');
    els['student-root'].hidden = false;
    els['student-root'].innerHTML = '';
    if (els['player-modal'] && !els['player-modal'].hidden) closePreview();
    var bar = document.createElement('div');
    bar.className = 'student-bar';
    bar.innerHTML = '<span>Made with PaperQuiz</span><a href="' + baseUrl() + '">Make your own quiz</a>';
    var root = document.createElement('div');
    els['student-root'].appendChild(bar);
    els['student-root'].appendChild(root);
    try {
      var exam = await unpackExam(payload);
      document.title = (exam.title || 'Quiz') + ' \u2014 PaperQuiz';
      ExamPlayer.mount(root, exam, {});
    } catch (e) {
      root.innerHTML = '<div class="exam-app"><div class="exam-shell"><div class="exam-intro">' +
        '<h1 class="exam-title">This link is incomplete</h1>' +
        '<p class="exam-sub">Part of the quiz did not arrive. Ask your teacher to send the link again, or the quiz file.</p>' +
        '</div></div></div>';
    }
  }

  /* ---------- wiring ---------- */

  function wire() {
    els['btn-convert'].addEventListener('click', convertPaste);

    Array.prototype.forEach.call(document.querySelectorAll('[data-sample]'), function (btn) {
      btn.addEventListener('click', function () {
        loadSample();
        document.getElementById('edit').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    els['file-input'].addEventListener('change', function (e) {
      handleFiles(e.target.files);
    });

    els['questions-text'].addEventListener('input', scheduleRefresh);
    ['exam-title', 'exam-subject', 'exam-grade', 'exam-timer'].forEach(function (id) {
      els[id].addEventListener('input', scheduleRefresh);
    });

    els['btn-format'].addEventListener('click', function () {
      var open = els['format-help'].hidden;
      els['format-help'].hidden = !open;
      els['btn-format'].setAttribute('aria-expanded', String(open));
      els['btn-format'].textContent = open ? 'Hide the format' : 'Show the format';
    });

    els['btn-json-open'].addEventListener('click', function () {
      var open = els['json-box'].hidden;
      els['json-box'].hidden = !open;
      els['btn-json-open'].setAttribute('aria-expanded', String(open));
    });

    els['btn-json-import'].addEventListener('click', function () {
      try {
        var exam = ExamParser.fromJSON(els['json-area'].value);
        els['exam-title'].value = exam.title || els['exam-title'].value;
        els['exam-subject'].value = exam.subject || '';
        els['exam-grade'].value = exam.grade || '';
        els['questions-text'].value = ExamParser.toText(exam);
        refresh();
        setConvertStatus('Imported ' + exam.questions.length + ' questions from JSON.', 'ok');
        toast('JSON imported.');
      } catch (e) {
        toast(e.message || 'That JSON could not be read.');
      }
    });

    els['btn-json-export'].addEventListener('click', function () {
      var res = readExam();
      els['json-area'].value = JSON.stringify(res.exam, null, 2);
      els['json-area'].focus();
      els['json-area'].select();
    });

    els['btn-clear'].addEventListener('click', function () {
      if (!window.confirm('Clear this quiz and start again?')) return;
      els['exam-title'].value = '';
      els['exam-subject'].value = '';
      els['exam-grade'].value = '';
      els['exam-timer'].value = '0';
      els['questions-text'].value = '';
      els['paste-area'].value = '';
      els['share-result'].hidden = true;
      els['download-hint'].textContent = '';
      setConvertStatus('Cleared. Paste a paper to begin.', '');
      refresh();
      document.getElementById('convert').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    els['btn-share'].addEventListener('click', shareLink);
    els['btn-download'].addEventListener('click', downloadHtml);
    els['btn-preview'].addEventListener('click', openPreview);
    els['btn-close-player'].addEventListener('click', closePreview);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !els['player-modal'].hidden) closePreview();
    });
  }

  function start() {
    IDS.forEach(function (id) { els[id] = $(id); });
    if (!els['questions-text']) return;
    var hash = location.hash || '';
    if (hash.indexOf('#q=') === 0) {
      studentMode(hash.slice(3));
      return;
    }
    wire();
    if (!loadDraft()) {
      els['exam-timer'].value = '0';
    }
    refresh();

    window.addEventListener('hashchange', function () {
      var h = location.hash || '';
      if (h.indexOf('#q=') === 0) {
        studentMode(h.slice(3));
      } else if (document.body.classList.contains('student-mode')) {
        location.reload();
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
