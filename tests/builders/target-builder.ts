/** Test data builder for the job a resume is written for: aTarget('QA Engineer').asking('Java and Docker').build() */
import type { JobTarget } from '../../src/resume/requirement';

export class TargetBuilder {
  private target: JobTarget;

  constructor(title: string) {
    this.target = { title, company: 'Example Ltd', text: '' };
  }

  asking(text: string): this {
    this.target = { ...this.target, text };
    return this;
  }

  build(): JobTarget {
    return this.target;
  }
}

export const aTarget = (title = 'Specialist'): TargetBuilder => new TargetBuilder(title);
