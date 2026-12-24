/** Tools that do the same job: any of them meets "Jenkins or an equivalent". Names are those of the skill dictionary. */
const KINDS: ReadonlyArray<readonly string[]> = [
  ['REST Assured', 'Postman', 'API testing'],
  ['Selenium', 'Playwright', 'Cypress', 'WebdriverIO', 'Robot Framework'],
  ['JUnit', 'TestNG', 'pytest', 'Jest', 'Mocha'],
  ['JMeter', 'k6', 'Gatling', 'Performance testing'],
  ['Jenkins', 'GitHub Actions', 'GitLab CI', 'Azure DevOps'],
  ['AWS', 'Azure', 'Google Cloud'],
  ['Terraform', 'Ansible'],
  ['Prometheus', 'Grafana', 'Datadog'],
  ['Jira', 'Asana'],
  ['PostgreSQL', 'MySQL', 'Microsoft SQL Server', 'Oracle Database'],
  ['Power BI', 'Tableau', 'Looker'],
  ['Snowflake', 'BigQuery', 'Databricks'],
  ['React', 'Angular', 'Vue.js', 'Svelte'],
  ['Django', 'Flask', 'FastAPI'],
  ['Kafka', 'RabbitMQ'],
  ['TensorFlow', 'PyTorch'],
  ['Java', 'C#', 'Kotlin'],
  ['Figma', 'Sketch', 'Adobe XD'],
  ['AutoCAD', 'SolidWorks', 'Revit'],
  ['QuickBooks', 'Xero', 'DATEV'],
];

/** Other skills of the same kind; empty when none is known. */
export const equivalentsOf = (skill: string): string[] =>
  KINDS.filter((kind) => kind.includes(skill)).flatMap((kind) => kind.filter((name) => name !== skill));
