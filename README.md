# CV Job Search

[![CI](https://github.com/niranjankagri/cv-job-search-engine/actions/workflows/ci.yml/badge.svg)](https://github.com/niranjankagri/cv-job-search-engine/actions/workflows/ci.yml)
[![Pages](https://github.com/niranjankagri/cv-job-search-engine/actions/workflows/pages.yml/badge.svg)](https://github.com/niranjankagri/cv-job-search-engine/actions/workflows/pages.yml)

**Live: https://niranjankagri.github.io/cv-job-search-engine/**

A job search for anyone, in any field, that starts from a CV. Drop in a CV (PDF, Word or text); the app reads a
profile from it (roles, skills, years, level, languages, where you live), searches seven public job boards with that
profile, and ranks every posting for you, **with the reasons for each score**. Edit the profile and the ranking
changes at once. Then press "Create resume" on a job, or paste any job description (on the first page too), and it writes **a resume for
that job** out of your own CV, as Word, PDF or text.

It runs entirely in the browser: **the CV is never uploaded**. The only requests leave for the job boards, and they
carry search words (a role like "QA Engineer"), never the CV. Links to LinkedIn, Indeed and others open only when you
click them, with your role and place filled in. The profile and saved jobs stay in the browser's
storage until you press "Forget everything"; the CV's text and the resumes are not stored at all.

| 1. CV | 2. Profile read from it | 3. Ranked jobs, with reasons |
|---|---|---|
| ![Choose a CV](docs/images/cv.png) | ![Profile](docs/images/profile.png) | ![Results](docs/images/results.png) |

**4. A resume for one of those jobs**

![Resume](docs/images/resume.png)

The screenshots are a real search (23 Dec 2026) with the fictional sample CV "Marketing Manager, Berlin".

## Why it is generic

Nothing in it is about one job or one country:

- **About 350 skills across 21 fields** (software, testing, data, design, marketing, sales, finance, HR, healthcare,
  hospitality, logistics, trades, teaching, legal, …), with their aliases and other languages' words for them.
  Skills a CV lists that the dictionary does not know are kept as typed, and matched as plain words.
- **CV in any common layout**: sections found by their headings (also German, French, Spanish, Dutch, …), dates in
  many forms (`03/2019 – present`, `März 2019 – heute`, `2019 - 2022`, `since 2021`) for the years of experience.
- **Places worldwide**: countries, big cities and regions ("EMEA", "LATAM", "APAC", "EU"), so "Remote, US only" is
  understood as closed to someone in India, and "Remote, Europe" as open to someone in Denmark. A place in the title
  ("QA Engineer - US Remote") counts when the board files the job under "Anywhere".
- **Languages with levels**: a posting written in German, or asking for fluent German, is marked for someone
  with German B1, and not for someone with C1.

## How a job is scored

Every score is the sum of independent rules (`src/match/rules`, one class each): points out of 95, scaled to 100.

| Rule | Points | What it compares |
|---|---:|---|
| Skills | 45 | skills the posting names against your skills: share you have, and how many; core skills count more |
| Role | 25 | the posting's title against your roles (synonyms folded: developer = engineer, tester = QA) |
| Level | 10 | the title's level (intern … executive) and the years it asks for, against yours |
| Place | 10 | remote and for whom, or on-site where, against where you live and want to work; **can rule a job out** |
| Age | 5 | newer postings first |
| Languages | −20 to 0 | written in, or asking for, a language you lack |
| Excluded words | — | hides jobs that mention a word you never want (e.g. "unpaid", "night shift") |

Two guards keep the ranking honest: a job that matches **neither your skills nor your roles** is capped at 15 (a
nurse should not see "Senior Software Engineer, remote worldwide" in the middle of the list), and a job that needs a
language you lack is capped at 59, so a "Strong match" (70+) always means "apply now". Each card shows the reasons:
`+` what fits, `−` what does not, `!` what you should know before applying.

## A resume for the job

There are two ways in: "Create resume" on a job in the results, or a pasted job description. The first page has a box
for it: paste the description, choose the CV, and the resume is there, with the job's title read from the text.

Step 4 rebuilds the CV around one job (`src/resume`). One rule stands above the others: **it never claims anything
the CV does not say**.

| Part | What is tailored |
|---|---|
| Headline | one of your own titles when the job's title names it; otherwise unchanged |
| Summary | yours, plus one sentence with your matching skills it did not mention (English CVs only) |
| Skills | those the job asks for first, in the job's order, in the words your CV uses |
| Experience, projects | the bullets closest to the job move to the top of their own entry; jobs, dates and wording stay |
| Everything else | as in the CV, under its own headings |

The page lists what was changed, and compares the job with the resume: skills **shown in your experience**, skills
**only listed**, and skills **not in your CV**. A missing skill is added only when you press it to confirm you have it.
A test checks for each sample CV that no experience line is lost and that every word of the resume comes from the CV
or from the app's few fixed words.

Everything can be edited, with a live preview. The Word file is one column with real headings and lists, which
applicant tracking systems read well; it is written in the browser by a small ZIP and WordprocessingML writer, no library.

## Job boards

| Board | What it has | Notes |
|---|---|---|
| [Remotive](https://remotive.com) | remote jobs, many fields | small daily list |
| [Jobicy](https://jobicy.com) | remote jobs with region and salary | searched with your roles and skills |
| [Remote OK](https://remoteok.com) | latest remote jobs | mostly tech |
| [RemoteJobs.org](https://remotejobs.org) | remote jobs worldwide, many fields | searched with your roles |
| [Arbeitnow](https://www.arbeitnow.com) | Europe, mostly Germany, on-site and remote | many non-IT jobs |
| [Arbeitnow UK](https://www.arbeitnow.co.uk) | United Kingdom, on-site and remote | many non-IT jobs |
| [Platsbanken](https://arbetsformedlingen.se/platsbanken/) | Sweden's public employment service, every field | many ads in Swedish, marked as such |

These are the boards with a free, keyless API that a browser page may call (CORS). Each is an adapter
(`src/jobs/sources`) made by a factory, so another board is one class. Every card links to the original posting,
as the boards ask; you apply there. Answers are cached in the browser (1–6 h by board) to be kind to them.

**The big job sites** (LinkedIn, Indeed, Google Jobs, company career pages, and a national site such as Naukri or
Jobindex) have no API a page may call, so the results page has links that open them with your role and place filled in
(`src/jobs/web-search.ts`). Found a job there? Paste its description to get a resume for it.

## Design

```
src/
  knowledge/   skills, titles and levels, places, languages + a fast term matcher (one regex per dictionary)
  cv/          file readers (PDF via pdf.js, .docx via its own small ZIP reader, text), sections, dates, profile parser
  jobs/        board adapters (strategy) made by a source factory, HTTP with timeout, cache, query builder, search
  match/       posting features, scoring rules (strategy, one class per rule), scorer
  resume/      CV lines to typed lines, tailoring, what the job asks for, Word writer
  app/         controller (all user actions; services injected), store (observer), browser storage
  ui/          components built with a tiny DOM builder (text only, never innerHTML), app shell; light and dark theme
```

- **Strategy**: each scoring rule and each file reader is interchangeable; the scorer takes any list of rules.
- **Factory**: `createSource('jobicy')` builds a board adapter from its id.
- **Observer**: the store tells the UI when the state changes; the UI re-renders and keeps the focus.
- **Dependency injection**: the controller gets HTTP, storage, clock and sample loader, so tests run it with fakes.
- **Security**: strict Content Security Policy (scripts only from the site, requests only to the job boards), no
  `innerHTML` anywhere (posting text is shown as text), `credentials: 'omit'`, `no-referrer`.

## Tests

| Suite | Count | What |
|---|---:|---|
| Unit (Vitest) | 176 | knowledge, CV parsing of three sample CVs, dates, readers (real PDF/.docx fixtures), board adapters on recorded answers, every rule, scorer, resume tailoring and Word file, controller flow, storage |
| End-to-end (Playwright) | 33 | CV → profile → jobs in a real browser (desktop + mobile), PDF and Word upload, editing re-ranks, filters, saved jobs after reload, a resume from a job or a pasted description, its Word/text download and print view, links to the big job sites, a board down, "Forget everything", axe accessibility in light and dark, keyboard only |
| Live contract | 14 | each real board answers, allows browser calls (CORS) and still parses into jobs; weekly in CI |

Test data comes from builders (`aProfile().withSkills('Java').livingIn('IN').build()`, `aJob().remoteFor('US Only')`)
and page objects (`e2e/pages`). The end-to-end tests answer the job boards from `tests/fixtures/api` and fix the
clock at 22 Dec 2026, so they need no internet and give the same scores every run. Unit coverage: 98% of lines,
89% of branches (CI fails below 85% lines / 75% branches).

## Run it

```bash
npm ci
npm run dev            # http://localhost:5173
npm test               # unit tests          npm run test:coverage   with coverage
npm run test:e2e       # builds, serves on :5180, runs Playwright
npm run test:live      # against the real boards
npm run lint && npm run typecheck
```

Node 22.13+ (CI uses 24). `npm run fixtures` regenerates the PDF and Word test CVs; `node scripts/screenshots.mjs`
retakes the screenshots against the real boards (with `npm run preview` running).

## Limits

- Seven boards with open APIs: mostly remote, German, British and Swedish jobs. The big sites can only be linked to,
  so their jobs are not ranked. Nursing, trades and similar CVs therefore often find few postings; the app says so instead of filling
  the list with poor matches.
- Rule-based reading: a CV in an unusual layout may need its profile corrected by hand (that is why step 2 exists).
- The resume rearranges your CV; it does not write new sentences about your work. An unusual layout may need lines
  sorted by hand in the editor. A new resume needs the CV again after a reload.
- Scanned PDFs (images of text) cannot be read; the app says so.

The sample CVs in `public/samples` are fictional. MIT licence.
