/**
 * Job titles: used to find what a person has worked as (from the CV) and to compare that with a posting's title.
 *
 * Titles are compared as sets of "role words" after normalising (see `roleWords`): seniority words are taken out
 * (they are scored separately), synonyms are folded together ("developer" and "programmer" become "engineer",
 * "QA", "tester" and "quality assurance" become "test"), and filler words are dropped.
 */

/** Common titles across fields. A CV title that is not in this list is still found when it sits in a job line. */
export const TITLES: readonly string[] = [
  // Software, data, IT
  'Software Engineer', 'Software Developer', 'Frontend Developer', 'Front-end Developer', 'Backend Developer',
  'Back-end Developer', 'Full Stack Developer', 'Full-stack Developer', 'Web Developer', 'Mobile Developer',
  'Android Developer', 'iOS Developer', 'Java Developer', 'Python Developer', '.NET Developer', 'JavaScript Developer',
  'DevOps Engineer', 'Site Reliability Engineer', 'Cloud Engineer', 'Platform Engineer', 'Systems Administrator',
  'Network Engineer', 'Security Engineer', 'Security Analyst', 'Penetration Tester', 'Data Engineer', 'Data Scientist',
  'Data Analyst', 'Business Intelligence Analyst', 'BI Developer', 'Machine Learning Engineer', 'AI Engineer',
  'Database Administrator', 'Solutions Architect', 'Software Architect', 'Engineering Manager', 'CTO',
  'QA Engineer', 'QA Analyst', 'QA Tester', 'Test Engineer', 'Software Tester', 'Test Automation Engineer',
  'Automation Engineer', 'SDET', 'Software Development Engineer in Test', 'Quality Assurance Engineer', 'Test Lead',
  'Test Manager', 'QA Lead', 'QA Manager', 'Performance Engineer', 'IT Support Specialist', 'Help Desk Technician',
  'Technical Support Engineer', 'Game Developer', 'Embedded Software Engineer', 'Firmware Engineer',
  // Product, project, design
  'Product Manager', 'Product Owner', 'Project Manager', 'Program Manager', 'Scrum Master', 'Business Analyst',
  'UX Designer', 'UI Designer', 'UX/UI Designer', 'Product Designer', 'Graphic Designer', 'Web Designer',
  'UX Researcher', 'Art Director', 'Video Editor', 'Motion Designer',
  // Marketing, sales, customer
  'Marketing Manager', 'Digital Marketing Manager', 'Marketing Specialist', 'Content Marketing Manager',
  'SEO Specialist', 'Social Media Manager', 'Growth Marketer', 'Brand Manager', 'Product Marketing Manager',
  'Copywriter', 'Content Writer', 'Technical Writer', 'Editor', 'Translator', 'Journalist',
  'Sales Representative', 'Sales Manager', 'Account Executive', 'Account Manager', 'Key Account Manager',
  'Business Development Manager', 'Business Development Representative', 'Sales Development Representative',
  'Customer Success Manager', 'Customer Service Representative', 'Customer Support Specialist', 'Call Center Agent',
  // Finance, HR, legal, admin
  'Accountant', 'Senior Accountant', 'Financial Analyst', 'Finance Manager', 'Controller', 'Financial Controller',
  'Auditor', 'Bookkeeper', 'Payroll Specialist', 'Tax Advisor', 'Investment Analyst', 'Risk Analyst',
  'HR Manager', 'HR Generalist', 'HR Business Partner', 'Recruiter', 'Talent Acquisition Specialist',
  'People Operations Manager', 'Office Manager', 'Administrative Assistant', 'Executive Assistant',
  'Personal Assistant', 'Receptionist', 'Data Entry Clerk', 'Lawyer', 'Legal Counsel', 'Paralegal',
  'Compliance Officer', 'Compliance Analyst',
  // Healthcare, education, social
  'Registered Nurse', 'Nurse', 'Nurse Practitioner', 'Care Assistant', 'Caregiver', 'Healthcare Assistant',
  'Medical Assistant', 'Physician', 'Doctor', 'General Practitioner', 'Pharmacist', 'Pharmacy Technician',
  'Physiotherapist', 'Physical Therapist', 'Occupational Therapist', 'Dentist', 'Dental Assistant', 'Paramedic',
  'Psychologist', 'Social Worker', 'Laboratory Technician', 'Clinical Research Associate', 'Medical Coder',
  'Teacher', 'Primary School Teacher', 'Secondary School Teacher', 'English Teacher', 'Lecturer', 'Professor',
  'Teaching Assistant', 'Tutor', 'Instructional Designer', 'Trainer', 'Early Childhood Educator',
  // Engineering, trades, logistics, operations
  'Mechanical Engineer', 'Electrical Engineer', 'Civil Engineer', 'Chemical Engineer', 'Process Engineer',
  'Manufacturing Engineer', 'Quality Engineer', 'Quality Inspector', 'Maintenance Technician', 'Electrician',
  'Plumber', 'Welder', 'Carpenter', 'Mechanic', 'HVAC Technician', 'Construction Manager', 'Site Engineer',
  'Architect', 'Draftsman', 'CAD Technician', 'Production Manager', 'Plant Manager', 'Operations Manager',
  'Operations Coordinator', 'Supply Chain Manager', 'Logistics Coordinator', 'Logistics Manager', 'Buyer',
  'Procurement Specialist', 'Purchasing Manager', 'Warehouse Worker', 'Warehouse Manager', 'Forklift Operator',
  'Delivery Driver', 'Truck Driver', 'Dispatcher', 'Inventory Specialist',
  // Hospitality, retail
  'Chef', 'Sous Chef', 'Cook', 'Line Cook', 'Kitchen Assistant', 'Waiter', 'Waitress', 'Server', 'Bartender',
  'Barista', 'Restaurant Manager', 'Hotel Manager', 'Front Desk Agent', 'Housekeeper', 'Event Coordinator',
  'Event Manager', 'Travel Agent', 'Store Manager', 'Retail Sales Associate', 'Cashier', 'Visual Merchandiser',
  'Shift Supervisor',
];

/** Seniority levels, in order. */
export const LEVELS = ['intern', 'junior', 'mid', 'senior', 'lead', 'executive'] as const;
export type Level = (typeof LEVELS)[number];

/** Words in a title that say the level, not the role. */
const LEVEL_WORDS: ReadonlyArray<[RegExp, Level]> = [
  [/\b(intern|internship|trainee|apprentice|apprenticeship|werkstudent\w*|working student|praktikum|praktikant\w*|azubi|ausbildung|stagiaire|becario)/i, 'intern'],
  [/\b(junior|jr\.?|entry[- ]level|graduate|associate)\b/i, 'junior'],
  [/\b(mid[- ]level|intermediate|medior|ii)\b/i, 'mid'],
  [/\b(senior|sr\.?|experienced|iii)\b/i, 'senior'],
  // "Manager" alone is left out on purpose: an Account Manager or Product Manager is a role, not a level. A manager of
  // engineers or testers leads them, and so does an architect of systems (not one of buildings).
  [/\b(lead|principal|staff engineer|team lead|tech lead|(?:engineering|software|development|qa|test|testing|quality assurance|it) manager|(?:software|solutions?|systems?|cloud|data|enterprise|security|technical|test|automation|qa) architect)\b/i, 'lead'],
  [/\b(director|vp|vice president|chief|cto|ceo|cfo|coo|cio|head)\b/i, 'executive'],
];

/**
 * Level that a title states, or undefined when it says nothing (most titles). Higher levels are checked first, so
 * "Head of Engineering" is executive and "Senior Lead Engineer" is lead.
 */
export function levelOfTitle(title: string): Level | undefined {
  for (const level of ['executive', 'lead', 'senior', 'mid', 'junior', 'intern'] as const) {
    if (LEVEL_WORDS.some(([regex, l]) => l === level && regex.test(title))) return level;
  }
  return undefined;
}

/** Synonyms folded to one role word, so "Software Developer" and "Software Engineer" compare as equal. */
const SYNONYMS: ReadonlyArray<[RegExp, string]> = [
  [/\b(developer|programmer|coder|engineer|engineering|swe|dev)\b/g, 'engineer'],
  [/\b(quality assurance|qa|tester|testing|test|sdet|qe|quality engineer)\b/g, 'test'],
  [/\b(front[- ]?end|frontend|ui developer)\b/g, 'frontend'],
  [/\b(back[- ]?end|backend|server[- ]side)\b/g, 'backend'],
  [/\b(full[- ]?stack|fullstack)\b/g, 'fullstack'],
  [/\b(devops|site reliability|sre|platform|infrastructure)\b/g, 'devops'],
  [/\b(ux|ui|user experience|user interface|product design)\b/g, 'ux'],
  [/\b(nurse|nursing|rn)\b/g, 'nurse'],
  [/\b(teacher|lecturer|instructor|educator|tutor|teaching)\b/g, 'teacher'],
  [/\b(accountant|accounting|bookkeeper|bookkeeping)\b/g, 'accountant'],
  [/\b(recruiter|recruitment|talent acquisition|sourcer)\b/g, 'recruiter'],
  [/\b(customer service|customer support|support specialist|support agent|call center|call centre)\b/g, 'support'],
  [/\b(salesperson|sales representative|account executive|sales associate|sales)\b/g, 'sales'],
  [/\b(cook|chef|culinary)\b/g, 'chef'],
  [/\b(waiter|waitress|server|waiting staff)\b/g, 'waiter'],
  [/\b(driver|chauffeur)\b/g, 'driver'],
  [/\b(analyst|analytics)\b/g, 'analyst'],
  [/\b(administrator|admin)\b/g, 'admin'],
  [/\b(automation)\b/g, 'automation'],
];

/** Words that say neither the role nor the level. */
const FILLER = new Set([
  'and', 'or', 'of', 'the', 'for', 'in', 'at', 'with', 'to', 'a', 'an', 'm', 'f', 'd', 'w', 'x', 'all', 'genders',
  'remote', 'hybrid', 'onsite', 'on-site', 'full', 'time', 'part', 'fulltime', 'parttime', 'contract', 'freelance',
  'temporary', 'permanent', 'job', 'position', 'role', 'opening', 'hiring', 'us', 'eu', 'uk', 'emea', 'apac',
  'specialist', 'professional', 'expert', 'officer', 'representative', 'associate', 'executive', 'staff',
]);

const LEVEL_STRIP = /\b(intern|internship|trainee|apprentice|junior|jr|entry[- ]level|graduate|mid[- ]level|intermediate|medior|senior|sr|experienced|lead|principal|head of|team lead|tech lead|ii|iii|iv)\b/g;

/**
 * The role words of a title: lower case, level words removed, synonyms folded, filler and punctuation dropped.
 * "Senior Software Developer (m/w/d) - Remote" -> {"software", "engineer"}.
 */
export function roleWords(title: string): Set<string> {
  let text = title.toLowerCase().replace(/\([^)]*\)/g, ' ');
  text = text.replace(LEVEL_STRIP, ' ');
  for (const [regex, word] of SYNONYMS) text = text.replace(regex, ` ${word} `);
  const words = text
    .split(/[^a-z0-9+#.]+/)
    .map((w) => w.replace(/^\.+|\.+$/g, ''))
    .filter((w) => w.length > 0 && !FILLER.has(w));
  return new Set(words);
}
