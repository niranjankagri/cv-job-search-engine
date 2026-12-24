/**
 * Resume Builder: a resume written for one job, or the master resume with everything. The editor on the left; on the
 * right what the job asks for against what the resume shows, an estimate for tracking systems, the changes against
 * the CV, and the resume as it will be printed. Only the right side is rebuilt while the user types (renderSide), so
 * the cursor stays where it is.
 */
import type { Controller } from '../../app/controller';
import type { ResumeDraft } from '../../app/store';
import { atsReport } from '../../resume/ats';
import { resumeBlocks } from '../../resume/blocks';
import { compareResumes, type LineChange } from '../../resume/compare';
import { matchReport, type AskedSkill, type MatchedSkill } from '../../resume/requirement';
import { skillOverview } from '../../resume/skill-overview';
import { linesToText, resumeFileName, resumeToText, type Resume } from '../../resume/resume';
import { TEMPLATES, type TemplateId } from '../../resume/templates';
import { assistantBox } from '../components/assistant-box';
import { promptDialog } from '../components/dialog';
import { documentPanel, versionsOf } from '../components/document-panel';
import { button, selectField } from '../components/forms';
import { paper } from '../components/paper';
import { dateText, h, jobName, mount } from '../dom';
import { exportButtons } from '../export';
import { changed, type ViewFactory } from '../view';

function targetForm(controller: Controller, draft: ResumeDraft | undefined): HTMLElement {
  const title = h('input', {
    id: 'target-title',
    type: 'text',
    value: draft?.target.title ?? '',
    placeholder: 'Empty: read from the description',
  });
  const text = h('textarea', {
    id: 'target-text',
    rows: 8,
    placeholder: 'Paste the job description or its requirements here',
  });
  text.value = draft?.target.text ?? '';
  const form = h(
    'div',
    {},
    h('div', { class: 'field' }, h('label', { for: 'target-title' }, 'Job title'), title),
    h('div', { class: 'field' }, h('label', { for: 'target-text' }, 'What the job asks for'), text),
    h(
      'button',
      {
        type: 'button',
        class: 'primary',
        'data-testid': 'build-resume',
        onclick: () => {
          // A changed title is another job: the company of the old one no longer applies.
          const company = title.value === draft?.target.title ? draft.target.company : '';
          controller.createResume({ title: title.value.trim(), company, text: text.value });
        },
      },
      draft ? 'Build again from this description' : 'Create resume',
    ),
    draft ? h('p', { class: 'hint' }, 'Edits you made below are kept as a saved version.') : null,
  );
  if (!draft) return form;
  return h('details', { class: 'no-print' }, h('summary', {}, 'Job description, or use another job'), form);
}

function skillGroup(heading: string, hint: string, items: Node[]): HTMLElement | null {
  if (items.length === 0) return null;
  return h(
    'div',
    { class: 'match-list' },
    h('h4', {}, heading),
    h('p', { class: 'hint' }, hint),
    h('div', { class: 'skill-lists' }, items),
  );
}

const matchTag = (skill: MatchedSkill, css: string): HTMLElement =>
  h('span', { class: `tag ${css}` }, skill.yourWord ? `${skill.label} (yours: ${skill.yourWord})` : skill.label);

function matchPanel(controller: Controller, draft: ResumeDraft): HTMLElement {
  const report = matchReport(draft.requirement, draft.resume);
  const overview = skillOverview(draft.requirement, draft.resume);
  const { have: met, total: required } = overview.mandatory;
  const total = draft.requirement.skills.length;
  const have = report.proven.length + report.listedOnly.length;
  const years = draft.requirement.years;
  const yours = controller.store.get().profile?.yearsOfExperience ?? 0;
  const confirm = (skill: AskedSkill) => () => {
    controller.confirmSkill(skill);
    // The pressed button is gone now; keep keyboard users at this panel.
    document.getElementById('match-heading')?.focus();
  };
  const missing = (heading: string, belongs: (skill: AskedSkill) => boolean) =>
    skillGroup(
      heading,
      'Never added for you. Press one only if you really have it.',
      report.missing
        .filter(belongs)
        .map((s) =>
          h(
            'button',
            { type: 'button', class: 'tag lack', 'aria-label': `I have ${s.label}: add it`, onclick: confirm(s) },
            `+ ${s.label}`,
          ),
        ),
    );
  return h(
    'section',
    { class: 'no-print', 'aria-labelledby': 'match-heading', 'data-testid': 'match' },
    h(
      'h3',
      { id: 'match-heading', tabindex: '-1' },
      total ? `Shows ${have} of the ${total} skills the job names` : 'No known skills in this description',
    ),
    total
      ? null
      : h('p', { class: 'hint' }, 'Check that the whole description is there. The resume keeps the order of your CV.'),
    required > 0
      ? h(
          'div',
          { class: 'coverage', 'data-testid': 'required-coverage' },
          h('strong', {}, `Required skills: ${met} of ${required} (${Math.round((100 * met) / required)}%)`),
          meterBar(met / required),
          overview.mandatoryMissing.length
            ? h('p', {}, `Required and missing: ${overview.mandatoryMissing.join(', ')}`)
            : h('p', {}, 'Everything the job requires is on your resume.'),
        )
      : null,
    years && yours < years
      ? h('p', { class: 'notice' }, `The job asks for ${years} years of experience; your CV shows ${yours}.`)
      : null,
    skillGroup(
      'Shown in your experience',
      'The strongest proof.',
      report.proven.map((s) => matchTag(s, 'have')),
    ),
    skillGroup(
      'Listed, but not in any job',
      'If you used it at work, say where in a bullet.',
      report.listedOnly.map((s) => matchTag(s, 'listed')),
    ),
    skillGroup(
      'Covered by an alternative',
      'The job accepts one or the other, so nothing is missing here.',
      overview.alternatives.map(({ asked, have: own }) => h('span', { class: 'tag have' }, `${asked}: ${own}`)),
    ),
    missing('Required, not in your CV', (s) => draft.requirement.necessity[s.name] === 'mandatory'),
    missing('Not required, not in your CV', (s) => draft.requirement.necessity[s.name] !== 'mandatory'),
  );
}
function meterBar(share: number): HTMLElement {
  const meter = h('span', { class: 'bar', 'aria-hidden': 'true' });
  meter.style.setProperty('--size', `${100 * share}%`);
  return h('span', { class: 'bar-track' }, meter);
}

const SCORE_WORD = (share: number): string => (share >= 0.8 ? 'good' : share >= 0.5 ? 'fair' : 'weak');

function atsPanel(draft: ResumeDraft, now: Date, before: number | undefined): HTMLElement {
  const report = atsReport(draft.resume, draft.requirement, draft.target, now);
  const list = (css: string, items: readonly string[]) => items.map((text) => h('li', { class: css }, text));
  return h(
    'div',
    {},
    h(
      'p',
      {},
      h('strong', { 'data-testid': 'ats-score' }, `${report.score} of 100`),
      before === undefined || before === report.score ? '' : ` (your CV before tailoring: ${before})`,
    ),
    h(
      'p',
      { class: 'hint' },
      'An estimate from what such systems are known to look at. Each one works differently, so it promises nothing.',
    ),
    h(
      'ul',
      { class: 'ats' },
      report.categories.map((c) => {
        return h(
          'li',
          {},
          h(
            'div',
            { class: 'ats-head' },
            h('span', {}, c.label),
            meterBar(c.score),
            h('span', { class: 'hint' }, `${Math.round(100 * c.score)}% ${SCORE_WORD(c.score)}`),
          ),
          c.improve.length + c.good.length ? h('ul', {}, list('improve', c.improve), list('good', c.good)) : null,
        );
      }),
    ),
    h('h4', {}, 'The skills in detail'),
    h(
      'dl',
      { class: 'skill-overview', 'data-testid': 'skill-overview' },
      (
        [
          ['Required, on your resume', report.skills.mandatoryMet],
          ['Required, missing', report.skills.mandatoryMissing],
          ['Optional, on your resume', report.skills.optionalMet],
          ['Optional, missing', report.skills.optionalMissing],
          ['Met by an alternative', report.skills.alternatives.map((a) => `${a.asked} (${a.have})`)],
          ['Shown in your work', report.skills.proven],
          ['Only in your list of skills', report.skills.listedOnly],
        ] as const
      ).flatMap(([name, items]) => [h('dt', {}, name), h('dd', {}, items.join(', ') || 'None')]),
    ),
  );
}

const CHANGE_LABEL: Readonly<Record<LineChange, string>> = {
  same: '',
  moved: 'moved',
  changed: 'changed',
  added: 'added',
};

/** Against the CV, or against any version the user saved. */
function comparePanel(controller: Controller, draft: ResumeDraft): HTMLElement {
  const versions = versionsOf(controller.store.get(), 'resume').flatMap((d) => (d.kind === 'resume' ? [d] : []));
  const body = h('div', {});
  const show = (id: string) =>
    mount(body, changesPanel(versions.find((d) => d.id === id)?.resume ?? draft.original, draft.resume));
  show('');
  return h(
    'div',
    {},
    versions.length
      ? selectField(
          'compare-with',
          'Compare with',
          [
            ['', 'My CV before tailoring'],
            ...versions.map((d) => [d.id, `${d.name}, ${dateText(d.savedAt)}`] as const),
          ],
          '',
          show,
        )
      : null,
    body,
  );
}

const changesPanel = (before: Resume, now: Resume): HTMLElement =>
  h(
    'div',
    { 'data-testid': 'comparison' },
    compareResumes(before, now).flatMap((section) => [
      h('h4', {}, section.heading),
      h(
        'ul',
        { class: 'compare' },
        section.lines.map((line) =>
          h(
            'li',
            { class: line.change },
            line.change === 'same' ? null : h('span', { class: 'tag' }, CHANGE_LABEL[line.change]),
            ` ${line.text}`,
          ),
        ),
        section.removed.map((text) =>
          h('li', { class: 'removed' }, h('span', { class: 'tag' }, 'left out'), ' ', h('del', {}, text)),
        ),
      ),
    ]),
  );

/** The side that follows the text: rebuilt from the draft while the user types, with what was open kept open. */
function renderSide(side: HTMLElement, controller: Controller, now: Date): void {
  const draft = controller.store.get().resume;
  if (!draft) return;
  const open = new Set([...side.querySelectorAll<HTMLElement>('details[open]')].map((d) => d.dataset.testid));
  const part = (id: string, title: string, content: () => HTMLElement) => {
    const body = h('div', {});
    const details = h('details', { class: 'panel no-print', 'data-testid': id }, h('summary', {}, title), body);
    const fill = () => {
      if (details.open && !body.firstChild) body.append(content());
    };
    details.addEventListener('toggle', fill);
    details.open = open.has(id);
    fill();
    return details;
  };
  const { requirement, target, original } = draft;
  const hasJob = !!(target.title || target.text);
  mount(
    side,
    hasJob ? matchPanel(controller, draft) : null,
    part('ats', 'Check for applicant tracking systems', () =>
      atsPanel(draft, now, atsReport(original, requirement, target, now).score),
    ),
    part('compare', 'Compare with your CV or another version', () => comparePanel(controller, draft)),
    paper(resumeBlocks(draft.resume), draft.template, 'Resume preview'),
  );
}

function editor(controller: Controller, draft: ResumeDraft): HTMLElement {
  const { resume } = draft;
  const value = (e: Event) => (e.target as HTMLInputElement | HTMLTextAreaElement).value;
  const area = (id: string, label: string, text: string, oninput: (e: Event) => void) => {
    // Rows by content, a wrapped line counted as two or more, so most sections show without scrolling.
    const rows = text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 55)), 0);
    const box = h('textarea', { id, rows: Math.min(18, rows + 1), oninput });
    box.value = text;
    return h('div', { class: 'field' }, h('label', { for: id }, label), box);
  };
  const input = (id: string, label: string, text: string, oninput: (e: Event) => void) =>
    h(
      'div',
      { class: 'field' },
      h('label', { for: id }, label),
      h('input', { id, type: 'text', value: text, oninput }),
    );

  return h(
    'section',
    { class: 'no-print', 'aria-labelledby': 'edit-heading', 'data-testid': 'resume-editor' },
    h('h3', { id: 'edit-heading' }, 'Edit'),
    h('p', { class: 'hint' }, 'Lines that start with "- " are bullets. Hide a section to leave it out.'),
    input('resume-name', 'Name', resume.name, (e) => controller.editResume({ name: value(e) })),
    input('resume-headline', 'Headline', resume.headline, (e) => controller.editResume({ headline: value(e) })),
    area('resume-contact', 'Contact', resume.contact.join('\n'), (e) =>
      controller.editResume({
        contact: value(e)
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean),
      }),
    ),
    resume.sections.map((section, i) => {
      const name = section.heading || 'Section';
      return h(
        'div',
        { class: `section-editor${section.hidden ? ' is-hidden' : ''}`, 'data-testid': 'section-editor' },
        h(
          'div',
          { class: 'section-tools' },
          button('↑', () => controller.resumes.moveSection(i, -1), {
            css: 'icon-button',
            id: `up-${i}`,
            disabled: i === 0,
            'aria-label': `Move ${name} up`,
          }),
          button('↓', () => controller.resumes.moveSection(i, 1), {
            css: 'icon-button',
            id: `down-${i}`,
            disabled: i === resume.sections.length - 1,
            'aria-label': `Move ${name} down`,
          }),
          button(section.hidden ? 'Show' : 'Hide', () => controller.resumes.setSectionHidden(i, !section.hidden), {
            css: 'link',
            id: `hide-${i}`,
            'aria-label': `${section.hidden ? 'Show' : 'Hide'} ${name}`,
          }),
          button(
            'Rename',
            () =>
              promptDialog('Rename section', 'Heading', name, (heading) =>
                controller.resumes.renameSection(i, heading),
              ),
            {
              css: 'link',
              id: `rename-${i}`,
              'aria-label': `Rename ${name}`,
            },
          ),
        ),
        area(`resume-section-${i}`, section.heading, linesToText(section.lines), (e) =>
          controller.editResumeSection(i, value(e)),
        ),
        assistantBox(
          controller,
          'improve-resume',
          `Improve the wording of ${name}`,
          () => linesToText(controller.store.get().resume?.resume.sections[i]?.lines ?? []),
          (text) => {
            controller.editResumeSection(i, text);
            const box = document.getElementById(`resume-section-${i}`);
            if (box instanceof HTMLTextAreaElement) box.value = text;
          },
        ),
      );
    }),
    button('Add a section', () =>
      promptDialog('Add a section', 'Heading', '', (name) => controller.resumes.addSection(name)),
    ),
  );
}

export const resumeView: ViewFactory = ({ controller, now }) => {
  const state = controller.store.get();
  const { resume: draft, cvText, pendingTarget } = state;
  const side = h('div', { 'data-testid': 'resume-view' });
  const versions = documentPanel(controller, 'resume', (id) => controller.resumes.openVersion(id));
  const undo = button('Undo', () => controller.resumes.undo(), { id: 'undo', disabled: !draft?.canUndo });
  const redo = button('Redo', () => controller.resumes.redo(), { id: 'redo', disabled: !draft?.canRedo });

  const lead = h(
    'p',
    { class: 'lead no-print' },
    draft
      ? draft.target.title || draft.target.text
        ? `For ${jobName(draft.target.title || 'this job', draft.target.company)}. Written from your CV; check it before you send it.`
        : 'Your master resume: everything in your CV, for no job in particular.'
      : 'Your CV, rearranged for one job: matching skills first, the closest work on top. It only uses what your CV says. Paste a job description, or press "Create resume" on a job.',
  );

  const content = (): (Node | null)[] => {
    if (!cvText && (!draft || pendingTarget)) {
      return [
        h(
          'div',
          { class: 'empty', 'data-testid': 'cv-needed' },
          h(
            'p',
            {},
            state.profile
              ? 'Choose your CV again to write a resume. Its text is not kept when the page is closed or reloaded, unless you allow that in the settings.'
              : 'A resume is written from your CV, so choose that first.',
          ),
          pendingTarget
            ? h(
                'p',
                {},
                `The resume for ${pendingTarget.title || 'your job description'} is written as soon as the CV is read.`,
              )
            : null,
          button('Choose your CV', () => controller.goTo('cv'), { css: 'primary' }),
        ),
        versions,
      ];
    }
    if (!draft) {
      return [
        lead,
        targetForm(controller, draft),
        h(
          'div',
          { class: 'actions' },
          button('Open my master resume', () => controller.resumes.createMaster(), {
            title: 'The whole CV as an editable resume, for no job in particular',
          }),
        ),
        versions,
      ];
    }
    renderSide(side, controller, now());
    const current = () => controller.store.get().resume ?? draft;
    return [
      lead,
      draft.changes.length
        ? h(
            'details',
            { class: 'no-print', 'data-testid': 'changes', open: true },
            h('summary', {}, 'What was tailored'),
            h(
              'ul',
              { class: 'changes' },
              draft.changes.map((change) => h('li', {}, change)),
            ),
          )
        : null,
      targetForm(controller, draft),
      h(
        'div',
        { class: 'toolbar no-print', role: 'group', 'aria-label': 'Resume' },
        selectField(
          'template',
          'Look',
          Object.entries(TEMPLATES).map(([id, t]) => [id, t.name] as const),
          draft.template,
          (id) => controller.resumes.setTemplate(id as TemplateId),
          TEMPLATES[draft.template].description,
        ),
        undo,
        redo,
        button('Save version', () => {
          const saved = controller.resumes.saveVersion();
          if (saved) controller.store.update({ status: { kind: 'idle', message: `Saved as "${saved.name}".` } });
        }),
        button('Write a cover letter', () => controller.letters.create(current().target)),
        cvText && draft.target.title
          ? button('Open my master resume', () => controller.resumes.createMaster(), { css: 'link' })
          : null,
      ),
      exportButtons({
        blocks: () => resumeBlocks(current().resume),
        text: () => resumeToText(current().resume),
        template: () => current().template,
        fileName: (extension) => resumeFileName(current().resume, current().target.title, extension),
      }),
      h('div', { class: 'resume-layout' }, editor(controller, draft), side),
      versions,
    ];
  };

  return {
    element: h(
      'section',
      { class: 'step', 'aria-labelledby': 'resume-heading', 'data-testid': 'resume-step' },
      h('h2', { id: 'resume-heading', class: 'no-print' }, 'Resume builder'),
      content(),
    ),
    update: (next, before) => {
      if (
        next.resume?.revision !== before.resume?.revision ||
        next.resume?.template !== before.resume?.template ||
        !next.resume !== !before.resume ||
        next.settings.keepDocuments !== before.settings.keepDocuments ||
        changed(next, before, 'cvText', 'pendingTarget', 'assistantReady') ||
        // Drafts are written on every key and are not in this list.
        next.documents.length !== before.documents.length
      )
        return false;
      if (next.resume !== before.resume) {
        // The user is typing: refresh what depends on the text, leave the editor (and the cursor) alone.
        undo.disabled = !next.resume?.canUndo;
        redo.disabled = !next.resume?.canRedo;
        renderSide(side, controller, now());
      }
      return true;
    },
  };
};
