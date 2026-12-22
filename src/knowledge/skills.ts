/**
 * Skill dictionary: the vocabulary used to read skills out of a CV and out of job postings.
 *
 * Each entry has a display name, the field it belongs to, and the other ways people write it. Matching is
 * case-insensitive and on word boundaries (see knowledge/term-matcher.ts), so "Java" does not match "JavaScript".
 * Terms that are ordinary English words or single letters ("Go", "R", "C", "Excel" as a verb) are only listed in
 * an unambiguous form ("Golang", "R programming", "Microsoft Excel"/"Excel" is kept because CVs use it as a tool).
 *
 * The list is deliberately broad: the engine has to work for a nurse, an accountant or a chef as well as for a
 * developer. Skills a CV names that are not in this list still count: the CV's own "Skills" section is read too
 * (cv/profile-parser.ts), so the dictionary only has to cover what postings commonly ask for.
 */
export type Field =
  | 'software'
  | 'testing'
  | 'data'
  | 'cloud-devops'
  | 'security'
  | 'design'
  | 'marketing'
  | 'sales'
  | 'finance'
  | 'hr'
  | 'healthcare'
  | 'education'
  | 'project-management'
  | 'customer-support'
  | 'logistics'
  | 'engineering'
  | 'legal'
  | 'hospitality'
  | 'writing'
  | 'office'
  | 'soft-skills';

export interface SkillEntry {
  readonly name: string;
  readonly field: Field;
  readonly aliases?: readonly string[];
}

const s = (field: Field, name: string, ...aliases: string[]): SkillEntry => ({ name, field, aliases });

export const SKILLS: readonly SkillEntry[] = [
  // Software development
  s('software', 'JavaScript', 'JS', 'ECMAScript'),
  s('software', 'TypeScript', 'TS'),
  s('software', 'Java', 'J2EE', 'Java EE', 'Jakarta EE'),
  s('software', 'Python'),
  s('software', 'C#', 'C sharp', 'csharp'),
  s('software', 'C++', 'cpp'),
  s('software', '.NET', 'dotnet', 'ASP.NET', '.NET Core'),
  s('software', 'Golang', 'Go programming', 'Go lang'),
  s('software', 'Rust'),
  s('software', 'Kotlin'),
  s('software', 'Swift', 'SwiftUI'),
  s('software', 'Objective-C'),
  s('software', 'PHP', 'Laravel', 'Symfony'),
  s('software', 'Ruby', 'Ruby on Rails', 'Rails'),
  s('software', 'Scala'),
  s('software', 'Elixir'),
  s('software', 'Dart', 'Flutter'),
  s('software', 'React', 'React.js', 'ReactJS'),
  s('software', 'React Native'),
  s('software', 'Angular', 'AngularJS'),
  s('software', 'Vue.js', 'Vue', 'VueJS', 'Nuxt'),
  s('software', 'Svelte', 'SvelteKit'),
  s('software', 'Next.js', 'NextJS'),
  s('software', 'Node.js', 'NodeJS', 'Node'),
  s('software', 'Express.js', 'Express', 'ExpressJS'),
  s('software', 'NestJS'),
  s('software', 'Spring Boot', 'Spring', 'Spring Framework'),
  s('software', 'Hibernate', 'JPA'),
  s('software', 'Django'),
  s('software', 'Flask'),
  s('software', 'FastAPI'),
  s('software', 'HTML', 'HTML5'),
  s('software', 'CSS', 'CSS3', 'Sass', 'SCSS', 'Tailwind', 'Tailwind CSS'),
  s('software', 'REST APIs', 'REST', 'RESTful', 'REST API'),
  s('software', 'GraphQL'),
  s('software', 'gRPC'),
  s('software', 'Microservices', 'microservice architecture'),
  s('software', 'Kafka', 'Apache Kafka'),
  s('software', 'RabbitMQ'),
  s('software', 'Git', 'GitHub', 'GitLab', 'Bitbucket'),
  s('software', 'Android', 'Android development'),
  s('software', 'iOS', 'iOS development'),
  s('software', 'Unity', 'Unity3D'),
  s('software', 'Unreal Engine'),
  s('software', 'WordPress'),
  s('software', 'Shopify'),
  s('software', 'Salesforce development', 'Apex'),
  s('software', 'SAP', 'SAP ERP', 'SAP S/4HANA', 'ABAP'),
  s('software', 'Linux', 'Unix'),
  s('software', 'Bash', 'shell scripting'),
  s('software', 'PowerShell'),
  s('software', 'Object-oriented programming', 'OOP'),
  s('software', 'Design patterns'),
  s('software', 'Embedded systems', 'embedded C', 'firmware'),

  // Testing and quality
  s('testing', 'Test automation', 'automated testing', 'automation testing'),
  s('testing', 'Manual testing'),
  s('testing', 'Selenium', 'Selenium WebDriver', 'WebDriver'),
  s('testing', 'Playwright'),
  s('testing', 'Cypress'),
  s('testing', 'WebdriverIO'),
  s('testing', 'Appium'),
  s('testing', 'Cucumber', 'BDD', 'Gherkin', 'SpecFlow'),
  s('testing', 'TestNG'),
  s('testing', 'JUnit'),
  s('testing', 'pytest'),
  s('testing', 'Jest'),
  s('testing', 'Mocha', 'Chai'),
  s('testing', 'Robot Framework'),
  s('testing', 'Postman', 'Newman'),
  s('testing', 'REST Assured', 'RestAssured'),
  s('testing', 'API testing'),
  s('testing', 'Performance testing', 'load testing'),
  s('testing', 'JMeter', 'Apache JMeter'),
  s('testing', 'k6'),
  s('testing', 'Gatling'),
  s('testing', 'Contract testing', 'Pact'),
  s('testing', 'Accessibility testing', 'WCAG', 'a11y'),
  s('testing', 'Mobile testing'),
  s('testing', 'Test planning', 'test strategy', 'test plan'),
  s('testing', 'TDD', 'test-driven development'),
  s('testing', 'Quality assurance', 'QA'),
  s('testing', 'ISTQB'),
  s('testing', 'Jira', 'Atlassian Jira'),
  s('testing', 'TestRail', 'Zephyr', 'Xray'),

  // Data and AI
  s('data', 'SQL', 'T-SQL', 'PL/SQL'),
  s('data', 'PostgreSQL', 'Postgres'),
  s('data', 'MySQL', 'MariaDB'),
  s('data', 'Microsoft SQL Server', 'SQL Server', 'MSSQL'),
  s('data', 'Oracle Database', 'Oracle DB'),
  s('data', 'MongoDB'),
  s('data', 'Redis'),
  s('data', 'Elasticsearch', 'OpenSearch'),
  s('data', 'Snowflake'),
  s('data', 'BigQuery'),
  s('data', 'Databricks'),
  s('data', 'Apache Spark', 'Spark', 'PySpark'),
  s('data', 'Hadoop'),
  s('data', 'Airflow', 'Apache Airflow'),
  s('data', 'dbt'),
  s('data', 'ETL', 'ELT', 'data pipelines'),
  s('data', 'Data analysis', 'data analytics'),
  s('data', 'Data visualization', 'data visualisation'),
  s('data', 'Power BI', 'PowerBI'),
  s('data', 'Tableau'),
  s('data', 'Looker', 'Looker Studio'),
  s('data', 'pandas'),
  s('data', 'NumPy'),
  s('data', 'R programming', 'RStudio'),
  s('data', 'Statistics', 'statistical analysis'),
  s('data', 'Machine learning', 'ML'),
  s('data', 'Deep learning'),
  s('data', 'TensorFlow'),
  s('data', 'PyTorch'),
  s('data', 'scikit-learn', 'sklearn'),
  s('data', 'NLP', 'natural language processing'),
  s('data', 'Computer vision'),
  s('data', 'LLMs', 'LLM', 'large language models', 'generative AI', 'GenAI'),
  s('data', 'Prompt engineering'),
  s('data', 'RAG', 'retrieval-augmented generation'),
  s('data', 'MLOps'),
  s('data', 'Data modeling', 'data modelling'),
  s('data', 'Data warehousing', 'data warehouse'),

  // Cloud and DevOps
  s('cloud-devops', 'AWS', 'Amazon Web Services'),
  s('cloud-devops', 'Azure', 'Microsoft Azure'),
  s('cloud-devops', 'Google Cloud', 'GCP', 'Google Cloud Platform'),
  s('cloud-devops', 'Docker', 'containerization', 'containerisation'),
  s('cloud-devops', 'Kubernetes', 'K8s', 'OpenShift', 'EKS', 'AKS', 'GKE'),
  s('cloud-devops', 'Helm'),
  s('cloud-devops', 'Terraform', 'OpenTofu'),
  s('cloud-devops', 'Ansible'),
  s('cloud-devops', 'CI/CD', 'continuous integration', 'continuous delivery', 'continuous deployment'),
  s('cloud-devops', 'Jenkins'),
  s('cloud-devops', 'GitHub Actions'),
  s('cloud-devops', 'GitLab CI', 'GitLab CI/CD'),
  s('cloud-devops', 'Azure DevOps'),
  s('cloud-devops', 'Prometheus'),
  s('cloud-devops', 'Grafana'),
  s('cloud-devops', 'Datadog'),
  s('cloud-devops', 'Observability', 'OpenTelemetry'),
  s('cloud-devops', 'Site reliability engineering', 'SRE'),
  s('cloud-devops', 'Networking', 'TCP/IP', 'DNS'),
  s('cloud-devops', 'Serverless', 'AWS Lambda', 'Azure Functions'),

  // Security
  s('security', 'Cybersecurity', 'information security', 'InfoSec'),
  s('security', 'Penetration testing', 'pentesting', 'pen testing'),
  s('security', 'OWASP'),
  s('security', 'SIEM', 'Splunk'),
  s('security', 'Identity and access management', 'IAM', 'OAuth', 'SSO'),
  s('security', 'ISO 27001'),
  s('security', 'SOC 2'),
  s('security', 'GDPR', 'data protection'),
  s('security', 'Vulnerability management'),

  // Design
  s('design', 'Figma'),
  s('design', 'Sketch'),
  s('design', 'Adobe XD'),
  s('design', 'Adobe Photoshop', 'Photoshop'),
  s('design', 'Adobe Illustrator', 'Illustrator'),
  s('design', 'Adobe InDesign', 'InDesign'),
  s('design', 'Adobe Premiere Pro', 'Premiere Pro', 'video editing'),
  s('design', 'After Effects', 'motion graphics'),
  s('design', 'UX design', 'user experience', 'UX'),
  s('design', 'UI design', 'user interface design'),
  s('design', 'User research', 'usability testing'),
  s('design', 'Wireframing', 'prototyping'),
  s('design', 'Graphic design'),
  s('design', 'Design systems', 'design system'),
  s('design', 'AutoCAD'),
  s('design', 'SolidWorks'),
  s('design', 'Revit', 'BIM'),
  s('design', 'Blender', '3D modeling', '3D modelling'),

  // Marketing
  s('marketing', 'Digital marketing', 'online marketing'),
  s('marketing', 'SEO', 'search engine optimization', 'search engine optimisation'),
  s('marketing', 'SEM', 'Google Ads', 'PPC', 'paid search'),
  s('marketing', 'Social media marketing', 'social media'),
  s('marketing', 'Content marketing'),
  s('marketing', 'Email marketing', 'Mailchimp', 'Klaviyo'),
  s('marketing', 'Marketing automation', 'HubSpot', 'Marketo'),
  s('marketing', 'Google Analytics', 'GA4'),
  s('marketing', 'Brand management', 'branding'),
  s('marketing', 'Market research'),
  s('marketing', 'Growth marketing', 'growth hacking'),
  s('marketing', 'Performance marketing', 'paid social', 'Meta Ads', 'Facebook Ads'),
  s('marketing', 'Public relations', 'PR'),
  s('marketing', 'Product marketing'),
  s('marketing', 'Copywriting'),

  // Sales
  s('sales', 'B2B sales'),
  s('sales', 'B2C sales'),
  s('sales', 'Account management', 'key account management'),
  s('sales', 'Business development'),
  s('sales', 'Lead generation', 'prospecting', 'cold calling'),
  s('sales', 'CRM', 'Salesforce', 'Pipedrive', 'Zoho CRM'),
  s('sales', 'Negotiation'),
  s('sales', 'Sales pipeline management', 'pipeline management'),
  s('sales', 'SaaS sales'),
  s('sales', 'Retail sales'),
  s('sales', 'Customer success'),

  // Finance and accounting
  s('finance', 'Accounting', 'bookkeeping'),
  s('finance', 'Financial analysis', 'financial modeling', 'financial modelling'),
  s('finance', 'Budgeting', 'forecasting'),
  s('finance', 'Financial reporting', 'IFRS', 'US GAAP', 'GAAP'),
  s('finance', 'Accounts payable'),
  s('finance', 'Accounts receivable'),
  s('finance', 'Payroll'),
  s('finance', 'Tax', 'taxation', 'VAT', 'tax compliance'),
  s('finance', 'Audit', 'auditing', 'internal audit'),
  s('finance', 'QuickBooks'),
  s('finance', 'Xero'),
  s('finance', 'DATEV'),
  s('finance', 'Risk management'),
  s('finance', 'Investment analysis', 'portfolio management'),
  s('finance', 'Controlling', 'financial controlling'),
  s('finance', 'CPA', 'ACCA', 'CFA', 'chartered accountant'),

  // HR
  s('hr', 'Recruitment', 'recruiting', 'talent acquisition'),
  s('hr', 'Onboarding'),
  s('hr', 'Employee relations'),
  s('hr', 'Performance management'),
  s('hr', 'Compensation and benefits', 'C&B'),
  s('hr', 'HRIS', 'Workday', 'SAP SuccessFactors', 'BambooHR', 'Personio'),
  s('hr', 'Labour law', 'labor law', 'employment law'),
  s('hr', 'Learning and development', 'L&D', 'training delivery'),

  // Healthcare
  s('healthcare', 'Patient care'),
  s('healthcare', 'Nursing', 'registered nurse', 'RN'),
  s('healthcare', 'Clinical assessment'),
  s('healthcare', 'Medication administration'),
  s('healthcare', 'Electronic health records', 'EHR', 'EMR', 'Epic', 'Cerner'),
  s('healthcare', 'Basic life support', 'BLS', 'CPR', 'ACLS', 'first aid'),
  s('healthcare', 'Phlebotomy'),
  s('healthcare', 'Infection control'),
  s('healthcare', 'Medical coding', 'ICD-10', 'medical billing'),
  s('healthcare', 'Pharmacy', 'pharmacology'),
  s('healthcare', 'Physiotherapy', 'physical therapy'),
  s('healthcare', 'Mental health'),
  s('healthcare', 'Elderly care', 'aged care', 'geriatric care'),
  s('healthcare', 'Clinical research', 'clinical trials', 'GCP compliance'),
  s('healthcare', 'Laboratory skills', 'lab techniques'),

  // Education
  s('education', 'Teaching', 'classroom teaching'),
  s('education', 'Curriculum development', 'lesson planning'),
  s('education', 'Classroom management'),
  s('education', 'E-learning', 'Moodle', 'LMS', 'instructional design'),
  s('education', 'Special educational needs', 'SEN'),
  s('education', 'Tutoring'),
  s('education', 'TEFL', 'TESOL', 'CELTA'),
  s('education', 'Early childhood education', 'childcare'),

  // Project and product management
  s('project-management', 'Project management'),
  s('project-management', 'Product management', 'product owner', 'product roadmap'),
  s('project-management', 'Agile', 'agile methodologies'),
  s('project-management', 'Scrum', 'Scrum Master'),
  s('project-management', 'Kanban'),
  s('project-management', 'Waterfall'),
  s('project-management', 'PMP', 'PRINCE2'),
  s('project-management', 'Stakeholder management'),
  s('project-management', 'Risk assessment'),
  s('project-management', 'Confluence'),
  s('project-management', 'Asana', 'Trello', 'Monday.com'),
  s('project-management', 'Lean', 'Six Sigma', 'Lean Six Sigma'),
  s('project-management', 'Change management'),
  s('project-management', 'Business analysis', 'requirements gathering', 'requirements analysis'),
  s('project-management', 'Process improvement'),

  // Customer support
  s('customer-support', 'Customer service'),
  s('customer-support', 'Technical support', 'IT support', 'help desk', 'helpdesk'),
  s('customer-support', 'Zendesk', 'Freshdesk', 'Intercom'),
  s('customer-support', 'ITIL', 'ServiceNow'),
  s('customer-support', 'Call center', 'call centre', 'contact center'),
  s('customer-support', 'Complaint handling'),

  // Logistics and operations
  s('logistics', 'Supply chain management', 'supply chain'),
  s('logistics', 'Logistics'),
  s('logistics', 'Procurement', 'strategic purchasing', 'sourcing strategy'),
  s('logistics', 'Inventory management', 'stock control'),
  s('logistics', 'Warehouse management', 'warehousing', 'WMS'),
  s('logistics', 'Forklift', 'forklift license', 'forklift licence'),
  s('logistics', 'Fleet management'),
  s('logistics', 'Operations management'),
  s('logistics', 'Vendor management', 'supplier management'),
  s('logistics', 'Import/export', 'customs'),
  s('logistics', 'Driving license', "driver's license", 'driving licence'),

  // Engineering (non-software)
  s('engineering', 'Mechanical engineering'),
  s('engineering', 'Electrical engineering'),
  s('engineering', 'Civil engineering'),
  s('engineering', 'Chemical engineering'),
  s('engineering', 'CAD', 'computer-aided design'),
  s('engineering', 'CATIA'),
  s('engineering', 'MATLAB', 'Simulink'),
  s('engineering', 'PLC', 'PLC programming', 'SCADA'),
  s('engineering', 'Quality control', 'quality management', 'ISO 9001'),
  s('engineering', 'Manufacturing', 'production line'),
  s('engineering', 'Maintenance', 'preventive maintenance'),
  s('engineering', 'Health and safety', 'HSE', 'EHS', 'occupational safety'),
  s('engineering', 'Construction', 'site management'),
  s('engineering', 'Welding'),
  s('engineering', 'Electronics', 'PCB design'),
  s('engineering', 'Robotics', 'automation engineering'),
  s('engineering', 'HVAC'),
  s('engineering', 'Renewable energy', 'solar energy', 'wind energy'),

  // Legal
  s('legal', 'Contract law', 'contract drafting', 'contract management'),
  s('legal', 'Corporate law'),
  s('legal', 'Compliance', 'regulatory compliance'),
  s('legal', 'Litigation'),
  s('legal', 'Legal research'),
  s('legal', 'Intellectual property', 'IP law'),
  s('legal', 'Anti-money laundering', 'AML', 'KYC'),

  // Hospitality and retail
  s('hospitality', 'Food safety', 'HACCP'),
  s('hospitality', 'Cooking', 'culinary arts', 'food preparation'),
  s('hospitality', 'Food and beverage', 'F&B', 'bartending', 'barista'),
  s('hospitality', 'Hotel management', 'front desk', 'front office'),
  s('hospitality', 'Event planning', 'event management'),
  s('hospitality', 'Point of sale', 'POS', 'cash handling'),
  s('hospitality', 'Visual merchandising', 'merchandising'),
  s('hospitality', 'Housekeeping'),
  s('hospitality', 'Travel and tourism'),

  // Writing and communication
  s('writing', 'Technical writing', 'technical documentation'),
  s('writing', 'Content writing', 'blogging'),
  s('writing', 'Editing', 'proofreading'),
  s('writing', 'Translation', 'localization', 'localisation'),
  s('writing', 'Journalism'),
  s('writing', 'Social media content', 'content creation'),

  // Office tools
  s('office', 'Microsoft Excel', 'Excel', 'MS Excel', 'spreadsheets'),
  s('office', 'Microsoft Office', 'MS Office', 'Office 365', 'Microsoft 365'),
  s('office', 'Microsoft Word', 'MS Word'),
  s('office', 'PowerPoint', 'MS PowerPoint'),
  s('office', 'Google Workspace', 'G Suite', 'Google Sheets'),
  s('office', 'Data entry'),
  s('office', 'Administration', 'administrative support', 'office management'),
  s('office', 'Scheduling', 'calendar management'),

  // Soft skills (shown, but weighted low by the scorer: every posting asks for them)
  s('soft-skills', 'Communication', 'communication skills'),
  s('soft-skills', 'Teamwork', 'team player', 'collaboration'),
  s('soft-skills', 'Leadership', 'team leadership', 'people management'),
  s('soft-skills', 'Problem solving', 'problem-solving'),
  s('soft-skills', 'Time management'),
  s('soft-skills', 'Attention to detail'),
  s('soft-skills', 'Critical thinking'),
  s('soft-skills', 'Presentation skills', 'public speaking'),
  s('soft-skills', 'Customer focus', 'customer orientation'),
  s('soft-skills', 'Adaptability', 'flexibility'),
];
