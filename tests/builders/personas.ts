/** Fictional people that several tests share. */
import { aProfile, type ProfileBuilder } from './profile-builder';

/** A test automation engineer in India with ten and a half years, who would move to four countries with a visa. */
export const seniorTester = (): ProfileBuilder =>
  aProfile()
    .withTitles('Senior QA Automation Engineer', 'SDET', 'QA Engineer')
    .withSkills('Java', 'Selenium', 'Playwright', 'REST Assured', 'TestNG', 'Jenkins', 'SQL', 'Cucumber')
    .withOtherSkills('Agile', 'Scrum', 'Jira', 'Communication', 'Teamwork')
    .withExperience(10.5, 'senior')
    .speaking('English', 'C1')
    .livingIn('IN', 'Pune')
    .preferring({
      onsite: false,
      relocate: true,
      targetCountries: ['DE', 'NL', 'DK', 'SE'],
      needsVisa: true,
    });

/** Someone who has just finished their studies. */
export const graduateTester = (): ProfileBuilder =>
  aProfile()
    .withTitles('Junior QA Engineer')
    .withSkills('Java', 'Selenium', 'SQL')
    .withExperience(0.5, 'junior')
    .speaking('English', 'C1')
    .livingIn('IN', 'Pune');
