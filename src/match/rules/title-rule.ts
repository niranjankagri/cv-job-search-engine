/**
 * Title: does the posting's role match a role the person has had (25 of 100)?
 *
 * Titles are compared as sets of role words (knowledge/titles.ts: level words removed, synonyms folded), with
 * Jaccard similarity. When all role words of one title are in the other ("QA Engineer" vs "QA Automation
 * Engineer") the similarity is at least 0.85. The best of the profile's first five titles counts.
 */
import { roleWords } from '../../knowledge/titles';
import type { RuleResult } from '../../model/types';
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

export class TitleRule implements ScoringRule {
  readonly name = 'title';
  readonly max = 25;

  evaluate({ job, index }: RuleContext): RuleResult {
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
    for (const title of titles) {
      const similarity = titleSimilarity(title, job.title);
      if (similarity > best.similarity) best = { title, similarity };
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
