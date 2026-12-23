/** Interview Preparation: likely questions for one job, structure for the answers, and the user's own notes. */
import type { AppState } from '../../app/store';
import { prepareInterview, STAR, type Question } from '../../interview/preparation';
import { assistantBox } from '../components/assistant-box';
import { emptyState } from '../components/empty';
import { areaField, button, checkbox, selectField } from '../components/forms';
import { targetOf } from '../../app/actions/resume-actions';
import type { JobTarget } from '../../resume/requirement';
import { printAs } from '../download';
import { h } from '../dom';
import { changed, type ViewFactory } from '../view';

const GENERAL: JobTarget = { title: '', company: '', text: '' };

/** The jobs worth preparing for: applications first, then saved jobs, and the one the page was opened with. */
function choices(state: AppState): Map<string, { label: string; target: JobTarget }> {
  const map = new Map([['general', { label: 'My role in general', target: GENERAL }]]);
  const jobs = [...Object.values(state.applications).map((a) => a.job), ...Object.values(state.saved)];
  for (const job of jobs) {
    if (!map.has(job.id)) map.set(job.id, { label: `${job.title}, ${job.company}`, target: targetOf(job) });
  }
  const { interview } = state;
  if (interview && !map.has(interview.key)) {
    map.set(interview.key, {
      label: [interview.target.title, interview.target.company].filter(Boolean).join(', ') || 'This job',
      target: interview.target,
    });
  }
  return map;
}

const question = ({ text, tip, fromYourCv }: Question): HTMLElement =>
  h(
    'li',
    {},
    h('strong', {}, text),
    tip ? h('p', { class: 'hint' }, tip) : null,
    fromYourCv ? h('p', { class: 'own-line' }, 'From your CV: ', h('q', {}, fromYourCv)) : null,
  );

export const interviewView: ViewFactory = ({ controller, now }) => {
  const state = controller.store.get();
  const { profile, cvText, interviewNotes, interview } = state;
  const frame = (...children: (Node | null)[]) => ({
    element: h(
      'section',
      { class: 'step', 'aria-labelledby': 'interview-heading', 'data-testid': 'interview-step' },
      h('h2', { id: 'interview-heading' }, 'Interview preparation'),
      ...children,
    ),
    update: (next: AppState, before: AppState) =>
      !changed(next, before, 'interview', 'profile', 'cvText', 'assistantReady'),
  });
  if (!profile) {
    return frame(
      emptyState(
        'Your CV comes first',
        'Questions are made from the job and from your own experience.',
        button('Choose your CV', () => controller.goTo('cv'), { css: 'primary' }),
      ),
    );
  }

  const options = choices(state);
  // Nothing chosen yet: the next interview, when there is one.
  const next = Object.values(state.applications).find((a) => a.status === 'interview-scheduled');
  const key = interview?.key ?? next?.id ?? 'general';
  const target = interview?.target ?? options.get(key)?.target ?? GENERAL;
  const { groups, toAsk, checklist } = prepareInterview(profile, target, cvText, now());
  const notes = interviewNotes[key] ?? { notes: '', done: [] };
  let done = [...notes.done];

  return frame(
    h(
      'p',
      { class: 'lead' },
      'Likely questions, made from the posting and your own jobs. The answers are yours: you get a structure, never an invented story.',
    ),
    h(
      'div',
      { class: 'toolbar no-print' },
      selectField(
        'interview-job',
        'Prepare for',
        [...options].map(([id, { label }]) => [id, label] as const),
        key,
        (id) => controller.letters.prepareInterview(options.get(id)?.target ?? GENERAL, id),
        'Saved jobs and applications are in this list.',
      ),
      button('Print', () => printAs('Interview preparation')),
    ),
    cvText ? null : h('p', { class: 'notice' }, 'Choose your CV again to see which line of it fits a question.'),
    h(
      'div',
      { class: 'interview-layout' },
      h(
        'div',
        {},
        groups.map((group) =>
          h(
            'section',
            { 'aria-label': group.title, 'data-testid': `questions-${group.id}` },
            h('h3', {}, group.title),
            h('ol', { class: 'questions' }, group.questions.map(question)),
          ),
        ),
        assistantBox(
          controller,
          'interview-questions',
          'Suggest more questions',
          () => `${target.title || profile.titles[0]}\n${target.text}`,
        ),
      ),
      h(
        'aside',
        { 'aria-label': 'Structure, checklist and notes' },
        h(
          'section',
          { class: 'panel' },
          h('h3', {}, 'How to tell a story: STAR'),
          h(
            'dl',
            {},
            STAR.flatMap(([name, text]) => [h('dt', {}, name), h('dd', {}, text)]),
          ),
        ),
        h(
          'section',
          { class: 'panel' },
          h('h3', {}, 'Questions you can ask'),
          h(
            'ul',
            {},
            toAsk.map((text) => h('li', {}, text)),
          ),
        ),
        h(
          'section',
          { class: 'panel', 'data-testid': 'checklist' },
          h('h3', {}, 'Checklist'),
          checklist.map(({ id, text }) =>
            checkbox(`check-${id}`, text, done.includes(id), (on) => {
              done = on ? [...done, id] : done.filter((other) => other !== id);
              controller.letters.setInterviewNotes(key, { done });
            }),
          ),
        ),
        h(
          'section',
          { class: 'panel' },
          areaField(
            'interview-notes',
            'Your notes',
            notes.notes,
            (text) => controller.letters.setInterviewNotes(key, { notes: text }),
            {
              rows: 8,
              hint: 'Kept in this browser, for each job apart.',
            },
          ),
        ),
      ),
    ),
  );
};
