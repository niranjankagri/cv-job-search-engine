/**
 * Interview preparation for one job, or for the profile's role in general.
 *
 * Questions are made from what the posting asks for and from the person's own jobs. Answers are never written for the
 * user: they get a structure (situation, task, action, result) and the line of their own CV that fits the question.
 */
import { readDetails } from '../cv/cv-details';
import { isSoftSkill, skillField } from '../knowledge';
import type { Field } from '../knowledge/skills';
import { mentionsLeadership } from '../match/job-features';
import type { Profile } from '../model/types';
import { checkUnits, unitLabel, unmet } from '../match/coverage';
import { labelIn, readRequirement, skillWordings, type JobTarget } from '../resume/requirement';

export interface Question {
  readonly text: string;
  /** What the interviewer wants to learn, or how to structure the answer. */
  readonly tip?: string;
  /** A line of the user's own CV that belongs to this question. */
  readonly fromYourCv?: string;
}

export interface QuestionGroup {
  readonly id: string;
  readonly title: string;
  readonly questions: readonly Question[];
}

export interface Preparation {
  readonly groups: readonly QuestionGroup[];
  readonly toAsk: readonly string[];
  readonly checklist: readonly { readonly id: string; readonly text: string }[];
}

export const STAR = [
  ['Situation', 'Where and when was it, and what was at stake? One or two sentences.'],
  ['Task', 'What exactly was your part in it?'],
  ['Action', 'What did you do, step by step? Say "I", not "we". This is the longest part.'],
  ['Result', 'What came out of it? Use a number if you have one, and what you learned.'],
] as const;

/** Questions about one skill, by what kind of skill it is. {skill} is replaced. */
const TECHNICAL: Partial<Readonly<Record<Field, readonly string[]>>> = {
  software: ['How do you structure a larger piece of work in {skill}?', 'Describe a hard bug you solved in {skill}.'],
  testing: [
    'How do you decide where {skill} is worth the effort, and where not?',
    'Describe a problem that {skill} helped you to find in time.',
  ],
  data: [
    'How do you check that your results from {skill} are right?',
    'What was the largest data set you handled with {skill}?',
  ],
  'cloud-devops': [
    'How have you set up {skill}, and what would you do differently?',
    'What do you watch when {skill} runs in production?',
  ],
  security: ['How have you used {skill} to find or prevent a problem?'],
  design: [
    'Walk us through a piece of work you made with {skill}.',
    'How do you handle feedback you disagree with on {skill} work?',
  ],
  marketing: ['Which campaign did you run with {skill}, and how did you measure it?'],
  sales: ['How has {skill} helped you to win or keep a customer?'],
  finance: ['How do you find and correct an error in {skill}?', 'Which deadlines depend on your {skill} work?'],
  hr: ['Describe a difficult case in {skill} and how you handled it.'],
  healthcare: ['How do you keep patients safe in {skill}?', 'Describe a difficult situation in {skill}.'],
  education: ['How do you adapt {skill} to people who learn at different speeds?'],
  'project-management': ['How do you use {skill} when a deadline is at risk?'],
  'customer-support': ['How do you use {skill} with an upset customer?'],
  logistics: ['How has {skill} made a process faster or safer?'],
  engineering: ['Which standards matter in {skill}, and how do you meet them?'],
  legal: ['How do you stay up to date in {skill}?'],
  hospitality: ['How do you keep quality in {skill} on a busy day?'],
  writing: ['How do you go from a brief to a finished text in {skill}?'],
  office: ['What is the most useful thing you have built with {skill}?'],
};
const ANY_SKILL: readonly string[] = ['Where have you used {skill}, and for what?'];

const SYSTEM_DESIGN: ReadonlySet<Field> = new Set<Field>(['software', 'cloud-devops', 'data', 'testing']);

const fill = (text: string, skill: string): string => text.replaceAll('{skill}', skill);
const unique = (questions: readonly Question[]): Question[] =>
  questions.filter((q, i) => questions.findIndex((other) => other.text === q.text) === i);

/** Lines under "Responsibilities" (or any bullets) of a posting. */
function duties(text: string): string[] {
  return text
    .split('\n')
    .map((line) => /^\s*[•*-]\s+(.{20,160})$/.exec(line)?.[1]?.trim() ?? '')
    .filter((line) => line && !/\b(?:year|degree|salary|insurance|vacation|holiday|benefit|budget)\w*\b/i.test(line))
    .slice(0, 4);
}

export function prepareInterview(
  profile: Profile,
  target: JobTarget,
  cvText: string | undefined,
  today: Date,
): Preparation {
  const requirement = readRequirement(target, profile);
  const general = requirement.skills.length === 0;
  const own = new Set(profile.skills.map((skill) => skill.name.toLowerCase()));
  const asked = general
    ? profile.skills.filter((s) => s.core && !isSoftSkill(s.name)).map((s) => ({ name: s.name, label: s.name }))
    : requirement.skills;
  const have = asked.filter((skill) => own.has(skill.name.toLowerCase()));
  const results = checkUnits(requirement.units, (name) => own.has(name.toLowerCase()));
  const missing = general ? [] : unmet(results).map(({ unit }) => ({ label: unitLabel(unit, labelIn(requirement)) }));
  const employment = cvText ? readDetails(cvText, today).employment : [];
  const bullets = employment.flatMap((job) => job.bullets);
  const lineAbout = (skill: string) => bullets.find((line) => skillWordings(line, [skill]).has(skill));
  const lineWith = (pattern: RegExp) => bullets.find((line) => pattern.test(line));
  const cite = (line: string | undefined) => (line ? { fromYourCv: line } : {});
  const role = target.title.trim() || (profile.titles[0] ?? profile.headline);
  const fields = asked.map((skill) => skillField(skill.name)).filter((field) => field !== undefined);

  const technical = have.slice(0, 6).flatMap(({ name, label }, i): Question[] => {
    const field = skillField(name);
    const choices = (field && TECHNICAL[field]) ?? ANY_SKILL;
    // Another question for each skill of the same kind.
    const nth = have.slice(0, i).filter((other) => skillField(other.name) === field).length;
    return [{ text: fill(choices[nth % choices.length] ?? '', label), ...cite(lineAbout(name)) }];
  });
  const leadership =
    mentionsLeadership(`${target.title}\n${target.text}`) || ['lead', 'executive'].includes(profile.level);

  const groups: QuestionGroup[] = [
    {
      id: 'role',
      title: `About the role${role ? `: ${role}` : ''}`,
      questions: [
        { text: 'Tell us about yourself.', tip: 'Two minutes: what you do now, what led you here, why this job.' },
        ...duties(target.text).map((duty) => ({
          text: `The job includes: "${duty}" Where have you done something like this?`,
        })),
        {
          text: 'How do you know that you are doing this job well?',
          tip: 'Name the measures you really work with.',
        },
      ],
    },
    { id: 'technical', title: general ? 'Your main skills' : 'Skills the job asks for', questions: technical },
    {
      id: 'missing',
      title: 'Skills you do not show yet',
      questions: missing.slice(0, 6).map(({ label }) => ({
        text: `What is your experience with ${label}?`,
        tip: 'Be honest: say what comes closest in your work, and how you would learn the rest.',
      })),
    },
    {
      id: 'scenario',
      title: 'What would you do if ...',
      questions: [
        { text: 'Two urgent tasks arrive at the same time. How do you decide?' },
        { text: 'You find a serious mistake just before the deadline. What do you do?' },
        { text: 'A colleague or customer insists on something you think is wrong. How do you react?' },
      ],
    },
    {
      id: 'behavioural',
      title: 'Tell me about a time when ...',
      questions: [
        {
          text: 'You improved how something is done.',
          tip: 'Tell it in the four steps of STAR.',
          ...cite(lineWith(/\b(?:improv|introduc|reduc|increas|automat|built|created|set up)\w*/i)),
        },
        { text: 'Something went wrong and it was your responsibility.' },
        { text: 'You disagreed with your manager or your team.' },
        { text: 'You had to learn something new quickly.' },
      ],
    },
    {
      id: 'leadership',
      title: 'Leading people',
      questions: leadership
        ? [
            {
              text: 'How do you help someone in your team who is falling behind?',
              ...cite(lineWith(/\b(?:led|mentor|manag|coach|team of|supervis)\w*/i)),
            },
            { text: 'How do you set priorities for a team and explain them?' },
            { text: 'Describe a decision you made that your team did not like.' },
          ]
        : [],
    },
    {
      id: 'design',
      title: 'Designing a system',
      questions: fields.some((field) => SYSTEM_DESIGN.has(field))
        ? [
            {
              text: `How would you design a solution for a team that works with ${asked
                .filter((s) => SYSTEM_DESIGN.has(skillField(s.name) ?? 'office'))
                .slice(0, 3)
                .map((s) => s.label)
                .join(', ')}?`,
              tip: 'Ask about users, size and limits first. Then a simple version, then what breaks when it grows.',
            },
            { text: 'Which part of a system you know would you build differently today, and why?' },
          ]
        : [],
    },
    {
      id: 'hr',
      title: 'First call with HR',
      questions: [
        { text: `Why do you want to work ${target.company.trim() ? `at ${target.company.trim()}` : 'with us'}?` },
        { text: 'Why are you looking for a new job?' },
        {
          text: 'What salary do you expect?',
          tip: 'Give a range you have checked, and say it depends on the whole offer.',
        },
        {
          text: 'When can you start?',
          ...(profile.preference.noticeWeeks
            ? { tip: `Your notice period: ${profile.preference.noticeWeeks} weeks.` }
            : {}),
        },
        ...(profile.preference.relocate ? [{ text: 'Do you need a visa, and when could you move?' }] : []),
      ],
    },
  ];

  return {
    groups: groups.map((g) => ({ ...g, questions: unique(g.questions) })).filter((g) => g.questions.length > 0),
    toAsk: [
      'What should the person in this job have achieved after six months?',
      'How does the team work together, and who would I work with most?',
      'What is the hardest part of this job at the moment?',
      ...(leadership ? ['How large is the team, and how is it set up?'] : []),
      ...(missing[0] ? [`How much of the work is ${missing[0].label}, and is there time to learn it?`] : []),
      'What are the next steps?',
    ],
    checklist: [
      { id: 'posting', text: 'Read the posting again and mark what is asked for most' },
      { id: 'company', text: 'Look up what the company does and its latest news' },
      { id: 'stories', text: 'Prepare three stories with the four steps' },
      { id: 'resume', text: 'Have the resume you sent in front of you' },
      { id: 'setup', text: 'Test camera, sound and the meeting link, or plan the way there' },
      { id: 'time', text: 'Check the time zone of the appointment' },
      { id: 'questions', text: 'Choose two or three questions to ask' },
      { id: 'thanks', text: 'Send a short thank-you note afterwards' },
    ],
  };
}
