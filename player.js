/* ExamMaker — the exam player. Used by the editor preview, share links and
   the offline HTML export. Exposes window.ExamPlayer.mount(root, exam, opts). */
(function (global) {
  'use strict';

  var LETTERS = 'ABCDEF';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function nl2br(s) {
    return esc(s).replace(/\n/g, '<br>');
  }

  function norm(s) {
    return String(s == null ? '' : s)
      .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
      .replace(/[\u0623\u0625\u0622]/g, '\u0627')
      .replace(/\u0649/g, '\u064A')
      .replace(/\u0629/g, '\u0647')
      .replace(/[\u2018\u2019\u201B\u00B4\u0060]/g, "'")
      .replace(/[\s\u00A0]+/g, ' ')
      .trim()
      .toLowerCase()
      .replace(/^[.,;:!?\-\u061F]+|[.,;:!?\-\u061F]+$/g, '')
      .trim();
  }

  function detectDir(exam) {
    var parts = [exam.title, exam.subject, exam.grade];
    (exam.questions || []).forEach(function (q) {
      parts.push(q.prompt, (q.choices || []).join(' '), q.model, q.explain);
    });
    var text = parts.join(' ');
    var ar = (text.match(/[\u0600-\u06FF\u0750-\u077F]/g) || []).length;
    var la = (text.match(/[A-Za-z]/g) || []).length;
    return ar > la ? 'rtl' : 'ltr';
  }

  function dirOf(text) {
    var t = String(text || '');
    var ar = (t.match(/[\u0600-\u06FF\u0750-\u077F]/g) || []).length;
    var la = (t.match(/[A-Za-z]/g) || []).length;
    return ar > la ? 'rtl' : 'ltr';
  }

  function fmtTime(sec) {
    sec = Math.max(0, sec);
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function typeLabel(q) {
    if (q.type === 'tf') return 'True or false';
    if (q.type === 'fill') return 'Short answer';
    if (q.type === 'essay') return 'Written answer';
    return 'Multiple choice';
  }

  function totalPoints(exam) {
    return (exam.questions || []).reduce(function (sum, q) { return sum + (q.points || 1); }, 0);
  }

  function answeredCount(st) {
    return st.answers.filter(function (a, i) {
      return a !== null && String(a).trim() !== '';
    }).length;
  }

  function icon(name) {
    if (name === 'check') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 6.5L9.2 17.3 4 12.1" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    }
    if (name === 'cross') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M17.5 6.5l-11 11M6.5 6.5l11 11" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';
    }
    if (name === 'clock') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.4" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M12 7.6V12l3 1.9" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>';
    }
    if (name === 'arrow') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12h13M12.5 5.5L19 12l-6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    }
    if (name === 'restart') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4.5 12a7.5 7.5 0 1 0 2.6-5.7M4.5 4.6v4.2h4.2" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    }
    return '';
  }

  function mount(root, exam, options) {
    options = options || {};
    exam = global.ExamParser ? global.ExamParser.normalizeExam(exam) : exam;
    var qs = exam.questions || [];
    var app = document.createElement('div');
    app.className = 'exam-app';
    app.setAttribute('dir', 'ltr');
    root.innerHTML = '';
    root.appendChild(app);

    var st = {
      phase: qs.length ? 'intro' : 'empty',
      i: 0,
      answers: qs.map(function () { return null; }),
      self: qs.map(function () { return null; }),
      remaining: (exam.timerMinutes || 0) * 60,
      timer: null,
      timeUp: false
    };

    function clearTimer() {
      if (st.timer) { clearInterval(st.timer); st.timer = null; }
    }

    function startTimer() {
      if (!exam.timerMinutes) return;
      clearTimer();
      st.timer = setInterval(function () {
        st.remaining -= 1;
        var el = app.querySelector('[data-timer]');
        if (st.remaining <= 0) {
          st.remaining = 0;
          st.timeUp = true;
          clearTimer();
          finish(true);
          return;
        }
        if (el) {
          el.textContent = fmtTime(st.remaining);
          if (st.remaining <= 60) el.classList.add('is-low');
        }
      }, 1000);
    }

    /* ---------- views ---------- */

    function introView() {
      var count = qs.length;
      var pts = totalPoints(exam);
      var meta = [];
      if (exam.subject) meta.push(exam.subject);
      if (exam.grade) meta.push(exam.grade);
      var facts = [];
      facts.push(count + (count === 1 ? ' question' : ' questions'));
      facts.push(pts + (pts === 1 ? ' point' : ' points'));
      if (exam.timerMinutes) facts.push(exam.timerMinutes + ' minute timer');
      return '' +
        '<div class="exam-shell">' +
          '<section class="exam-intro">' +
            (meta.length ? '<p class="exam-kicker" dir="' + dirOf(meta.join(' ')) + '">' + esc(meta.join(' \u00B7 ')) + '</p>' : '<p class="exam-kicker">Interactive exam</p>') +
            '<h1 class="exam-title" dir="' + dirOf(exam.title) + '">' + esc(exam.title || 'Untitled exam') + '</h1>' +
            '<p class="exam-sub">' + esc(facts.join(' \u00B7 ')) + '</p>' +
            '<ul class="exam-points">' +
              '<li>' + icon('check') + '<span>Answer at your own pace and go back any time.</span></li>' +
              '<li>' + icon('check') + '<span>See your score and the right answer for every question.</span></li>' +
              (exam.timerMinutes ? '<li>' + icon('clock') + '<span>The exam finishes on its own when the time is up.</span></li>' : '') +
            '</ul>' +
            '<button class="btn btn-primary btn-lg" data-act="start" type="button">Start exam</button>' +
            '<p class="exam-fine">No sign-up. Nothing is saved or sent anywhere.</p>' +
          '</section>' +
        '</div>';
    }

    function emptyView() {
      return '<div class="exam-shell"><section class="exam-intro">' +
        '<h1 class="exam-title">This exam is empty</h1>' +
        '<p class="exam-sub">No questions were found in this link.</p>' +
        '</section></div>';
    }

    function quizView() {
      var q = qs[st.i];
      var total = qs.length;
      var pct = Math.round(((st.i) / total) * 100);
      var body = '';
      var promptDir = ' dir="' + dirOf(q.prompt) + '"';

      if (q.type === 'mcq' || q.type === 'tf') {
        body = '<div class="choices" role="radiogroup" aria-label="Answer choices">' +
          q.choices.map(function (c, ci) {
            var checked = st.answers[st.i] === ci;
            return '<label class="choice' + (checked ? ' is-selected' : '') + '" dir="' + dirOf(c) + '" data-choice="' + ci + '">' +
              '<input type="radio" name="answer" value="' + ci + '"' + (checked ? ' checked' : '') + '>' +
              '<span class="choice-mark" aria-hidden="true">' + LETTERS[ci] + '</span>' +
              '<span class="choice-text">' + nl2br(c) + '</span>' +
            '</label>';
          }).join('') + '</div>';
      } else if (q.type === 'fill') {
        body = '<div class="field">' +
          '<label class="field-label" for="answer-input">Your answer</label>' +
          '<input class="input input-lg" id="answer-input" type="text" dir="auto" autocomplete="off" ' +
            'placeholder="Type your answer" value="' + esc(st.answers[st.i] || '') + '">' +
        '</div>';
      } else {
        body = '<div class="field">' +
          '<label class="field-label" for="answer-input">Your answer</label>' +
          '<textarea class="textarea" id="answer-input" rows="6" dir="auto" placeholder="Write your answer here">' + esc(st.answers[st.i] || '') + '</textarea>' +
          '<p class="field-hint">You will check this answer yourself against the model answer at the end.</p>' +
        '</div>';
      }

      var isLast = st.i === total - 1;
      return '' +
        '<div class="exam-topbar">' +
          '<div class="exam-topbar-row">' +
            '<span class="exam-topbar-title" dir="auto">' + esc(exam.title || 'Exam') + '</span>' +
            (exam.timerMinutes ? '<span class="exam-timer' + (st.remaining <= 60 ? ' is-low' : '') + '" data-timer>' + fmtTime(st.remaining) + '</span>' : '') +
          '</div>' +
          '<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><span class="progress-fill" style="width:' + Math.max(pct, 2) + '%"></span></div>' +
          '<div class="exam-progress-text" dir="ltr">Question ' + (st.i + 1) + ' of ' + total + '</div>' +
        '</div>' +
        '<div class="exam-main">' +
          '<article class="qcard">' +
            '<div class="qmeta"><span class="badge">' + typeLabel(q) + '</span>' +
              '<span class="qpoints" dir="ltr">' + (q.points || 1) + ' ' + ((q.points || 1) === 1 ? 'point' : 'points') + '</span></div>' +
            '<h2 class="qprompt"' + promptDir + '>' + nl2br(q.prompt) + '</h2>' +
            body +
          '</article>' +
          '<div class="exam-actions">' +
            '<button class="btn btn-quiet" data-act="prev" type="button"' + (st.i === 0 ? ' disabled' : '') + '>Back</button>' +
            (isLast
              ? '<button class="btn btn-primary" data-act="finish" type="button">Finish and see my score</button>'
              : '<button class="btn btn-primary" data-act="next" type="button">Next ' + icon('arrow') + '</button>') +
          '</div>' +
        '</div>';
    }

    function isCorrect(i) {
      var q = qs[i];
      var a = st.answers[i];
      if (q.type === 'essay') return st.self[i] === true;
      if (q.type === 'fill') {
        var v = norm(a);
        if (!v) return false;
        return (q.accepted || []).some(function (acc) { return norm(acc) === v; });
      }
      return a === q.answer;
    }

    function scoreNow() {
      var earned = 0;
      var pending = 0;
      qs.forEach(function (q, i) {
        if (q.type === 'essay' && st.self[i] === null) { pending += 1; return; }
        if (isCorrect(i)) earned += q.points || 1;
      });
      var total = totalPoints(exam);
      return { earned: earned, total: total, pending: pending, percent: total ? Math.round((earned / total) * 100) : 0 };
    }

    function scoreLine(s) {
      var allOne = qs.every(function (q) { return (q.points || 1) === 1; });
      if (allOne) return 'You scored ' + s.earned + ' out of ' + s.total;
      return 'You scored ' + s.earned + ' out of ' + s.total + ' points';
    }

    function reviewItem(q, i) {
      var ok = isCorrect(i);
      var a = st.answers[i];
      var rows = '';
      var essayBlock = '';

      if (q.type === 'mcq' || q.type === 'tf') {
        var yours = (a === null || a === undefined) ? '<em class="muted">Not answered</em>' : '<span dir="' + dirOf(q.choices[a]) + '">' + nl2br(q.choices[a]) + '</span>';
        rows = '<div class="review-row"><span class="review-label">Your answer</span><span class="review-value">' + yours + '</span></div>' +
          '<div class="review-row"><span class="review-label">Correct answer</span><span class="review-value is-correct-answer" dir="auto">' + nl2br(q.choices[q.answer]) + '</span></div>';
      } else if (q.type === 'fill') {
        var yf = (a === null || String(a).trim() === '') ? '<em class="muted">Not answered</em>' : '<span dir="' + dirOf(a) + '">' + esc(a) + '</span>';
        rows = '<div class="review-row"><span class="review-label">Your answer</span><span class="review-value">' + yf + '</span></div>' +
          '<div class="review-row"><span class="review-label">Accepted answer</span><span class="review-value is-correct-answer" dir="auto">' + esc((q.accepted || []).join(' / ')) + '</span></div>';
      } else {
        var ye = (a === null || String(a).trim() === '') ? '<em class="muted">Not answered</em>' : '<span dir="' + dirOf(a) + '">' + nl2br(a) + '</span>';
        rows = '<div class="review-row"><span class="review-label">Your answer</span><span class="review-value">' + ye + '</span></div>' +
          (q.model ? '<div class="review-row"><span class="review-label">Model answer</span><span class="review-value is-correct-answer" dir="auto">' + nl2br(q.model) + '</span></div>' : '');
        var mark = st.self[i];
        essayBlock = '<div class="selfmark" data-selfmark="' + i + '">' +
          '<span class="selfmark-q">Did you get it right?</span>' +
          '<button class="btn btn-sm' + (mark === true ? ' btn-primary' : ' btn-quiet') + '" data-act="self-yes" data-i="' + i + '" type="button">Yes, I did</button>' +
          '<button class="btn btn-sm' + (mark === false ? ' btn-primary' : ' btn-quiet') + '" data-act="self-no" data-i="' + i + '" type="button">No, I missed it</button>' +
          (mark === null ? '<span class="selfmark-note">Not counted yet</span>' : '') +
        '</div>';
      }

      var explain = q.explain ? '<p class="review-explain" dir="' + dirOf(q.explain) + '"><strong>Why:</strong> ' + nl2br(q.explain) + '</p>' : '';

      return '<li class="review-item ' + (ok ? 'is-correct' : 'is-wrong') + '" data-item="' + i + '">' +
        '<div class="review-head">' +
          '<span class="review-tick" data-tick="' + i + '">' + (ok ? icon('check') : icon('cross')) + '</span>' +
          '<span class="review-num">Question ' + (i + 1) + '</span>' +
          '<span class="badge badge-quiet">' + typeLabel(q) + '</span>' +
        '</div>' +
        '<p class="review-prompt" dir="' + dirOf(q.prompt) + '">' + nl2br(q.prompt) + '</p>' +
        rows + explain + essayBlock +
      '</li>';
    }

    function resultView() {
      var s = scoreNow();
      var pendingNote = s.pending ? '<p class="result-pending" dir="ltr" data-pending>' + s.pending + (s.pending === 1 ? ' written answer is' : ' written answers are') + ' not counted yet. Check ' + (s.pending === 1 ? 'it' : 'them') + ' below and mark yourself.</p>' : '<p class="result-pending" dir="ltr" data-pending hidden></p>';
      return '' +
        '<div class="exam-shell">' +
          '<section class="result-card">' +
            '<div class="score-ring" data-ring style="--pct:' + s.percent + '">' +
              '<span class="score-ring-num" data-score-percent>' + s.percent + '%</span>' +
            '</div>' +
            '<h1 class="result-title" data-score-text>' + scoreLine(s) + '</h1>' +
            (st.timeUp ? '<p class="result-timeup">' + icon('clock') + ' Time is up, so the exam finished on its own.</p>' : '') +
            pendingNote +
            '<div class="result-actions">' +
              '<button class="btn btn-primary" data-act="retry" type="button">' + icon('restart') + ' Try again</button>' +
              '<button class="btn btn-quiet" data-act="top" type="button">Back to top</button>' +
            '</div>' +
          '</section>' +
          '<h2 class="review-title">Review</h2>' +
          '<ol class="review">' + qs.map(reviewItem).join('') + '</ol>' +
        '</div>';
    }

    /* ---------- render ---------- */

    function render() {
      if (st.phase === 'intro') app.innerHTML = introView();
      else if (st.phase === 'empty') app.innerHTML = emptyView();
      else if (st.phase === 'quiz') app.innerHTML = quizView();
      else app.innerHTML = resultView();
    }

    function refreshScore() {
      var s = scoreNow();
      var pctEl = app.querySelector('[data-score-percent]');
      var txtEl = app.querySelector('[data-score-text]');
      var ring = app.querySelector('[data-ring]');
      var pending = app.querySelector('[data-pending]');
      if (pctEl) pctEl.textContent = s.percent + '%';
      if (ring) ring.style.setProperty('--pct', String(s.percent));
      if (txtEl) txtEl.textContent = scoreLine(s);
      if (pending) {
        if (s.pending) {
          pending.hidden = false;
          pending.textContent = s.pending + (s.pending === 1 ? ' written answer is' : ' written answers are') + ' not counted yet. Check ' + (s.pending === 1 ? 'it' : 'them') + ' below and mark yourself.';
        } else {
          pending.hidden = true;
        }
      }
      qs.forEach(function (q, i) {
        var item = app.querySelector('[data-item="' + i + '"]');
        var tick = app.querySelector('[data-tick="' + i + '"]');
        if (item) {
          item.classList.toggle('is-correct', isCorrect(i));
          item.classList.toggle('is-wrong', !isCorrect(i));
        }
        if (tick) tick.innerHTML = isCorrect(i) ? icon('check') : icon('cross');
      });
    }

    function goTo(i) {
      st.i = Math.max(0, Math.min(qs.length - 1, i));
      render();
      var top = app.getBoundingClientRect().top + global.pageYOffset;
      if (optsScroll()) global.scrollTo({ top: top - 8, behavior: 'smooth' });
      var card = app.querySelector('.qcard');
      if (card) card.focus({ preventScroll: true });
    }

    function optsScroll() {
      return options.scroll !== false && st.phase === 'quiz';
    }

    function finish(byTimer) {
      clearTimer();
      st.phase = 'result';
      render();
      var top = app.getBoundingClientRect().top + global.pageYOffset;
      global.scrollTo({ top: Math.max(0, top - 8), behavior: 'smooth' });
      var card = app.querySelector('.result-card');
      if (card) {
        card.setAttribute('tabindex', '-1');
        card.focus({ preventScroll: true });
      }
    }

    function start() {
      st.phase = 'quiz';
      st.i = 0;
      render();
      startTimer();
    }

    function retry() {
      clearTimer();
      st.phase = 'quiz';
      st.i = 0;
      st.answers = qs.map(function () { return null; });
      st.self = qs.map(function () { return null; });
      st.remaining = (exam.timerMinutes || 0) * 60;
      st.timeUp = false;
      render();
      startTimer();
    }

    /* ---------- events ---------- */

    app.addEventListener('click', function (e) {
      var target = e.target.closest('[data-act]');
      var choice = e.target.closest('.choice');
      if (choice) {
        var idx = parseInt(choice.getAttribute('data-choice'), 10);
        st.answers[st.i] = idx;
        Array.prototype.forEach.call(app.querySelectorAll('.choice'), function (el) {
          el.classList.toggle('is-selected', el === choice);
        });
        return;
      }
      if (!target) return;
      var act = target.getAttribute('data-act');
      if (act === 'start') { start(); return; }
      if (act === 'next') {
        if (st.i < qs.length - 1) goTo(st.i + 1);
        return;
      }
      if (act === 'prev') { goTo(st.i - 1); return; }
      if (act === 'finish') { finish(false); return; }
      if (act === 'retry') { retry(); return; }
      if (act === 'top') { global.scrollTo({ top: app.getBoundingClientRect().top + global.pageYOffset - 8, behavior: 'smooth' }); return; }
      if (act === 'self-yes' || act === 'self-no') {
        var i = parseInt(target.getAttribute('data-i'), 10);
        st.self[i] = act === 'self-yes';
        var block = app.querySelector('[data-selfmark="' + i + '"]');
        if (block) {
          var yes = block.querySelector('[data-act="self-yes"]');
          var no = block.querySelector('[data-act="self-no"]');
          var note = block.querySelector('.selfmark-note');
          if (yes) yes.className = 'btn btn-sm ' + (st.self[i] === true ? 'btn-primary' : 'btn-quiet');
          if (no) no.className = 'btn btn-sm ' + (st.self[i] === false ? 'btn-primary' : 'btn-quiet');
          if (note) note.remove();
        }
        refreshScore();
      }
    });

    app.addEventListener('input', function (e) {
      var el = e.target;
      if (el && el.id === 'answer-input') {
        st.answers[st.i] = el.value;
      }
    });

    app.addEventListener('change', function (e) {
      var el = e.target;
      if (el && el.type === 'radio') {
        st.answers[st.i] = parseInt(el.value, 10);
      }
    });

    render();
    return {
      destroy: function () { clearTimer(); },
      exam: exam
    };
  }

  var AR_RE_TEST = function (s) { return /[\u0600-\u06FF]/.test(String(s || '')); };

  global.ExamPlayer = { mount: mount, detectDir: detectDir, fmtTime: fmtTime };
})(typeof window !== 'undefined' ? window : globalThis);
