/* PaperQuiz — turns pasted exam paper text (from Word or a PDF) into
   structured questions. Exposes window.ExamAuto.convert(text). */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ExamAuto = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var AR_DIGITS = { '\u0660': '0', '\u0661': '1', '\u0662': '2', '\u0663': '3', '\u0664': '4', '\u0665': '5', '\u0666': '6', '\u0667': '7', '\u0668': '8', '\u0669': '9', '\u06F0': '0', '\u06F1': '1', '\u06F2': '2', '\u06F3': '3', '\u06F4': '4', '\u06F5': '5', '\u06F6': '6', '\u06F7': '7', '\u06F8': '8', '\u06F9': '9' };

  function latin(s) {
    return String(s).replace(/[\u0660-\u0669\u06F0-\u06F9]/g, function (d) { return AR_DIGITS[d] || d; });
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

  var TF_TRUE = ['true', 't', 'yes', 'y', '1', 'correct', 'right', '\u0635\u062D', '\u0635\u062D\u064A\u062D', '\u0646\u0639\u0645'];
  var TF_FALSE = ['false', 'f', 'no', 'n', '0', 'incorrect', 'wrong', '\u062E\u0637\u0623', '\u062E\u0637\u0627', '\u0644\u0627'];

  function tfValue(text) {
    var v = norm(text);
    if (TF_TRUE.indexOf(v) > -1) return true;
    if (TF_FALSE.indexOf(v) > -1) return false;
    return null;
  }

  var ORDINALS = {
    '\u0627\u0644\u0623\u0648\u0644': 1, '\u0627\u0644\u0627\u0648\u0644': 1, '\u0627\u0644\u0623\u0648\u0644\u0649': 1,
    '\u0627\u0644\u062B\u0627\u0646\u064A': 2, '\u0627\u0644\u062B\u0627\u0646\u064A\u0629': 2,
    '\u0627\u0644\u062B\u0627\u0644\u062B': 3, '\u0627\u0644\u062B\u0627\u0644\u062B\u0629': 3,
    '\u0627\u0644\u0631\u0627\u0628\u0639': 4, '\u0627\u0644\u0631\u0627\u0628\u0639\u0629': 4,
    '\u0627\u0644\u062E\u0627\u0645\u0633': 5, '\u0627\u0644\u062E\u0627\u0645\u0633\u0629': 5,
    '\u0627\u0644\u0633\u0627\u062F\u0633': 6, '\u0627\u0644\u0633\u0627\u062F\u0633\u0629': 6,
    '\u0627\u0644\u0633\u0627\u0628\u0639': 7, '\u0627\u0644\u0633\u0627\u0628\u0639\u0629': 7,
    '\u0627\u0644\u062B\u0627\u0645\u0646': 8, '\u0627\u0644\u062B\u0627\u0645\u0646\u0629': 8,
    '\u0627\u0644\u062A\u0627\u0633\u0639': 9, '\u0627\u0644\u062A\u0627\u0633\u0639\u0629': 9,
    '\u0627\u0644\u0639\u0627\u0634\u0631': 10, '\u0627\u0644\u0639\u0627\u0634\u0631\u0629': 10
  };

  function prep(raw) {
    return String(raw == null ? '' : raw)
      .replace(/\r\n?/g, '\n')
      .replace(/\u00A0/g, ' ')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .split('\n')
      .map(function (l) { return latin(l).replace(/[ \t]+$/, ''); })
      .join('\n');
  }

  /* ---------- answer key ---------- */

  var KEY_HEAD = /^\s*[\(\[]?\s*(answer\s*key|answer\s*sheet|answers?|correct\s*answers?|marking\s*(scheme|guide)|key|solution\s*key|\u0646\u0645\u0648\u0630\u062C\s*\u0627\u0644\u0625\u062C\u0627\u0628\u0629|\u0646\u0645\u0648\u0630\u062C\s*\u0627\u0644\u0627\u062C\u0627\u0628\u0629|\u0627\u0644\u0625\u062C\u0627\u0628\u0627\u062A|\u0627\u0644\u0627\u062C\u0627\u0628\u0627\u062A|\u0645\u0641\u062A\u0627\u062D\s*\u0627\u0644\u0625\u062C\u0627\u0628\u0629|\u0627\u0644\u062D\u0644\s*\u0627\u0644\u0646\u0645\u0648\u0630\u062C\u064A|\u0627\u0644\u0625\u062C\u0627\u0628\u0629\s*\u0627\u0644\u0646\u0645\u0648\u0630\u062C\u064A\u0629)\s*[\)\]]?\s*[:.\-]?\s*(.*)$/i;

  var PAIR_SPACED = /(\d{1,3})\s*[.):\-\u2013=]\s*([\s\S]*?)(?=(?:\s+\d{1,3}\s*[.):\-\u2013=]\s)|$)/g;
  var PAIR_TIGHT = /(\d{1,3})\s*[.):\-\u2013=]\s*([^\d]{1,60})/g;

  function cleanValue(v) {
    return String(v || '')
      .replace(/^[\s\-\u2013:.)]+/, '')
      .replace(/[\s,;]+$/, '')
      .trim();
  }

  function parseKey(text) {
    var byNumber = {};
    var order = [];
    var sectioned = false;
    var lines = String(text || '').split('\n');
    lines.forEach(function (line) {
      if (!line.trim()) return;
      if (/^\s*(?:[A-Za-z\u0621-\u064A]\s*\d{1,3}|\d{1,3}\s*[.)\-]\s*[A-Za-z]\s*\d{1,3})\s*[.):\-\u2013=]/.test(line)) sectioned = true;
      var found = [];
      var m;
      PAIR_SPACED.lastIndex = 0;
      while ((m = PAIR_SPACED.exec(line))) {
        var v = cleanValue(m[2]);
        if (v) found.push([parseInt(m[1], 10), v]);
        if (m.index === PAIR_SPACED.lastIndex) PAIR_SPACED.lastIndex++;
      }
      if (found.length < 2) {
        var loose = [];
        PAIR_TIGHT.lastIndex = 0;
        while ((m = PAIR_TIGHT.exec(line))) {
          var lv = cleanValue(m[2]);
          if (lv) loose.push([parseInt(m[1], 10), lv]);
        }
        if (loose.length > found.length) found = loose;
      }
      found.forEach(function (pair) {
        if (byNumber[pair[0]] == null) byNumber[pair[0]] = pair[1];
        order.push(pair[1]);
      });
    });
    return { byNumber: byNumber, order: order, sectioned: sectioned };
  }

  var AR_LETTERS = ['\u0627', '\u0628', '\u062C', '\u062F', '\u0647', '\u0648', '\u0632', '\u062D', '\u0637', '\u064A', '\u0643', '\u0644'];

  function letterIndex(ch) {
    var c = String(ch || '');
    if (/^[A-Za-z]$/.test(c)) return c.toLowerCase().charCodeAt(0) - 97;
    var ar = norm(c).replace(/[\u0623\u0625\u0622]/g, '\u0627');
    var i = AR_LETTERS.indexOf(ar);
    return i;
  }

  var SECTION_RE = /^\s*(?:[A-Za-z\u0621-\u064A][).\-]|\d{1,2}[).])?\s*(choose|complete|write|answer|read|match|fill|correct|put|select|circle|underline|\u0627\u062E\u062A\u0631|\u0623\u0643\u0645\u0644|\u0627\u0643\u062A\u0628|\u0623\u0643\u062A\u0628|\u0635\u0644|\u0636\u0639|\u0627\u0642\u0631\u0623|\u0639\u0644\u0645)\b[^:]{0,80}:\s*$/i;

  function isSectionHeader(line) {
    return SECTION_RE.test(String(line || ''));
  }

  function stripModelPrefix(v) {
    return String(v || '').replace(/^(model\s*(answer)?|\u0627\u0644\u0646\u0645\u0648\u0630\u062C|\u0646\u0645\u0648\u0630\u062C\s*\u0627\u0644\u0625\u062C\u0627\u0628\u0629|\u0627\u0644\u0625\u062C\u0627\u0628\u0629\s*\u0627\u0644\u0646\u0645\u0648\u0630\u062C\u064A\u0629)\s*[:\-]\s*/i, '').trim();
  }

  function isKeyHeading(line) {
    var m = KEY_HEAD.exec(line || '');
    if (!m) return null;
    var rest = String(m[m.length - 1] || '').trim();
    var low = String(line).toLowerCase();
    var strong = /key|correct|scheme|guide|solution|\u0646\u0645\u0648\u0630\u062C|\u0645\u0641\u062A\u0627\u062D|\u0627\u0644\u062D\u0644/.test(low);
    if (!rest) return { rest: '' };
    if (strong) return { rest: rest };
    if (/\d\s*[.):\-]/.test(rest)) return { rest: rest };
    return null;
  }

  /* ---------- question splitting ---------- */

  var Q_PATTERNS = [
    /^\s*\((\d{1,3})\)\s*(.*)$/,
    /^\s*(?:\(?Q(?:uestion)?\.?\s*)(\d{1,3})\s*[.):\-\u2013]?\s*(.*)$/i,
    /^\s*(\d{1,3})\s*[.):\-\u2013\u2014]\s*(.*)$/
  ];

  function matchQuestionStart(line) {
    var ordinal = /^\s*\u0627\u0644\u0633\u0624\u0627\u0644\s+(\S+)\s*[:.\-\u2013]?\s*(.*)$/.exec(line);
    if (ordinal) {
      var n = ORDINALS[norm(ordinal[1])];
      if (n) return { num: n, rest: ordinal[2] || '' };
    }
    for (var i = 0; i < Q_PATTERNS.length; i++) {
      var m = Q_PATTERNS[i].exec(line);
      if (m) {
        var num = parseInt(m[1], 10);
        if (num >= 1 && num <= 200) return { num: num, rest: m[2] || '' };
      }
    }
    return null;
  }

  var MARK_RE = /(^|\s)(?:\(([A-Ha-h])\)|([A-Ha-h])[.)]|\(([\u0621-\u064A])\)|([\u0621-\u064A])[.)]|([\-\u2022*]))\s+/g;

  function findMarkers(line) {
    var marks = [];
    var m;
    MARK_RE.lastIndex = 0;
    while ((m = MARK_RE.exec(line))) {
      marks.push({
        index: m.index + (m[1] ? m[1].length : 0),
        bodyStart: MARK_RE.lastIndex,
        label: m[2] || m[3] || m[4] || m[5] || ''
      });
      if (MARK_RE.lastIndex === m.index) MARK_RE.lastIndex++;
    }
    return marks;
  }

  function splitChoiceLine(line) {
    var marks = findMarkers(line);
    if (!marks.length) return null;
    var segments = [];
    var lead = line.slice(0, marks[0].index).trim();
    marks.forEach(function (mk, i) {
      var end = i + 1 < marks.length ? marks[i + 1].index : line.length;
      var text = line.slice(mk.bodyStart, end).trim();
      segments.push({ label: mk.label, text: text });
    });
    if (segments.length === 1 && marks[0].index > 0 && lead) {
      // a single marker in the middle of prose is not a choice list
      return null;
    }
    return { lead: lead, segments: segments };
  }

  var TF_LINE = /(true\s*(\/|or|\u0623\u0648|\u0623\u0645)\s*false)|(\u0635\u062D\s*(\/|\u0623\u0648|\u0623\u0645)\s*\u062E\u0637\u0623)|\(\s*[\/\\]?\s*\)\s*$|\(\s*\)\s*$|\bT\s*\/\s*F\b/i;
  var ESSAY_WORDS = /(\bwrite\b|\bdescribe\b|\bexplain\b|\bdiscuss\b|\bmention\b|\bgive\s+(two|three|four)\b|\bin\s+your\s+own\s+words\b|\bparagraph\b|\bwhy\b|\bhow\s+do\b|\bwhat\s+do\s+you\s+think\b|\u0627\u0643\u062A\u0628|\u0623\u0643\u062A\u0628|\u0627\u0634\u0631\u062D|\u0639\u0644\u0644|\u0627\u0630\u0643\u0631|\u0648\u0636\u062D|\u0644\u0645\u0627\u0630\u0627|\u0641\u0633\u0631|\u062A\u062D\u062F\u062B|\u0639\u0628\u0631)/i;
  var BLANK = /_{2,}|\.{4,}|\u2026{2,}|\(\s*_{2,}\s*\)/;

  function isHeaderLine(line) {
    return /^\s*(name|class|date|grade|school|student|time|marks?|total)\s*[:.\-]/i.test(line) ||
      /^\s*(\u0627\u0644\u0627\u0633\u0645|\u0627\u0644\u0635\u0641|\u0627\u0644\u0645\u062F\u0631\u0633\u0629|\u0627\u0644\u062A\u0627\u0631\u064A\u062E|\u0627\u0644\u062F\u0631\u062C\u0629)\s*[:.\-]/.test(line);
  }

  function convert(raw) {
    var text = prep(raw);
    var lines = text.split('\n');
    var issues = [];
    var questions = [];
    var title = '';
    var grade = '';
    var subject = '';
    var keyData = { byNumber: {}, order: [] };
    var bodyLines = lines;
    var seenQuestion = false;

    for (var i = 0; i < lines.length; i++) {
      var before = false;
      for (var q = 0; q < i; q++) { if (matchQuestionStart(lines[q].trim())) { before = true; break; } }
      var head = isKeyHeading(lines[i]);
      if (head && before) {
        bodyLines = lines.slice(0, i);
        var keyText = (head.rest ? head.rest + '\n' : '') + lines.slice(i + 1).join('\n');
        keyData = parseKey(keyText);
        if (!Object.keys(keyData.byNumber).length) {
          issues.push({ level: 'warn', message: 'An answer key heading was found but no numbered answers were read from it.' });
        }
        break;
      }
    }
    if (!bodyLines.length) bodyLines = lines;

    /* header suggestions */
    var headerLines = [];
    for (var h = 0; h < bodyLines.length; h++) {
      var hl = bodyLines[h].trim();
      if (!hl) continue;
      if (matchQuestionStart(hl)) break;
      headerLines.push(hl);
      if (headerLines.length >= 6) break;
    }
    var titleCandidates = [];
    headerLines.forEach(function (l) {
      var g = /grade\s*(\d{1,2})/i.exec(l);
      if (g && !grade) grade = 'Grade ' + g[1];
      var ar = /\u0627\u0644\u0635\u0641\s+(\S+)/.exec(l);
      if (ar && !grade) grade = '\u0627\u0644\u0635\u0641 ' + ar[1];
      if (isHeaderLine(l)) return;
      l.split(/\s{3,}/).forEach(function (c) {
        c = c.trim();
        if (!c || c.length > 90 || /[.?!]\s*$/.test(c)) return;
        titleCandidates.push(c);
      });
    });
    var namedTitle = titleCandidates.filter(function (c) {
      return /(test|exam|quiz|worksheet|assessment|unit|revision|\u0627\u0645\u062A\u062D\u0627\u0646|\u0627\u062E\u062A\u0628\u0627\u0631|\u0648\u0631\u0642\u0629)/i.test(c);
    });
    title = (namedTitle[0] || titleCandidates[0] || '').replace(/\s{2,}/g, ' ').trim();
    var subj = /(english|maths?|mathematics|science|physics|chemistry|biology|history|geography|arabic|french|spanish|computer|ict|\u0639\u0631\u0628\u064A\u0629?|\u0631\u064A\u0627\u0636\u064A\u0627\u062A|\u0639\u0644\u0648\u0645|\u0625\u0646\u062C\u0644\u064A\u0632\u064A|\u062F\u0631\u0627\u0633\u0627\u062A)/i.exec(title);
    if (subj) {
      var s = subj[1].toLowerCase();
      var map = { '\u0639\u0631\u0628\u064A': 'Arabic', '\u0639\u0631\u0628\u064A\u0629': 'Arabic', english: 'English', math: 'Math', maths: 'Math', mathematics: 'Math', science: 'Science', physics: 'Physics', chemistry: 'Chemistry', biology: 'Biology', history: 'History', geography: 'Geography', arabic: 'Arabic', french: 'French', spanish: 'Spanish', computer: 'Computer', ict: 'ICT' };
      subject = map[s] || '';
    }

    /* questions */
    var cur = null;
    var lastNum = 0;

    function push() {
      if (cur) questions.push(cur);
      cur = null;
    }

    function startQuestion(num, rest) {
      push();
      cur = { num: num, prompt: rest.trim(), choices: [], inlineAnswer: '', lastKind: rest.trim() ? 'prompt' : '' };
      lastNum = num;
      seenQuestion = true;
    }

    for (var k = 0; k < bodyLines.length; k++) {
      var line = bodyLines[k];
      var t = line.trim();
      if (!t) continue;

      if (isSectionHeader(t)) {
        if (cur) { cur.lastKind = 'prompt'; }
        lastNum = 0;
        continue;
      }

      var start = matchQuestionStart(t);
      if (start) {
        var looksLikeChoice = /^\s*\d{1,3}\s*[.)]\s*\S{1,40}$/.test(t) && cur && cur.choices.length > 0;
        var sequential = start.num === lastNum + 1 || lastNum === 0;
        if (!looksLikeChoice && (sequential || start.num > lastNum)) {
          startQuestion(start.num, start.rest);
          continue;
        }
      }

      if (!cur) {
        if (t && !isHeaderLine(t) && !title) title = t;
        continue;
      }

      var inlineAnswer = /^\s*(?:answer|ans|correct\s*answer|\u0627\u0644\u0625\u062C\u0627\u0628\u0629|\u0627\u0644\u0627\u062C\u0627\u0628\u0629|\u0627\u0644\u062C\u0648\u0627\u0628)\s*[:\-.]\s*(.+)$/i.exec(t);
      if (inlineAnswer) {
        cur.inlineAnswer = inlineAnswer[1].trim();
        cur.lastKind = 'answer';
        continue;
      }

      var split = splitChoiceLine(t);
      if (split) {
        if (split.lead && !cur.choices.length && !cur.prompt) cur.prompt = split.lead;
        else if (split.lead && !cur.choices.length && cur.prompt && cur.lastKind === 'prompt') cur.prompt += ' ' + split.lead;
        split.segments.forEach(function (seg) {
          var txt = seg.text.trim();
          if (txt) cur.choices.push(txt);
        });
        cur.lastKind = 'choice';
        continue;
      }

      if (cur.choices.length) {
        cur.choices[cur.choices.length - 1] += ' ' + t;
        cur.lastKind = 'choice';
      } else if (cur.prompt) {
        cur.prompt += ' ' + t;
        cur.lastKind = 'prompt';
      } else {
        cur.prompt = t;
        cur.lastKind = 'prompt';
      }
    }
    push();

    if (!questions.length) {
      issues.push({ level: 'error', message: 'No numbered questions were found. Number your questions like "1." "2." or start them with "Q:".' });
      return { exam: null, issues: issues, stats: { found: 0, withAnswer: 0 } };
    }

    /* build exam questions */
    var out = [];
    var withAnswer = 0;

    questions.forEach(function (q, index) {
      var n = q.num || index + 1;
      var prompt = q.prompt.replace(/\s{2,}/g, ' ').trim();
      var choices = q.choices.map(function (c) { return c.replace(/\s{2,}/g, ' ').trim(); }).filter(Boolean);
      var keyValue = keyData.sectioned ? keyData.order[index] : keyData.byNumber[n];
      if (keyValue == null && keyData.order[index] != null) keyValue = keyData.order[index];
      var answerText = q.inlineAnswer || keyValue || '';
      var item = { id: 'q' + (index + 1), type: 'mcq', prompt: prompt, choices: [], answer: null, accepted: [], model: '', explain: '', points: 1, num: n };

      var tfPair = choices.length === 2 && tfValue(choices[0]) !== null && tfValue(choices[1]) !== null && tfValue(choices[0]) !== tfValue(choices[1]);

      if (choices.length >= 2) {
        if (tfPair) {
          item.type = 'tf';
          item.choices = choices;
          var tv = tfValue(answerText);
          if (tv !== null) {
            item.answer = tfValue(choices[0]) === tv ? 0 : 1;
          }
        } else {
          item.type = 'mcq';
          item.choices = choices;
          var idx = -1;
          if (answerText) {
            var na = norm(answerText);
            for (var c = 0; c < choices.length; c++) { if (norm(choices[c]) === na) { idx = c; break; } }
            if (idx < 0) {
              var letter = /^\(?([A-Za-z\u0621-\u064A])\)?[.):]?$/.exec(answerText.trim());
              if (letter) {
                var pos = letterIndex(letter[1]);
                if (pos >= 0 && pos < choices.length) idx = pos;
              }
            }
            if (idx < 0) {
              var num = /^\(?(\d{1,2})\)?[.):]?$/.exec(answerText.trim());
              if (num) {
                var nn = parseInt(num[1], 10) - 1;
                if (nn >= 0 && nn < choices.length) idx = nn;
              }
            }
          }
          item.answer = idx >= 0 ? idx : null;
        }
      } else if (TF_LINE.test(prompt) && !BLANK.test(prompt)) {
        item.type = 'tf';
        item.choices = /[\u0600-\u06FF]/.test(prompt) ? ['\u0635\u062D', '\u062E\u0637\u0623'] : ['True', 'False'];
        var tv2 = tfValue(answerText);
        item.answer = tv2 === null ? null : (tv2 ? 0 : 1);
      } else if (ESSAY_WORDS.test(prompt)) {
        item.type = 'essay';
        item.model = stripModelPrefix(answerText).trim();
      } else {
        var words = answerText ? answerText.split(/\s+/).filter(Boolean).length : 0;
        if (answerText && words > 6) {
          item.type = 'essay';
          item.model = stripModelPrefix(answerText).trim();
        } else {
          item.type = 'fill';
          item.accepted = answerText ? answerText.split('|').map(function (s) { return s.trim(); }).filter(Boolean) : [];
        }
      }

      var hasAnswer = item.type === 'essay' ? !!item.model : (item.type === 'fill' ? item.accepted.length > 0 : item.answer !== null);
      if (hasAnswer) withAnswer++;
      else if (item.type === 'essay') {
        issues.push({ level: 'warn', message: 'Question ' + n + ': written answer with no model answer. Students can still mark themselves.' });
      } else {
        issues.push({ level: 'error', message: 'Question ' + n + ' has no correct answer. Add "ANSWER:" under it (or paste an answer key at the end).' });
      }
      if (item.type === 'mcq' && item.choices.length > 6) {
        issues.push({ level: 'warn', message: 'Question ' + n + ' has ' + item.choices.length + ' choices. Check that they were split correctly.' });
      }
      out.push(item);
    });

    var exam = {
      version: 1,
      title: title || 'Untitled exam',
      subject: subject,
      grade: grade,
      timerMinutes: 0,
      questions: out.map(function (q) {
        var copy = {};
        Object.keys(q).forEach(function (kk) { if (kk !== 'num') copy[kk] = q[kk]; });
        return copy;
      })
    };

    return { exam: exam, issues: issues, stats: { found: out.length, withAnswer: withAnswer } };
  }

  return { convert: convert, parseKey: parseKey, matchQuestionStart: matchQuestionStart, splitChoiceLine: splitChoiceLine };
});
