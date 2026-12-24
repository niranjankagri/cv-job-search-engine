/**
 * One ranked job: how well it fits and whether the person can take it (two different questions), the facts, why it
 * scored that way, which skills match and which are missing, and what to do with it. Applying always happens on the
 * original page.
 */
import { sourceInfo } from '../../jobs/source-factory';
import { safeUrl } from '../../jobs/valid-job';
import { isAlternative, unitLabel } from '../../match/coverage';
import { EXPERIENCE_LABEL } from '../../match/indicators';
import { ELIGIBILITY_LABEL } from '../../match/eligibility';
import { describeScope } from '../../match/work-location';
import { FEEDBACK, type FeedbackKind } from '../../recommend/feedback';
import type { StatementStatus } from '../../match/statements';
import type { Coverage, Reason, RuleResult, ScoredJob } from '../../model/types';
import {
  APPLICATION_STATUSES,
  earlierApplications,
  STATUS_LABEL,
  type Application,
  type Applications,
  type ApplicationStatus,
} from '../../tracker/application';
import { dateText, h, timeAgo, type Child } from '../dom';
import { button, select } from './forms';
import { actionMenu } from './menu';

const VERDICT: Readonly<Record<ScoredJob['verdict'], string>> = {
  strong: 'Strong match',
  good: 'Good match',
  partial: 'Partial match',
  weak: 'Weak match',
};

const ICON: Readonly<Record<Reason['kind'], string>> = { plus: '+', minus: '−', warning: '!', info: '·' };

const RULE_LABEL: Readonly<Record<string, string>> = {
  skills: 'Skills',
  title: 'Role',
  duties: 'Responsibilities',
  level: 'Experience and level',
  place: 'Location',
  age: 'Freshness',
  background: 'Industry and leadership',
  salary: 'Salary',
  language: 'Languages',
};

const CONFIDENCE_LABEL = { high: 'High', medium: 'Medium', low: 'Low' } as const;

const STATEMENT: Readonly<Record<Exclude<StatementStatus, 'unknown'>, string>> = {
  available: 'offered',
  unavailable: 'not offered',
  conflicting: 'unclear, ask',
};

const DAY = 86_400_000;
/** How much the age of a posting matters: the first days count most, after a month many are filled. */
function freshness(postedAt: string | undefined, now: Date): HTMLElement {
  if (!postedAt) return badge('Date not given');
  const days = (now.getTime() - Date.parse(postedAt)) / DAY;
  return badge(
    `Posted ${timeAgo(postedAt, now)}`,
    days <= 3 ? 'recent' : days > 30 ? 'old' : '',
    dateText(postedAt.slice(0, 10)),
  );
}

/** Some postings list fifty countries. */
const shorten = (text: string): string => (text.length > 70 ? `${text.slice(0, 67).trimEnd()}...` : text);

export interface JobActions {
  readonly onSave: () => void;
  readonly onResume: () => void;
  readonly onLetter: () => void;
  readonly onDismiss: () => void;
  readonly onCompare: () => void;
  readonly onFeedback: (kind: FeedbackKind) => void;
  readonly onStatus: (status: ApplicationStatus) => void;
}

export interface JobCardOptions {
  readonly result: ScoredJob;
  readonly saved: boolean;
  readonly dismissed: boolean;
  readonly compared: boolean;
  readonly isNew: boolean;
  readonly feedback?: FeedbackKind | undefined;
  readonly applications: Applications;
  readonly compact: boolean;
  readonly showLogo: boolean;
  readonly now: Date;
  /** What was open before the card was built again. */
  readonly open?: ReadonlySet<string>;
  readonly actions: JobActions;
  /** Optional help with this part from a language model, when the user switched it on. */
  readonly help?: (part: 'why' | 'text') => Child;
}

function logo(url: string | undefined, company: string): HTMLElement {
  const letter = h('span', { class: 'company-logo', 'aria-hidden': 'true' }, company.trim().charAt(0) || '?');
  if (!url || !safeUrl(url)) return letter;
  const image = h('img', { src: url, alt: '', loading: 'lazy', width: 40, height: 40, class: 'company-logo' });
  // Not every board's pictures may be shown here: the letter takes over.
  image.addEventListener('error', () => image.replaceWith(letter));
  return image;
}

const badge = (text: string, css = '', title?: string): HTMLElement =>
  h('span', { class: `badge ${css}`, title }, text);

function badges({ result, isNew, applications, now }: JobCardOptions): Child[] {
  const { eligibility, features } = result;
  const { visa, relocation, arrangement } = features;
  return [
    isNew ? badge('New', 'new') : null,
    badge(shorten(describeScope(eligibility.scope, features)), '', arrangement.evidence),
    visa.status !== 'unknown' ? badge(`Visa ${STATEMENT[visa.status]}`, visa.status, visa.evidence[0]) : null,
    relocation.status !== 'unknown'
      ? badge(`Relocation help ${STATEMENT[relocation.status]}`, relocation.status, relocation.evidence[0])
      : null,
    // For a job in another country silence matters, so it is said.
    eligibility.abroad && visa.status === 'unknown' ? badge('Visa: not mentioned') : null,
    freshness(result.job.postedAt, now),
    applications[result.job.id] ? badge(STATUS_LABEL[applications[result.job.id]!.status], 'status-badge') : null,
  ];
}

/** What the job requires and the person has, at a glance. */
function coverageLine({ mandatory: { have, total } }: ScoredJob): HTMLElement | null {
  if (total === 0) return null;
  const bar = h('span', { class: 'bar', 'aria-hidden': 'true' });
  bar.style.setProperty('--size', `${(100 * have) / total}%`);
  return h(
    'p',
    { class: `required${have === total ? ' full' : have * 2 < total ? ' few' : ''}`, 'data-testid': 'required-skills' },
    h('strong', {}, `Required skills: ${have} of ${total}`),
    h('span', { class: 'bar-track' }, bar),
  );
}

function skillRow(
  label: string,
  css: string,
  title: string,
  skills: readonly string[],
  max: number,
): HTMLElement | null {
  if (skills.length === 0) return null;
  return h(
    'div',
    { class: 'skill-lists' },
    h('span', { class: 'skill-label' }, label),
    skills.slice(0, max).map((skill) => h('span', { class: `tag ${css}`, title }, skill)),
    skills.length > max ? h('span', { class: 'hint' }, `and ${skills.length - max} more`) : null,
  );
}

function skills({ missingMandatory, matchedSkills, missingSkills }: ScoredJob): Child[] {
  const others = missingSkills.filter((skill) => !missingMandatory.includes(skill));
  return [
    skillRow('You have', 'have', 'In your profile', matchedSkills, 10),
    skillRow('Missing, required', 'lack', 'Required, and not in your profile', missingMandatory, 8),
    skillRow('Missing, not required', 'lack optional', 'Named in the posting, not required', others, 6),
  ];
}

const percent = ({ have, total }: Coverage): string =>
  total === 0 ? 'none named' : `${have} of ${total} (${Math.round((100 * have) / total)}%)`;

function breakdown(result: ScoredJob): HTMLElement {
  const { indicators } = result;
  const { confidence } = indicators;
  const row = (name: string, value: Child, note = ''): HTMLElement =>
    h('tr', {}, h('th', { scope: 'row' }, name), h('td', {}, value), h('td', {}, note));
  const points = (rule: RuleResult): string =>
    rule.notRated ? 'not rated' : rule.max > 0 ? `${Math.round((100 * rule.points) / rule.max)}%` : `${rule.points}`;
  const rated = result.breakdown.filter((r) => r.rule in RULE_LABEL && (r.max > 0 || r.points !== 0));
  const unnecessary = result.features.requirements.filter((r) => r.necessity === 'unnecessary');
  const evidence = [
    ...result.requirements
      .filter(({ unit }) => unit.evidence && (unit.necessity !== 'mentioned' || isAlternative(unit)))
      .map(({ unit, met }) => ({ ...unit, name: unitLabel(unit), note: met ? ', you have it' : '' })),
    ...unnecessary.map((r) => ({ ...r, note: '' })),
  ]
    .slice(0, 10)
    .map((r) => h('li', {}, h('strong', {}, `${r.name} (${r.necessity}${r.note}): `), `"${r.evidence}"`));
  return h(
    'div',
    {},
    h(
      'table',
      { class: 'breakdown' },
      h('caption', { class: 'visually-hidden' }, 'How the score is made up'),
      h(
        'tbody',
        {},
        row('Overall', `${result.score}%`),
        row('Professional match', `${indicators.professional}%`, 'Skills, role, responsibilities and industry'),
        row('Required skills', percent(result.mandatory)),
        row('Optional skills', percent(result.preferred)),
        row('Experience', EXPERIENCE_LABEL[indicators.experience]),
        row('Eligibility', ELIGIBILITY_LABEL[result.eligibility.status]),
        row(
          'Data confidence',
          CONFIDENCE_LABEL[confidence.level],
          confidence.missing.length
            ? `The posting does not give ${confidence.missing.join(', ')}`
            : 'All the key facts',
        ),
        rated.map((rule) => row(RULE_LABEL[rule.rule] ?? rule.rule, points(rule), rule.reasons[0]?.text)),
      ),
    ),
    h('h4', {}, 'Can you take it?'),
    h('p', {}, ELIGIBILITY_LABEL[result.eligibility.status]),
    h(
      'ul',
      {},
      (result.eligibility.issues.length ? result.eligibility.issues : [result.eligibility.basis]).map((item) =>
        h('li', {}, item.text, item.evidence ? h('q', {}, item.evidence) : null),
      ),
    ),
    evidence.length ? [h('h4', {}, 'What the posting says'), h('ul', {}, evidence)] : null,
  );
}

/** A part that opens on demand. Its content is made on the first opening: long lists stay light. */
function foldable(id: string, title: string, open: ReadonlySet<string> | undefined, fill: () => Child): HTMLElement {
  const body = h('div', {});
  const build = () => {
    if (body.childNodes.length > 0) return;
    const content = fill();
    if (content instanceof Node) body.append(content);
  };
  const details = h('details', { 'data-part': id, ontoggle: build }, h('summary', {}, title), body);
  if (open?.has(id)) {
    build();
    details.open = true;
  }
  return details;
}

const statusOptions = APPLICATION_STATUSES.map((status) => [status, STATUS_LABEL[status]] as const);

export function statusSelect(
  id: string,
  title: string,
  application: Application | undefined,
  onChange: (status: ApplicationStatus) => void,
): HTMLElement {
  return select(
    id,
    application ? statusOptions : [['', 'Track application ...'], ...statusOptions.slice(1)],
    application?.status ?? '',
    (value) => value && onChange(value as ApplicationStatus),
    `Application status of ${title}`,
  );
}

export function jobCard(options: JobCardOptions): HTMLElement {
  const { result, saved, dismissed, compared, applications, compact, showLogo, open, actions, help } = options;
  const { job, eligibility } = result;
  // What stands in the way is always shown; the other reasons are for the detailed card.
  const warnings = result.reasons.filter((r) => r.kind === 'warning');
  const reasons = compact
    ? warnings.slice(0, 2)
    : [...warnings, ...result.reasons.filter((r) => r.kind !== 'warning').slice(0, 3)];
  const application = applications[job.id];
  const facts = [
    job.company,
    shorten(job.location),
    job.jobType,
    job.salary ?? 'Salary not given',
    job.expiresAt ? `closes ${dateText(job.expiresAt.slice(0, 10))}` : '',
  ].filter(Boolean);
  const ring = h('span', { class: 'ring' }, h('span', { class: 'number' }, result.score));
  // Set through the style object: the page's security policy forbids style attributes.
  ring.style.setProperty('--score', String(result.score));
  const earlier = application ? [] : earlierApplications(applications, job);
  const url = safeUrl(job.url);
  const title = `${job.title}`;

  return h(
    'article',
    {
      class: `job ${result.verdict}${result.blocked ? ' blocked' : ''}${compact ? ' compact' : ''}${options.isNew ? ' is-new' : ''}`,
      'data-testid': 'job',
      'data-job-id': job.id,
    },
    h(
      'div',
      { class: 'standing' },
      h(
        'div',
        { class: 'score', role: 'img', 'aria-label': `Score ${result.score} of 100, ${VERDICT[result.verdict]}` },
        ring,
        h('span', { class: 'verdict' }, VERDICT[result.verdict]),
      ),
      badge(
        ELIGIBILITY_LABEL[eligibility.status],
        `eligibility ${eligibility.status}`,
        eligibility.issues.map((issue) => issue.text).join('\n') || eligibility.basis.text,
      ),
    ),
    h(
      'div',
      { class: 'body' },
      h(
        'div',
        { class: 'job-head' },
        showLogo ? logo(job.logo, job.company) : null,
        h(
          'div',
          {},
          h('h3', {}, url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, title) : title),
          h('p', { class: 'facts' }, facts.join(' · ')),
        ),
      ),
      h('p', { class: 'badges' }, badges(options)),
      earlier.length
        ? h(
            'p',
            { class: 'notice', 'data-testid': 'duplicate-warning' },
            `You already applied to ${job.company}: ${earlier
              .slice(0, 2)
              .map((a) => `${a.job.title}${a.appliedOn ? ` (${dateText(a.appliedOn)})` : ''}`)
              .join(', ')}.`,
          )
        : null,
      coverageLine(result),
      reasons.length
        ? h(
            'ul',
            { class: 'reasons' },
            reasons.map((r) =>
              h('li', { class: r.kind }, h('span', { 'aria-hidden': 'true', class: 'icon' }, ICON[r.kind]), r.text),
            ),
          )
        : null,
      result.preference
        ? h(
            'p',
            { class: 'preference', 'data-testid': 'preference' },
            h('strong', {}, `Ranked ${result.preference.points > 0 ? 'higher' : 'lower'} by your choices: `),
            result.preference.reasons.slice(0, 2).join('; '),
          )
        : null,
      compact ? null : skills(result),
      h(
        'div',
        { class: 'job-more' },
        foldable('why', 'Why this score', open, () => h('div', {}, breakdown(result), help?.('why'))),
        job.description
          ? foldable('text', 'Job description', open, () =>
              h('div', {}, h('div', { class: 'description' }, job.description), help?.('text')),
            )
          : null,
        job.alternates?.length
          ? h(
              'p',
              { class: 'hint' },
              'Also on ',
              job.alternates
                .filter((link) => safeUrl(link.url))
                .flatMap((link, i) => [
                  i ? ', ' : '',
                  h(
                    'a',
                    { href: link.url, target: '_blank', rel: 'noopener noreferrer' },
                    sourceInfo(link.source).name,
                  ),
                ]),
            )
          : null,
      ),
      h(
        'div',
        { class: 'job-actions' },
        url
          ? h(
              'a',
              { class: 'button primary', href: url, target: '_blank', rel: 'noopener noreferrer' },
              `View on ${sourceInfo(job.source).name}`,
            )
          : null,
        // Asked for by Adzuna's terms: its name with a link on every ad, at least 116 x 23 pixels.
        job.source === 'adzuna'
          ? h(
              'a',
              { class: 'adzuna', href: 'https://www.adzuna.com', target: '_blank', rel: 'noopener noreferrer' },
              'Jobs by Adzuna',
            )
          : null,
        button(saved ? 'Saved ✓' : 'Save', actions.onSave, { 'aria-pressed': saved ? 'true' : 'false' }),
        button('Create resume', actions.onResume, { 'aria-label': `Create resume for ${job.title}` }),
        button(compared ? 'Comparing ✓' : 'Compare', actions.onCompare, {
          'aria-pressed': compared ? 'true' : 'false',
          'aria-label': `Compare ${job.title} at ${job.company}`,
        }),
        statusSelect(`status-${job.id}`, job.title, application, actions.onStatus),
        actionMenu('More', `More actions for ${job.title}`, `more-${job.id}`, [
          button('Write cover letter', actions.onLetter, { 'aria-label': `Write cover letter for ${job.title}` }),
          button(dismissed ? 'Bring back' : 'Not interested', actions.onDismiss, {
            'aria-label': dismissed ? `Bring back ${job.title}` : `Not interested in ${job.title}`,
          }),
          ...(Object.entries(FEEDBACK) as [FeedbackKind, string][]).map(([kind, label], i) =>
            button(label, () => actions.onFeedback(kind), {
              css: i === 0 ? 'first-feedback' : 'feedback',
              'aria-pressed': options.feedback === kind ? 'true' : 'false',
              'data-feedback': kind,
            }),
          ),
        ]),
      ),
    ),
  );
}
