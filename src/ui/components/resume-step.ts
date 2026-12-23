/**
 * Step 4: a resume written for one job. The job's description on top, then the editor on the left; on the right
 * what the job asks for against what the resume shows, and the resume as it will be printed.
 * Only the right side is rebuilt while the user types (renderResume), so the cursor stays where it is.
 */
import type { Controller } from '../../app/controller';
import type { ResumeDraft } from '../../app/store';
import { DOCX_MIME, resumeToDocx } from '../../resume/docx-writer';
import { matchReport, type AskedSkill, type MatchedSkill } from '../../resume/requirement';
import {
  filledSections,
  linesToText,
  resumeFileName,
  resumeToText,
  type Resume,
  type ResumeSection,
} from '../../resume/resume';
import { h, mount } from '../dom';
import { downloadFile, printAs } from '../download';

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
    draft ? h('p', { class: 'hint' }, 'Building again replaces your edits below.') : null,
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
  const total = draft.requirement.skills.length;
  const have = report.proven.length + report.listedOnly.length;
  const years = draft.requirement.years;
  const yours = controller.store.get().profile?.yearsOfExperience ?? 0;
  const confirm = (skill: AskedSkill) => () => {
    controller.confirmSkill(skill);
    // The pressed button is gone now; keep keyboard users at this panel.
    document.getElementById('match-heading')?.focus();
  };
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
      'Not in your CV',
      'Never added for you. Press one only if you really have it.',
      report.missing.map((s) =>
        h(
          'button',
          { type: 'button', class: 'tag lack', 'aria-label': `I have ${s.label}: add it`, onclick: confirm(s) },
          `+ ${s.label}`,
        ),
      ),
    ),
  );
}

function sectionBody(section: ResumeSection): HTMLElement[] {
  const nodes: HTMLElement[] = [];
  let bullets: HTMLUListElement | undefined;
  for (const line of section.lines) {
    if (line.kind === 'bullet') {
      if (!bullets) nodes.push((bullets = h('ul')));
      bullets.append(h('li', {}, line.text));
    } else {
      bullets = undefined;
      nodes.push(h('p', { class: line.kind }, line.text));
    }
  }
  return nodes;
}

const paper = (resume: Resume): HTMLElement =>
  h(
    'article',
    { class: 'resume-paper', 'aria-label': 'Resume preview', 'data-testid': 'resume-preview' },
    h('h3', {}, resume.name || 'Your name'),
    resume.headline ? h('p', { class: 'headline' }, resume.headline) : null,
    resume.contact.map((line) => h('p', { class: 'contact' }, line)),
    filledSections(resume).flatMap((section) => [h('h4', {}, section.heading), ...sectionBody(section)]),
  );

/** Rebuilds the match panel and the preview from the current draft. */
export function renderResume(view: HTMLElement, controller: Controller): void {
  const draft = controller.store.get().resume;
  if (draft) mount(view, matchPanel(controller, draft), paper(draft.resume));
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
    h('p', { class: 'hint' }, 'Lines that start with "- " are bullets. Empty a box to leave that section out.'),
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
    resume.sections.map((section, i) =>
      area(`resume-section-${i}`, section.heading, linesToText(section.lines), (e) =>
        controller.editResumeSection(i, value(e)),
      ),
    ),
  );
}

function downloads(controller: Controller): HTMLElement {
  /** The draft at the moment of the click, with every edit in it. */
  const save = (extension: string, action: (resume: Resume, fileName: string) => void) => () => {
    const draft = controller.store.get().resume;
    if (draft) action(draft.resume, resumeFileName(draft.resume, draft.target.title, extension));
  };
  const button = (label: string, css: string, onclick: () => void) =>
    h('button', { type: 'button', class: css, onclick }, label);
  return h(
    'div',
    { class: 'actions no-print' },
    button(
      'Download Word (.docx)',
      'primary',
      save('docx', (r, name) => downloadFile(name, DOCX_MIME, resumeToDocx(r))),
    ),
    button(
      'Print or save as PDF',
      'secondary',
      save('pdf', (_r, name) => printAs(name.replace(/\.pdf$/, ''))),
    ),
    button(
      'Download text',
      'secondary',
      save('txt', (r, name) => downloadFile(name, 'text/plain;charset=utf-8', resumeToText(r))),
    ),
  );
}

export function resumeStep(controller: Controller): { element: HTMLElement; view: HTMLElement } {
  const { resume: draft, cvText, pendingTarget } = controller.store.get();
  const view = h('div', { 'data-testid': 'resume-view' });
  const frame = (...children: (Node | null)[]) =>
    h(
      'section',
      { class: 'step', 'aria-labelledby': 'resume-heading', 'data-testid': 'resume-step' },
      h('h2', { id: 'resume-heading', class: 'no-print' }, '4. Resume for a job'),
      ...children,
    );

  if (!cvText) {
    const notice = h(
      'div',
      { class: 'empty', 'data-testid': 'cv-needed' },
      h('p', {}, 'Choose your CV again to write a resume. Its text is not kept when the page is closed or reloaded.'),
      pendingTarget
        ? h(
            'p',
            {},
            `The resume for ${pendingTarget.title || 'your job description'} is written as soon as the CV is read.`,
          )
        : null,
      h('button', { type: 'button', class: 'primary', onclick: () => controller.goTo('cv') }, 'Choose your CV'),
    );
    return { element: frame(notice), view };
  }

  const lead = h(
    'p',
    { class: 'lead no-print' },
    draft
      ? `For ${[draft.target.title || 'this job', draft.target.company].filter(Boolean).join(' at ')}. Written from your CV; check it before you send it.`
      : 'Your CV, rearranged for one job: matching skills first, the closest work on top. It only uses what your CV says. Paste a job description, or press "Create resume" on a job in step 3.',
  );
  if (!draft) return { element: frame(lead, targetForm(controller, draft)), view };

  renderResume(view, controller);
  const element = frame(
    lead,
    draft.changes.length
      ? h(
          'div',
          { class: 'no-print', 'data-testid': 'changes' },
          h('h3', {}, 'What was tailored'),
          h(
            'ul',
            { class: 'changes' },
            draft.changes.map((change) => h('li', {}, change)),
          ),
        )
      : null,
    targetForm(controller, draft),
    downloads(controller),
    h('div', { class: 'resume-layout' }, editor(controller, draft), view),
  );
  return { element, view };
}
