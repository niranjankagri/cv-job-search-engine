/**
 * Title: does the posting's role match a role the person has had (25 of 100)?
 *
 * Titles are compared as sets of role words (knowledge/titles.ts: level words removed, synonyms folded), with
 * Jaccard similarity. When all role words of one title are in the other ("QA Engineer" vs "QA Automation
 * Engineer") the similarity is at least 0.85. The best of the profile's first five titles counts.
 *
 * Shared words alone mislead: a QA Automation Engineer and an AI Automation Engineer do different work. When both
 * sides name a profession (knowledge/role-families.ts) and the two are unrelated, the title counts for nothing and
 * the whole job is capped, however many tools the two have in common.
 */
import { familyLabel, relation, type FamilyRelation } from '../../knowledge/role-families';
import { roleWords } from '../../knowledge/titles';
import type { RuleResult } from '../../model/types';
import { DEFAULT_LIMITS } from '../limits';
import type { RuleContext, ScoringRule } from './rule';

export function titleSimilarity(a: string, b: string): number {
  const x = roleWords(a);
  const y = roleWords(b);
  if (x.size === 0 || y.size === 0) return 0;
  const common = [...x].filter((word) => y.has(word)).length;
  const jaccard = common / new Set([...x, ...y]).size;
  const contained = common === Math.min(x.size, y.size);
  // A single shared generic word ("engineer", "manager") is not a match on its own.
  if (common === 1 && ['engineer', 'manager', 'analyst', 'assistant', 'consultant'].some((w) => x.has(w) && y.has(w))) {
    return Math.min(jaccard, 0.3);
  }
  return contained ? Math.max(jaccard, 0.85) : jaccard;
}

/** Highest score for a job in a profession unrelated to every one of the person's. */
export const UNRELATED_CAP = DEFAULT_LIMITS.unrelated;
/** Two titles of one profession are at least this alike ("SDET" and "QA Lead"). */
const SAME_FAMILY = 0.6;

export class TitleRule implements ScoringRule {
  readonly name = 'title';
  readonly max = 25;

  evaluate({ job, features, index, limits = DEFAULT_LIMITS }: RuleContext): RuleResult {
    const titles = index.profile.titles.slice(0, 5);
    if (titles.length === 0) {
      return {
        rule: this.name,
        points: this.max / 2,
        max: this.max,
        reasons: [{ kind: 'info', text: 'Add a job title to your profile to compare titles' }],
      };
    }
    let best = { title: '', similarity: 0 };
    const relations: FamilyRelation[] = [];
    let unclear = 0;
    for (const title of titles) {
      const related = relation(index.families.get(title), features.family);
      relations.push(related);
      const words = related === 'unrelated' ? 0 : titleSimilarity(title, job.title);
      if (related === 'unknown') unclear = Math.max(unclear, words);
      const similarity = related === 'same' ? Math.max(words, SAME_FAMILY) : words;
      if (similarity > best.similarity) best = { title, similarity };
    }
    // Titles whose profession is not clear ("Consultant") only speak for the job when they are alike.
    const known = relations.filter((related) => related !== 'unknown');
    if (features.family && known.length > 0 && known.every((r) => r === 'unrelated') && unclear < 0.5) {
      const reason = `A different profession (${familyLabel(features.family)}): score capped`;
      return { rule: this.name, points: 0, max: this.max, reasons: [], cap: { max: limits.unrelated, reason } };
    }
    const points = Math.round(this.max * best.similarity * 10) / 10;
    const percent = Math.round(best.similarity * 100);
    const reasons =
      best.similarity >= 0.5
        ? [{ kind: 'plus' as const, text: `Title is close to your "${best.title}" (${percent}%)` }]
        : best.similarity > 0
          ? [{ kind: 'info' as const, text: `Title is partly like your "${best.title}" (${percent}%)` }]
          : [{ kind: 'minus' as const, text: 'Title is unlike the roles in your profile' }];
    return { rule: this.name, points, max: this.max, reasons };
  }
}
