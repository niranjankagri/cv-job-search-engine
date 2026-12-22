/**
 * One ranked job: score and verdict, the facts, why it scored that way, which skills match and which are missing,
 * and a link to the original posting (applications always go to the board's own page).
 */
import { sourceInfo } from '../../jobs/source-factory';
import type { Reason, ScoredJob } from '../../model/types';
import { h, timeAgo } from '../dom';

const VERDICT: Readonly<Record<ScoredJob['verdict'], string>> = {
  strong: 'Strong match',
  good: 'Good match',
  partial: 'Partial match',
  weak: 'Weak match',
};

const ICON: Readonly<Record<Reason['kind'], string>> = { plus: '+', minus: '−', warning: '!', info: '·' };

export interface JobActions {
  readonly onSave: () => void;
  readonly onResume: () => void;
}

export function jobCard(result: ScoredJob, saved: boolean, now: Date, { onSave, onResume }: JobActions): HTMLElement {
  const { job } = result;
  const source = sourceInfo(job.source);
  const facts = [
    job.company,
    job.location || (job.remote ? 'Remote' : ''),
    job.remote && job.location && !/remote/i.test(job.location) ? 'Remote' : '',
    job.jobType,
    job.salary,
    timeAgo(job.postedAt, now),
  ].filter(Boolean);

  return h(
    'article',
    { class: `job ${result.verdict}${result.blocked ? ' blocked' : ''}`, 'data-testid': 'job', 'data-job-id': job.id },
    h(
      'div',
      { class: 'score', 'aria-label': `Score ${result.score} of 100, ${VERDICT[result.verdict]}` },
      h('span', { class: 'number' }, result.score),
      h('span', { class: 'verdict' }, result.blocked ? 'Not open to you' : VERDICT[result.verdict]),
    ),
    h(
      'div',
      { class: 'body' },
      h('h3', {}, h('a', { href: job.url, target: '_blank', rel: 'noopener noreferrer' }, job.title)),
      h('p', { class: 'facts' }, facts.join(' · ')),
      h(
        'ul',
        { class: 'reasons' },
        result.reasons.slice(0, 6).map((r) => h('li', { class: r.kind }, h('span', { 'aria-hidden': 'true', class: 'icon' }, ICON[r.kind]), r.text)),
      ),
      result.matchedSkills.length || result.missingSkills.length
        ? h(
            'div',
            { class: 'skill-lists' },
            result.matchedSkills.slice(0, 10).map((s) => h('span', { class: 'tag have', title: 'In your profile' }, s)),
            result.missingSkills.slice(0, 6).map((s) => h('span', { class: 'tag lack', title: 'Not in your profile' }, s)),
          )
        : null,
      h(
        'div',
        { class: 'job-actions' },
        h('a', { class: 'button primary', href: job.url, target: '_blank', rel: 'noopener noreferrer' }, `View on ${source.name}`),
        h(
          'button',
          { type: 'button', class: 'secondary', 'aria-pressed': saved ? 'true' : 'false', onclick: onSave },
          saved ? 'Saved ✓' : 'Save',
        ),
        h(
          'button',
          { type: 'button', class: 'secondary', 'aria-label': `Create resume for ${job.title}`, onclick: onResume },
          'Create resume',
        ),
      ),
    ),
  );
}
