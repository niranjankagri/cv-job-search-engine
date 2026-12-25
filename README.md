# CV Job Search

[![CI](https://github.com/niranjankagri/cv-job-search-engine/actions/workflows/ci.yml/badge.svg)](https://github.com/niranjankagri/cv-job-search-engine/actions/workflows/ci.yml)
[![Pages](https://github.com/niranjankagri/cv-job-search-engine/actions/workflows/pages.yml/badge.svg)](https://github.com/niranjankagri/cv-job-search-engine/actions/workflows/pages.yml)

**Live: https://niranjankagri.github.io/cv-job-search-engine/**

A job search workspace for anyone, in any field, that starts from a CV. It reads the CV (PDF, Word or text), searches
eight public job boards and the career pages you choose, and ranks every posting **with the reasons for its score**.
From there it writes a resume and a cover letter for a job, keeps track of applications and prepares interviews.

It runs in the browser: no account, no key, and no server needed (an optional one adds more boards). **The CV is not uploaded.**

![Ranked jobs with reasons](docs/images/jobs.png)

## What it does

| Page | What you do there |
|---|---|
| **Start** | Two ways in: find jobs using a CV, or create a resume using a job description |
| **Dashboard** | Counts and charts from your own searches and applications: scores, countries, boards, skills asked for, skills to learn, how far applications got. **Every number opens exactly the jobs it counts.** Weekly and monthly reports as PDF or CSV |
| **My Profile** | Correct what was read, with a note on how sure the reader is; set remote, on-site, hybrid, relocation, visa, permits, salary, time zones, contract; keep several named profiles; choose boards and companies |
| **Discover Jobs** | Results appear while slow boards are still answering; quick filters, a drawer with all filters that says how many jobs each one hides, saved searches, five sort orders, compact or detailed cards; **compare up to four jobs side by side** |
| **Saved Jobs** | Kept with their whole text, so they stay readable after the posting is closed |
| **Application Tracker** | Twelve statuses with history, table and board, interviews and follow-ups with reminders, notes, own entries, a warning before applying twice to one company, CSV and Excel export |
| **Resume Builder** | A resume for one job or a master resume; edit, move, hide, rename and add sections; five looks; undo and redo; versions; comparison with the CV or an earlier version; required, optional and missing skills at a glance; an estimate for applicant tracking systems; PDF, Word, text and print |
| **Cover Letter** | Five styles, from facts of the CV and your own reason for applying; versions; PDF and Word |
| **Interview Preparation** | Questions from the posting and your own jobs, the STAR structure, questions to ask, checklist, notes per job |
| **Settings** | Light or dark, weights of the score, personal recommendations, what is remembered, backup and restore, delete everything |

| Dashboard | Application Tracker |
|---|---|
| ![Dashboard](docs/images/dashboard.png) | ![Tracker](docs/images/tracker.png) |
| **Resume Builder** | **Cover Letter** |
| ![Resume](docs/images/resume.png) | ![Letter](docs/images/letter.png) |
| **Compare jobs** | **On a phone, dark** |
| ![Comparison](docs/images/compare.png) | ![Phone](docs/images/phone.png) |
| **My Profile** | **Interview Preparation** |
| ![Profile](docs/images/profile.png) | ![Interview](docs/images/interview.png) |

The pictures show a real search (24 Dec 2026) with the fictional sample CV "Marketing manager (Germany)"; the
applications in them were made for the picture. [Start page](docs/images/start.png).

## How a job is scored

Two questions are kept apart: **does the work fit?** (the score) and **can you take it?** (the label).

| Label | Meaning |
|---|---|
| Eligible now | from where you live, with nothing in the posting against it |
| Eligible after relocation | after moving to a country where you may already work |
| Eligible with sponsorship | after moving, and the posting says that it sponsors the visa |
| Verification required | something is unclear, contradictory or not mentioned, and has to be asked |
| Ineligible | the posting, or your own wishes, rule it out, with the reason |

The score is a weighted average of independent rules (`src/match/rules`, one class each). You can change the weights in
the settings.

| Rule | Usual weight | What it compares |
|---|---:|---|
| Skills | 45 | the skills the posting names against yours. **Required ones count most, optional ones little**, words that are only mentioned hardly at all. "Java or Python" is one requirement that either skill meets; "no Java needed" is none |
| Role | 25 | the posting's title against your roles (developer = engineer, tester = QA). A shared word is not enough: "AI Automation Engineer" is not a test automation job, and testing metal is not testing software |
| Duties | 10 | what the posting says you would do, against what your jobs in the CV were about |
| Experience and level | 15 | the title's level and the range of years asked for, against yours. Far too much experience counts too: ten years for a "0-1 year" job is no match |
| Location | 10 | remote and for whom, hybrid or on-site and where, against what you want |
| Freshness | 5 | newer postings first; an old one cannot be a strong match |
| Industry and leadership | 5 | only when both the posting and the CV say something |
| Salary | 5 | against your lowest salary, in the same currency |

- **Silence is not judged.** What a posting does not mention is "not rated" and leaves the average.
- **Limits** keep a good average from hiding a problem: a job of another profession gets 29 at most, one that shares only
  general skills such as "communication" 39, one in a language you lack or with too few of its required skills 59, one that
  says too little to judge 69. A job for beginners gets 39 at most for someone with years of experience, one clearly
  below or above your level 59. A strong match starts at 70. You can change every limit in the settings.
- **Eligibility** looks at place, work permit, visa, relocation, language, time zone, contract, closing date and licences that only count in the United States. Visa and
  relocation are *available*, *not available*, *conflicting* or *not mentioned*, with the sentence of the posting. Not
  mentioned is never shown as a yes.
- **Personal recommendations** (off at first) learn from what you save, dismiss and rate, and move jobs up or down **in
  the list only**. The score stays the same, each move says why, single preferences can be switched off, and jobs that are
  closed to you never gain from it. All of it stays in the browser.
- "Why this score" on each card shows every part, the coverage of required and optional skills, and the posting's words.

The weights are in `src/match/scorer.ts` (`DEFAULT_WEIGHTS`), the other limits next to the rule they belong to.

## Job boards

Searched directly, because they have a free interface that a web page may call:

| Board | What it has |
|---|---|
| [Remotive](https://remotive.com) | remote jobs, many fields |
| [Jobicy](https://jobicy.com) | remote jobs with region and salary |
| [Remote OK](https://remoteok.com) | latest remote jobs, mostly tech |
| [RemoteJobs.org](https://remotejobs.org) | remote jobs, also healthcare, finance and teaching |
| [We Work Remotely](https://weworkremotely.com) | remote jobs worldwide, the newest 100 |
| [Arbeitnow](https://www.arbeitnow.com) | Europe, mostly Germany, on-site and remote |
| [Arbeitnow UK](https://www.arbeitnow.co.uk) | United Kingdom, on-site and remote |
| [Platsbanken](https://arbetsformedlingen.se/platsbanken/) | Sweden's public employment service, every field |

**Company career pages** on Greenhouse, Ashby, Lever, Recruitee and Workable can be searched too. My Profile suggests 24 companies
and takes the address of any other page on these systems. None is searched before you choose it.

**Other sites** are opened by links below the results, with your role and place filled in. Only interfaces that a site
documents and allows are used; nothing is collected from its pages. My Profile shows the same table:

| Way | Sites |
|---|---|
| Direct browser API | Remotive, Jobicy, Remote OK, RemoteJobs.org, Arbeitnow, Arbeitnow UK, Platsbanken; Greenhouse, Ashby, Lever, Recruitee, Workable |
| RSS feed | We Work Remotely |
| Server-assisted API | Himalayas, Working Nomads, Adzuna (free key); Workday, SmartRecruiters |
| External prefilled search link | LinkedIn, Indeed, Google Jobs, Wellfound, Cutshort, DailyRemote, Jobspresso, EU Remote Jobs, Remote Rocketship (its API is for paying subscribers), Jobgether (documents an API, but its protection turns servers away), national sites such as Naukri or Jobindex |
| Unsupported | other career systems, such as Personio, Teamtailor or BambooHR: paste the job description instead |

Boards are asked in parallel. A slow or broken board never holds up the others: it is named, and "Try again" asks only
that one. If it had answered in the last days, those jobs are shown and marked as such, and My Profile says which boards keep
failing. The same vacancy on two boards is shown once, with both links, and closed ones are left out. Answers are kept for one to six hours, "too many requests" is respected, and each card links to the original.

## Resumes and letters

**They never claim anything the CV does not say.** Tailoring puts the matching skills first, moves the closest bullets
to the top of their own job and may add one sentence with skills the CV proves. A letter takes up what the posting asks for in
whole sentences built from lines of the CV. A missing skill is added only when you
press it to confirm that you have it. Edits are kept as a version before anything is written anew.

The check for applicant tracking systems is an **estimate** from what such systems are known to look at. Each one works
differently, so it promises nothing.

## Privacy

| What | Where it goes |
|---|---|
| CV, resumes, letters | read and written in this browser, never uploaded. In memory only, unless you allow keeping them |
| Role names, sometimes a skill or country | to the job boards you chose, when you search. As every website, they also see your internet address |
| Logos | loaded from the boards' servers; can be switched off |
| Profile, saved jobs, applications, notes, ratings | in this browser (`localStorage`), unless you switch that off |
| Boards' answers, kept documents | in this browser (`IndexedDB`); answers older than a week are removed on the next visit |

- Browser storage is **not encrypted**: people using the same browser account can see it, and clearing the browsing data
  removes it. Use the backup in the settings. The backup file holds everything, so keep it private.
- Data of version 1 is taken over on the first visit. Stored data has a version, and damaged entries do not cost the others.
- A strict Content Security Policy allows scripts only from this site and requests only to the job boards. Postings and
  backups are shown as text, never as HTML; links are checked; exported cells cannot start a formula.
- **Language model (optional, off)**: either the one built into some browsers, which runs on the computer itself, or, with
  the server below, Claude. The second has its own switch, says that the text in question is sent to the server and to
  Anthropic, and needs an access code. Rewritten text is refused when it contains skills or numbers that yours does not.
  Everything works without it.

## Two ways to run it: with and without a server

| | GitHub Pages (page only) | Render (page + small server) |
|---|---|---|
| Boards | the eight open ones | also Himalayas, Working Nomads and, with a free key, Adzuna (ads from many job sites in 19 countries) |
| Company pages | Greenhouse, Ashby, Lever, Recruitee, Workable | also Workday and SmartRecruiters |
| Language model | the browser's own | also Claude, with your key |
| Everything else | yes | the same |

The server (`server/`) has no database and no accounts. It keeps job lists in memory for an hour, stores and logs no texts,
and is no open proxy: it asks only the services above, with requests it builds itself. Limits per caller and per day apply.

### Deploy on Render

1. In the [Render dashboard](https://dashboard.render.com): **New > Blueprint**, choose this repository. `render.yaml` describes the service (free plan).
2. Render asks for three values. All may stay empty; the app then works without that part:
   - `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`: free, from <https://developer.adzuna.com>.
   - `ANTHROPIC_API_KEY`: from <https://platform.claude.com>, **paid per use**. Set a spending limit there.
3. For the language model, copy `ACCESS_CODE` (made by Render) from the service's *Environment* page into the app's Settings.

Optional: `ASSISTANT_MODEL` (default `claude-opus-5-6`), `ASSISTANT_PER_DAY` (default 100 answers for everyone together).
A free service sleeps after 15 minutes without visitors; the next visit waits up to a minute.

**Let the GitHub page use the server too**: add a repository variable `SERVER_URL` with the Render address (Settings >
Secrets and variables > Actions > Variables) and run the *Pages* workflow again. `ALLOWED_ORIGINS` on the server must name
the page's site; `render.yaml` does that.

## Design

```
src/
  knowledge/   skills, titles, places, languages, industries + a fast term matcher
  cv/          file readers, sections, dates, profile and CV details
  jobs/        board and company adapters made by a factory, HTTP with timeout and retry, cache, search service, links
  match/       what a posting asks for, eligibility, scoring rules (one class per rule), scorer
  recommend/   what the own choices say, and the order that follows from it
  resume/      tailoring, templates, comparison, ATS estimate, Word and PDF writers
  letter/  interview/  tracker/  insights/  ai/    one topic each
  storage/     versioned key-value storage, migrations, IndexedDB tables
  app/         state (observer), one class of actions per topic, filters, documents, backup
  ui/          a view per page, shared components, a tiny DOM builder; styles/ by topic
```

- **Strategy**: scoring rules, filters and file readers are lists of interchangeable parts.
- **Adapter and factory**: a board is one class; the rest of the app sees only its jobs.
- **Observer**: views update what changed. Job cards are reused, so opened texts, focus and scroll position stay.
- **Dependency injection**: network, storage, database, clock and language model are passed in, so tests use fakes.
- No framework; the libraries load only when needed: `pdfjs-dist` reads PDFs, `pdf-lib` with `fontkit` writes them.
- `server/` uses only Node and Anthropic's SDK, and shares the adapters' HTTP client, retries and task texts with the page.

## Run it

```bash
npm ci
npm run dev            # http://localhost:5173
npm run build          # type check + production build in dist/
npm run preview        # serves dist/ on http://localhost:5180

npm run build:server   # the server, in dist-server/ (after npm run build)
npm start              # page and server on http://localhost:5190; keys come from environment variables

npm run check          # formatting, lint, types and unit tests with coverage, in parallel
npm run test:e2e       # builds, serves on :5180, runs Playwright
npm run test:live      # against the real boards; weekly in CI, not on pull requests
```

Node 22.13+ (CI uses 24). For the browser tests run `npx playwright install chromium firefox webkit` once.
`npm run fixtures` makes the PDF and Word test CVs again; `node scripts/screenshots.mjs` takes the pictures above.

**Deployment**: every push to `main` builds the app and publishes it to GitHub Pages (`.github/workflows/pages.yml`), then
checks that the published page is the new build. `dist/` uses relative paths, so any static web space will do.

## Tests

| Suite | Count | What |
|---|---:|---|
| Unit, integration, regression (Vitest) | 817 | reading CVs, every rule, eligibility, board adapters on recorded answers, search with failing and slow boards, filters, documents, exports, storage migration, backup, statistics, speed with 3,000 jobs, and the wrong matches once seen on the real boards |
| End-to-end (Playwright) | 113 | the paths above in Chromium, on a phone layout, and the main ones in Firefox and WebKit; accessibility (axe) in light and dark; nothing wider than the screen; no personal detail in any request |
| Live contract | 26 | each real board and company system still answers, allows browser calls and can be read |

The end-to-end tests answer the boards from `tests/fixtures/api` and fix the clock, so they need no internet and give the
same scores every run. Coverage of the code without the pages: 99% of lines, 89% of branches, the server included (CI fails below 85% lines, 75% branches). Test data
comes from builders (`tests/builders`), pages are behind page objects (`e2e/pages`).

## Known limits

- The open boards have mostly remote, German, British and Swedish jobs. Nursing, trades and similar CVs often find few
  postings; the app says so instead of filling the list with poor matches. Adzuna helps here, but gives only the beginning
  of each ad, so its jobs are scored on less.
- Reading is rule-based. An unusual layout may need corrections, which is what My Profile is for. Scanned PDFs cannot be read.
- Eligibility comes from the posting's words. It is a hint, not legal advice.
- Salaries are compared only in the same currency.
- PDFs: all European alphabets (Latin, Greek, Cyrillic) and Vietnamese. For Hindi, Arabic, Chinese and others use Word or
  print: the PDF library cannot shape their letters, and the app says so.
- LinkedIn and Indeed forbid programs to collect their jobs, so they stay links. Company systems other than the seven named
  cannot be searched.

## Feedback

Tried it with your CV and something was wrong or missing? [Open an issue](https://github.com/niranjankagri/cv-job-search-engine/issues/new/choose):
a wrong score (with the link to the posting), a CV that was read wrongly, a missing job board, field or country. Issues are
public, so please do not attach your CV.

## Troubleshooting

| What you see | What helps |
|---|---|
| "... did not answer. Its jobs are from ..." | The board failed, and these are its last answers. Try again later |
| "... could not be reached" | The board is down or limits requests. "Try these boards again" asks only those |
| No jobs, or very few | Add a role in My Profile, lower the minimum score, look at the active filters, or use the links to other sites |
| "Choose your CV again" | The CV's text is not kept by default. Settings: "Also keep the text of my CV, resumes and letters" |
| Nothing is remembered | Private windows and blocked site data. The app then works until the page is closed; use a backup |
| Port 5180 is in use | Stop the other preview: the browser tests start their own |

The sample CVs in `public/samples` are fictional. MIT licence; the Noto fonts in `public/fonts` have their own (SIL OFL 1.1).
