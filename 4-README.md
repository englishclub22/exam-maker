# PaperQuiz

Turn any worksheet into an interactive quiz that students answer on their phone.

Paste the text of a paper — from Word, Google Docs, or a PDF — or upload a photo of the paper, and
PaperQuiz finds the questions, the choices, the true-or-false lines and the answer key, then builds a
quiz with a score and a review of every answer. Photos and scans are read with OCR inside the
browser.

Live: **https://englishclub22.github.io/exam-maker/**

![Paste the paper, get a quiz students answer on their phone](screenshot-paperquiz.png)

![The plain-text editor on the left, the live preview on the right](screenshot-editor.png)

- Free, no account, no ads, no analytics.
- Works on any phone, tablet or laptop, in English or Arabic (right to left is automatic).
- Photos and scanned pages are read with OCR in the browser: no server, no API key, no upload.
- Two ways to share: a link that carries the whole quiz, or one offline HTML file.
- Nothing is uploaded. The conversion runs in the browser and the quiz lives in the link.

## How it works

1. **Paste or photograph** the worksheet. The converter reads numbered questions (`1.`, `2)`, `Q1:`), choice
 letters (`A)`, `b.`, `(c)`, `أ)`, `ب)`), inline choice rows, true-or-false statements, fill-in-the-blank
 lines, and an answer key at the end (`ANSWER KEY`, `Answers`, `نموذج الإجابة`).
2. **Check** the result in the plain-text editor. Anything the converter could not read is listed in
 plain words next to a live preview.
3. **Share** the link or download the offline file.

PDF text extraction uses [pdf.js](https://mozilla.github.io/pdf.js/), loaded from a CDN only when a
teacher chooses a PDF. Photos and scans use [Tesseract.js](https://tesseract.projectnaptha.com/), also
loaded from a CDN, and only when a teacher uploads a picture or a PDF without a text layer. Everything
else is served from this repository.

## Photos and scans

Upload a JPG, PNG or WebP photo of the paper, or a PDF that is only a scan, and the text is read in
the browser with OCR:

- **Language.** `Detect it for me` reads the page with English first; if that comes back weak it tries
 Arabic on the same page and keeps whichever pass read it better. Arabic, English and
 Arabic-and-English can also be chosen by hand.
- **Scanned PDFs.** Each page is tried for real text first. A page that is only a picture is rendered
 and read with OCR, so a mixed PDF works too.
- **Progress.** A bar shows the page being read, and the language data downloads only the first time
 (a few MB, then cached by the browser).
- **Accuracy.** OCR is not perfect: a clean scan or a straight, well-lit photo reads best. Arabic
 question numbers are the weakest part, so when they come back garbled they are put back in order
 and the page says so. Everything lands in the editor, which is where the teacher fixes what OCR
 could not read.

## The question format

The editor is plain text. Auto-detection writes this format; you can also write it by hand.

```
Q: Choose the correct word: She ___ to school.
- go
- goes
- going
ANSWER: goes
EXPLAIN: He, she and it take "goes".

Q: They ___ (be) happy yesterday.
ANSWER: were | they were

Q: Write two sentences about your family.
TYPE: essay
MODEL: My family lives in Cairo. We eat dinner together.

Q: The sky is blue.
- True
- False
ANSWER: True
POINTS: 2
```

| Line | Meaning |
| --- | --- |
| `Q: …` | Starts a question (`1.`, `2)`, `Q1:` also work) |
| `- …` | One answer choice, two to six per question |
| `ANSWER: …` | The correct choice, its letter, or an accepted short answer |
| `TYPE: essay` | Written answer the student marks themselves |
| `MODEL: …` | Model answer shown in the review |
| `EXPLAIN: …` | Shown under the question in the review |
| `POINTS: 2` | Marks for the question, one by default |

Alternative spellings for short answers are separated by `|`.

## Files

```
index.html      the page: converter, editor, share, and the student view
auto.js         reads pasted paper text and answer keys
ocr.js          reads photos and scanned pages with Tesseract.js
parser.js       reads the plain-text question format
player.js       the quiz itself: progress, scoring, review, retry, timer
editor.js       the page logic: conversion, preview, link, offline file, PDF
styles.css      all styling, shared by the page and the exported file
```

Everything is plain HTML, CSS and JavaScript. No build step, no framework, no dependencies except
pdf.js and Tesseract.js, which are loaded from a CDN only when a teacher uploads a PDF or a photo.

## Sharing a link

The quiz is packed into the URL fragment (`#q=…`), compressed with `deflate-raw` when the browser
supports it and base64url-encoded otherwise. Nothing is stored on a server, so links never expire
and there is nothing to clean up. Very long quizzes exceed practical URL length, and the page says
so and points to the offline file instead.

## The offline file

`Download the HTML file` builds one self-contained document: the stylesheet, the player, and the
exam data inlined. It opens from a USB stick, a school laptop with no internet, or an email
attachment. No network requests at all.

## Running it locally

Any static file server works:

```
python3 -m http.server 8000
```

Then open http://localhost:8000/.

## Browser support

Current Chrome, Safari, Edge and Firefox on phone and desktop. Link compression uses
`CompressionStream`, which every browser released since 2023 supports; older browsers fall back to
uncompressed links.

## Using it in your classroom

Free for teachers, and the code is open for educational use: run it as it is, translate the
interface, or change the format for your own papers.
