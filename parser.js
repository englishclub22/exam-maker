/* ExamMaker — parser for the plain-text question format.
   Runs in the browser (window.ExamParser) and in Node (module.exports). */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ExamParser = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var AR_DIGITS = { '\u0660': '0', '\u0661': '1', '\u0662': '2', '\u0663': '3', '\u0664': '4', '\u0665': '5', '\u0666': '6', '\u0667': '7', '\u0668': '8', '\u0669': '9', '\u06F0': '0', '\u06F1': '1', '\u06F2': '2', '\u06F3': '3', '\u06F4': '4', '\u06F5': '5', '\u06F6': '6', '\u06F7': '7', '\u06F8': '8', '\u06F9': '9' };

  function latinDigits(s) {
    return String(s).replace(/[\u0660-\u0669\u06F0-\u06F9]/g, function (d) { return AR_DIGITS[d] || d; });
  }

  var RE = {
    question: /^\s*(?:Q|Question|س|سؤال)\s*[:.)\-]\s*(.*)$/i,
    numbered: /^\s*(\d{1,3})\s*[.):\-]\s+(.+)$/,
    choice: /^\s*(?:[-*\u2022+]|[A-Ha-h][).:\-]|\([A-Ha-h]\))\s+(.+)$/,
    answer: /^\s*(?:ANSWER|ANS|الإجابة|الاجابة|الجواب|جواب|ج)\s*(?:IS)?\s*[:=.]\s*(.*)$/i,
    model: /^\s*(?:MODEL(?:\s+ANSWER)?|النموذج|الإجابة\s*النموذجية|نموذج\s*الإجابة)\s*[:=.]\s*(.*)$/i,
    explain: /^\s*(?:EXPLAIN|WHY|NOTE|التفسير|ملاحظة|الشرح)\s*[:=.]\s*(.*)$/i,
    type: /^\s*(?:TYPE|النوع)\s*[:=.]\s*([A-Za-z]+)\s*$/i,
    points: /^\s*(?:POINTS|MARKS|DEGREE|الدرجة|درجة)\s*[:=.]\s*(\d{1,3})\s*$/i,
    comment: /^\s*(?:#|\/\/)/
  };

  var TF_TRUE = ['true', 't', 'yes', 'y', '1', 'correct', 'right', '\u0635\u062D', '\u0635\u062D\u064A\u062D', '\u0646\u0639\u0645', '\u0623\u0639\u062A\u0642\u062F'];
  var TF_FALSE = ['false', 'f', 'no', 'n', '0', 'incorrect', 'wrong', '\u062E\u0637\u0623', '\u062E\u0637\u0627', '\u0644\u0627', '\u063A\u064A\u0631 \u0635\u062D\u064A\u062D'];
  var TF_PAIR_TRUE = ['true', '\u0635\u062D', '\u0635\u062D\u064A\u062D', 'yes', '\u0646\u0639\u0645', 't'];
  var TF_PAIR_FALSE = ['false', '\u062E\u0637\u0623', '\u062E\u0637\u0627', 'no', '\u0644\u0627', 'f'];

  function norm(s) {
    return String(s == null ? '' : s)
      .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
      .replace(/[\u0623\u0625\u0622]/g, '\u0627')
      .replace(/\u0649/g, '\u064A')
      .replace(/\u0629/g, '\u0647')
      .replace(/[\u2018\u2019\u201B\u00B4\u0060]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\s\u00A0]+/g, ' ')
      .trim()
      .toLowerCase()
      .replace(/^[.,;:!?\-\u061F]+|[.,;:!?\-\u061F]+$/g, '')
      .trim();
  }

  function isTrueFalsePair(choices) {
    if (!choices || choices.length !== 2) return false;
    var a = norm(choices[0]);
    var b = norm(choices[1]);
    return (TF_PAIR_TRUE.indexOf(a) > -1 && TF_PAIR_FALSE.indexOf(b) > -1) ||
      (TF_PAIR_TRUE.indexOf(b) > -1 && TF_PAIR_FALSE.indexOf(a) > -1);
  }

  function tfValue(text) {
    var v = norm(text);
    if (TF_TRUE.indexOf(v) > -1) return true;
    if (TF_FALSE.indexOf(v) > -1) return false;
    return null;
  }

  function splitVariants(text) {
    return String(text || '')
      .split('|')
      .map(function (p) { return p.trim(); })
      .filter(function (p) { return p.length > 0; });
  }

  function resolveChoice(choices, answer) {
    var a = norm(answer);
    if (!a) return -1;
    for (var i = 0; i < choices.length; i++) {
      if (norm(choices[i]) === a) return i;
    }
    var letter = /^\(?([a-h])\)?[.):]?$/.exec(String(answer).trim().toLowerCase());
    if (letter) {
      var idx = letter[1].charCodeAt(0) - 97;
      if (idx < choices.length) return idx;
    }
    var num = /^\(?(\d{1,2})\)?[.):]?$/.exec(String(answer).trim());
    if (num) {
      var n = parseInt(num[1], 10) - 1;
      if (n >= 0 && n < choices.length) return n;
    }
    return -1;
  }

  function emptyQuestion() {
    return { prompt: '', choices: [], answers: [], model: '', explain: '', forcedType: '', points: 0, line: 0, lastKind: '' };
  }

  function parse(text) {
    var lines = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
    var raw = [];
    var issues = [];
    var cur = null;
    var m;

    function push() {
      if (cur && (cur.prompt.trim() || cur.choices.length || cur.answers.length || cur.model)) raw.push(cur);
      cur = null;
    }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      var lineNo = i + 1;
      if (!line) { if (cur) cur.lastKind = ''; continue; }
      if (RE.comment.test(line)) continue;

      var flat = latinDigits(line);

      if ((m = RE.question.exec(flat))) {
        push();
        cur = emptyQuestion();
        cur.prompt = m[1].trim();
        cur.line = lineNo;
        cur.lastKind = 'prompt';
        continue;
      }
      if ((m = RE.numbered.exec(flat))) {
        push();
        cur = emptyQuestion();
        cur.prompt = m[2].trim();
        cur.line = lineNo;
        cur.lastKind = 'prompt';
        continue;
      }
      if (!cur) {
        issues.push({ level: 'warn', line: lineNo, message: 'Text before the first question was ignored. Start each question with "Q:" or a number.' });
        continue;
      }
      if ((m = RE.type.exec(flat))) { cur.forcedType = m[1].toLowerCase(); cur.lastKind = ''; continue; }
      if ((m = RE.points.exec(flat))) { cur.points = parseInt(m[1], 10); cur.lastKind = ''; continue; }
      if ((m = RE.model.exec(flat))) {
        cur.model = (cur.model ? cur.model + '\n' : '') + m[1].trim();
        cur.lastKind = 'model';
        continue;
      }
      if ((m = RE.answer.exec(flat))) {
        var ans = m[1].trim();
        if (ans) cur.answers.push(ans);
        cur.lastKind = 'answer';
        continue;
      }
      if ((m = RE.explain.exec(flat))) {
        cur.explain = (cur.explain ? cur.explain + '\n' : '') + m[1].trim();
        cur.lastKind = 'explain';
        continue;
      }
      if ((m = RE.choice.exec(flat))) {
        cur.choices.push(m[1].trim());
        cur.lastKind = 'choice';
        continue;
      }
      // A plain line: continue whatever came last.
      if (cur.lastKind === 'choice') {
        cur.choices[cur.choices.length - 1] += ' ' + line;
      } else if (cur.lastKind === 'answer') {
        cur.answers[cur.answers.length - 1] += ' ' + line;
      } else if (cur.lastKind === 'model') {
        cur.model += '\n' + line;
      } else if (cur.lastKind === 'explain') {
        cur.explain += '\n' + line;
      } else {
        cur.prompt += (cur.prompt ? ' ' : '') + line;
      }
    }
    push();

    var questions = [];
    raw.forEach(function (q, index) { finalize(q, index, questions, issues); });

    if (!questions.length && !issues.some(function (x) { return x.level === 'error'; })) {
      issues.push({ level: 'warn', line: 0, message: 'No questions yet. Write your first question after "Q:".' });
    }

    var exam = {
      version: 1,
      title: '',
      subject: '',
      grade: '',
      timerMinutes: 0,
      questions: questions
    };
    return { exam: exam, issues: issues };
  }

  function finalize(q, index, out, issues) {
    var n = index + 1;
    var prompt = q.prompt.trim();
    var forced = q.forcedType;
    var choices = q.choices.slice();
    var answers = q.answers.slice();
    var type = '';

    if (!prompt) {
      issues.push({ level: 'error', line: q.line, message: 'Question ' + n + ' has no question text.' });
      return;
    }

    if (forced === 'essay' || forced === 'written' || forced === 'open') type = 'essay';
    else if (forced === 'fill' || forced === 'short' || forced === 'text') type = 'fill';
    else if (forced === 'tf' || forced === 'truefalse' || forced === 'boolean') type = 'tf';
    else if (forced === 'mcq' || forced === 'choice' || forced === 'multiple') type = 'mcq';
    else {
      if (choices.length >= 2) type = isTrueFalsePair(choices) ? 'tf' : 'mcq';
      else if (q.model) type = 'essay';
      else if (answers.length) type = 'fill';
      else {
        issues.push({ level: 'error', line: q.line, message: 'Question ' + n + ' has no choices and no "ANSWER:" line.' });
        return;
      }
    }

    if (type === 'mcq' && choices.length < 2) {
      issues.push({ level: 'error', line: q.line, message: 'Question ' + n + ' needs at least two choices (lines starting with "-").' });
      return;
    }
    if (type === 'mcq' && choices.length > 6) {
      issues.push({ level: 'warn', line: q.line, message: 'Question ' + n + ' has ' + choices.length + ' choices. More than six is hard to read on a phone.' });
    }

    var item = {
      id: 'q' + n,
      type: type,
      prompt: prompt,
      choices: [],
      answer: null,
      accepted: [],
      model: '',
      explain: q.explain.trim(),
      points: q.points > 0 ? q.points : 1
    };

    if (type === 'mcq' || type === 'tf') {
      if (type === 'tf' && choices.length !== 2) {
        choices = ['True', 'False'];
      }
      item.choices = choices;
      if (type === 'tf') {
        var tv = answers.length ? tfValue(answers[0]) : null;
        if (tv === null) {
          issues.push({ level: 'error', line: q.line, message: 'Question ' + n + ': mark the correct answer with "ANSWER: True" or "ANSWER: False".' });
          return;
        }
        item.answer = tv ? 0 : 1;
        if (norm(choices[0]) === norm(choices[1])) {
          issues.push({ level: 'error', line: q.line, message: 'Question ' + n + ': the two true/false choices are the same.' });
          return;
        }
        if (tv) {
          var firstIsTrue = TF_PAIR_TRUE.indexOf(norm(choices[0])) > -1;
          item.answer = firstIsTrue ? 0 : 1;
        } else {
          var firstIsFalse = TF_PAIR_FALSE.indexOf(norm(choices[0])) > -1;
          item.answer = firstIsFalse ? 0 : 1;
        }
      } else {
        if (!answers.length) {
          issues.push({ level: 'error', line: q.line, message: 'Question ' + n + ' has no "ANSWER:" line.' });
          return;
        }
        if (answers.length > 1) {
          issues.push({ level: 'warn', line: q.line, message: 'Question ' + n + ' has more than one ANSWER line; the first one is used.' });
        }
        var idx = resolveChoice(choices, answers[0]);
        if (idx < 0) {
          issues.push({ level: 'error', line: q.line, message: 'Question ' + n + ': ANSWER "' + answers[0] + '" does not match any choice.' });
          return;
        }
        item.answer = idx;
      }
    } else if (type === 'fill') {
      var variants = [];
      answers.forEach(function (a) { variants = variants.concat(splitVariants(a)); });
      if (!variants.length) {
        if (q.model) { variants = [q.model.trim()]; } else {
          issues.push({ level: 'error', line: q.line, message: 'Question ' + n + ' has no "ANSWER:" line. Separate accepted answers with |.' });
          return;
        }
      }
      item.accepted = variants;
      if (q.model) item.model = q.model.trim();
    } else if (type === 'essay') {
      item.model = (q.model || answers.join('\n') || '').trim();
      if (!item.model) {
        issues.push({ level: 'warn', line: q.line, message: 'Question ' + n + ' is written work with no "MODEL:" answer. Students can still mark themselves, but they will have nothing to compare with.' });
      }
    }

    out.push(item);
  }

  function toText(exam) {
    var lines = [];
    (exam.questions || []).forEach(function (q, i) {
      var head = q.type === 'tf' ? 'Q: ' : 'Q: ';
      lines.push(head + String(q.prompt || '').replace(/\n/g, ' '));
      if (q.type === 'mcq' || q.type === 'tf') {
        (q.choices || []).forEach(function (c) { lines.push('- ' + c); });
        var ans = q.choices && q.choices[q.answer] != null ? q.choices[q.answer] : '';
        lines.push('ANSWER: ' + ans);
      } else if (q.type === 'fill') {
        lines.push('ANSWER: ' + (q.accepted || []).join(' | '));
      } else if (q.type === 'essay') {
        lines.push('TYPE: essay');
        if (q.model) lines.push('MODEL: ' + String(q.model).replace(/\n/g, ' '));
      }
      if (q.points && q.points !== 1) lines.push('POINTS: ' + q.points);
      if (q.explain) lines.push('EXPLAIN: ' + String(q.explain).replace(/\n/g, ' '));
      lines.push('');
    });
    return lines.join('\n').trim() + '\n';
  }

  function normalizeExam(exam) {
    var out = {
      version: 1,
      title: (exam && exam.title) || 'Untitled exam',
      subject: (exam && exam.subject) || '',
      grade: (exam && exam.grade) || '',
      timerMinutes: Math.max(0, parseInt((exam && exam.timerMinutes) || 0, 10) || 0),
      questions: []
    };
    var list = (exam && exam.questions) || [];
    list.forEach(function (q, i) {
      var item = {
        id: q.id || 'q' + (i + 1),
        type: q.type === 'tf' || q.type === 'fill' || q.type === 'essay' ? q.type : 'mcq',
        prompt: String(q.prompt || ''),
        choices: [],
        answer: null,
        accepted: [],
        model: String(q.model || ''),
        explain: String(q.explain || ''),
        points: Math.max(1, parseInt(q.points || 1, 10) || 1)
      };
      if (item.type === 'mcq' || item.type === 'tf') {
        item.choices = (q.choices || []).map(function (c) { return String(c); });
        if (item.type === 'tf' && item.choices.length !== 2) item.choices = ['True', 'False'];
        var a = q.answer;
        if (typeof a === 'string') {
          var found = -1;
          for (var k = 0; k < item.choices.length; k++) {
            if (norm(item.choices[k]) === norm(a)) { found = k; break; }
          }
          item.answer = found > -1 ? found : 0;
        } else {
          item.answer = Math.min(Math.max(parseInt(a || 0, 10) || 0, 0), Math.max(item.choices.length - 1, 0));
        }
      } else if (item.type === 'fill') {
        var acc = q.accepted || q.answers || [];
        if (typeof acc === 'string') acc = splitVariants(acc);
        item.accepted = acc.map(function (s) { return String(s); }).filter(Boolean);
      }
      out.questions.push(item);
    });
    return out;
  }

  function fromJSON(value) {
    var data = value;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch (e) { throw new Error('That is not valid JSON: ' + e.message); }
    }
    if (!data || !Array.isArray(data.questions) || !data.questions.length) {
      throw new Error('The JSON needs a "questions" array with at least one question.');
    }
    return normalizeExam(data);
  }

  return {
    parse: parse,
    toText: toText,
    fromJSON: fromJSON,
    normalizeExam: normalizeExam,
    norm: norm,
    splitVariants: splitVariants
  };
});
