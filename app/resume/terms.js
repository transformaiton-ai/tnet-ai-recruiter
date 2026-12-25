// Skill names: which words count as a skill claim, other spellings of the same skill, and which skills
// truthfully include a broader one (someone who built GitHub Actions pipelines has done CI/CD).
const { norm, words } = require('../text');

const LEXICON = `java javascript typescript python c# c++ golang rust ruby php kotlin swift scala perl r matlab cobol jcl fortran abap vba bash powershell groovy lua dart elixir haskell sql pl/sql t-sql nosql graphql html css sass
react angular vue svelte next.js node.js express django flask fastapi spring hibernate .net asp.net rails laravel jquery bootstrap tailwind redux webpack flutter android ios xamarin unity unreal
aws azure gcp google cloud lambda ec2 s3 dynamodb redshift snowflake bigquery databricks kubernetes docker terraform ansible puppet chef helm openshift linux unix windows server vmware jenkins github actions gitlab circleci travis bamboo teamcity azure devops argocd ci/cd devops mlops
postgresql mysql oracle sql server db2 mongodb redis cassandra elasticsearch neo4j sqlite mariadb kafka rabbitmq spark hadoop airflow dbt etl flink hive mainframe cics vsam ims
playwright selenium cypress appium puppeteer testcafe webdriverio cucumber specflow testng junit pytest jest mocha katalon tosca ranorex uft qtp postman rest assured soapui karate jmeter gatling k6 locust loadrunner browserstack sauce labs testrail zephyr xray qtest bdd tdd api testing performance testing load testing security testing penetration testing mobile testing accessibility testing test automation manual testing regression testing
jira confluence trello asana servicenow salesforce sap workday hubspot marketo zendesk tableau power bi looker excel vba sharepoint figma sketch photoshop illustrator indesign autocad solidworks revit quickbooks netsuite peoplesoft
machine learning deep learning nlp llm rag langchain tensorflow pytorch scikit-learn pandas numpy computer vision prompt engineering mcp ai agents generative ai data science data engineering statistics
splunk datadog grafana prometheus new relic dynatrace pagerduty siem soc nmap burp suite wireshark metasploit iam okta oauth saml zero trust
agile scrum kanban safe waterfall itil six sigma lean pmp cissp cism ceh istqb csm cpa cfa shrm phr hipaa gdpr sox pci fda gxp iso 27001 soc 2 hl7 fhir
seo sem google analytics google ads adobe analytics a/b testing crm erp p&l microservices rest soap grpc websockets blockchain embedded rtos plc fpga verilog cad gis`.split(/\n/).flatMap(l => tokens(l));
// The list above is written as running text; multi-word names are joined here.
function tokens(line) {
  const multi = ['google cloud', 'windows server', 'github actions', 'azure devops', 'sql server', 'rest assured', 'sauce labs', 'api testing', 'performance testing', 'load testing', 'security testing', 'penetration testing', 'mobile testing', 'accessibility testing', 'test automation', 'manual testing', 'regression testing', 'power bi', 'machine learning', 'deep learning', 'computer vision', 'prompt engineering', 'ai agents', 'generative ai', 'data science', 'data engineering', 'new relic', 'burp suite', 'zero trust', 'six sigma', 'iso 27001', 'soc 2', 'google analytics', 'google ads', 'adobe analytics', 'a/b testing'];
  const out = []; let rest = ' ' + line + ' ';
  for (const m of multi) if (rest.includes(' ' + m + ' ')) { out.push(m); rest = rest.replace(' ' + m + ' ', ' '); }
  return out.concat(rest.split(/\s+/).filter(Boolean));
}
// Everyday words that are also product names: only a claim when written like a name (Excel, not excel).
const CASED = new Set(['r', 'swift', 'go', 'chef', 'puppet', 'spark', 'express', 'spring', 'unity', 'sketch', 'excel', 'react', 'lean', 'safe', 'rest', 'soap', 'soc', 'rag', 'cad', 'ims', 'unreal', 'rails', 'hive', 'helm', 'looker', 'jest', 'mocha', 'karate', 'express', 'agile', 'rust', 'ruby', 'dart', 'locust', 'embedded', 'statistics', 'bamboo', 'zephyr', 'xray', 'sap', 'flask', 'workday', 'oracle', 'windows', 'angular', 'bash', 'lambda', 'terraform', 'redux', 'scala', 'android', 'waterfall']);

const ALIASES = [
  ['ci/cd', 'cicd', 'ci cd', 'continuous integration', 'continuous delivery', 'continuous deployment', 'continuous integration/continuous deployment', 'ci', 'build pipelines'], ['javascript', 'js', 'ecmascript'], ['typescript', 'ts'], ['kubernetes', 'k8s'], ['postgresql', 'postgres'], ['amazon web services', 'aws'], ['google cloud', 'gcp', 'google cloud platform'],
  ['node.js', 'nodejs', 'node'], ['next.js', 'nextjs'], ['.net', 'dotnet', 'asp.net'], ['quality assurance', 'qa'], ['quality control', 'qc'], ['test automation', 'automated testing', 'automation testing', 'qa automation', 'automated tests'], ['api testing', 'api tests', 'api test automation', 'rest api testing'], ['user interface', 'ui'], ['user experience', 'ux'], ['rest', 'rest api', 'rest apis', 'restful', 'restful apis'],
  ['machine learning', 'ml'], ['artificial intelligence', 'ai'], ['large language models', 'llm', 'llms', 'large language model'], ['retrieval augmented generation', 'rag'], ['behavior driven development', 'bdd'], ['test driven development', 'tdd'], ['sql server', 'mssql', 'ms sql'], ['microsoft excel', 'excel', 'ms excel'], ['selenium', 'selenium webdriver', 'webdriver'], ['golang', 'go'], ['react', 'react.js', 'reactjs'], ['vue', 'vue.js', 'vuejs'], ['human resources', 'hr'], ['customer relationship management', 'crm'], ['load testing', 'performance testing'], ['regression testing', 'regression tests', 'regression suite'], ['jira', 'atlassian jira'], ['agile', 'agile methodology', 'agile methodologies'], ['software testing', 'software quality'], ['mainframe', 'mainframes', 'z/os'], ['mobile testing', 'mobile app testing'], ['project management professional', 'pmp'],
];
const IMPLIES = {
  'github actions': ['ci/cd', 'devops'], jenkins: ['ci/cd'], gitlab: ['ci/cd', 'git'], circleci: ['ci/cd'], 'azure devops': ['ci/cd'], bamboo: ['ci/cd'], teamcity: ['ci/cd'], argocd: ['ci/cd'],
  playwright: ['test automation', 'ui testing', 'end-to-end testing', 'web testing'], selenium: ['test automation', 'ui testing', 'web testing'], cypress: ['test automation', 'ui testing', 'web testing'], appium: ['test automation', 'mobile testing'], webdriverio: ['test automation'], 'rest assured': ['api testing', 'test automation'], postman: ['api testing'], soapui: ['api testing'],
  postgresql: ['sql', 'databases'], mysql: ['sql', 'databases'], 'sql server': ['sql', 'databases'], oracle: ['databases'], db2: ['sql', 'databases'], sql: ['databases'], snowflake: ['sql'], jmeter: ['performance testing', 'load testing'], k6: ['performance testing', 'load testing'], gatling: ['performance testing', 'load testing'], locust: ['performance testing'], loadrunner: ['performance testing', 'load testing'],
  react: ['javascript', 'frontend'], angular: ['typescript', 'frontend'], 'spring': ['java'], django: ['python'], flask: ['python'], fastapi: ['python', 'rest'], pytest: ['python'], junit: ['java'], testng: ['java'], cobol: ['mainframe'], jcl: ['mainframe'], cics: ['mainframe'], scrum: ['agile'], kanban: ['agile'], aws: ['cloud'], azure: ['cloud'], 'google cloud': ['cloud'], kubernetes: ['containers'], docker: ['containers'], github: ['git'], bitbucket: ['git'],
  'api testing': ['software testing'], 'test automation': ['software testing', 'quality assurance'],
};

const key = s => norm(String(s).replace(/[()]/g, ' ').replace(/[/&-]/g, ' '));
const aliasOf = new Map(); ALIASES.forEach(list => list.forEach(a => aliasOf.set(key(a), list)));
const spellings = term => { const k = key(term); return [...new Set([k, ...(aliasOf.get(k) || []).map(key)])]; };
const pad = text => ' ' + key(text) + ' ';
const mentions = (padded, term) => spellings(term).some(s => s && padded.includes(' ' + s + ' '));

// Can this person truthfully claim the term, given the text of their confirmed facts?
function has(profilePad, term) {
  if (mentions(profilePad, term)) return true;
  const want = new Set(spellings(term));
  for (const [skill, broader] of Object.entries(IMPLIES)) if (broader.some(b => spellings(b).some(x => want.has(x))) && mentions(profilePad, skill)) return true;
  return false;
}
// Skill names a sentence claims.
function claims(text) {
  const low = pad(text), raw = String(text), out = [];
  for (const t of LEXICON) {
    const k = key(t); if (!k || !low.includes(' ' + k + ' ')) continue;
    if (CASED.has(t) && !new RegExp(`(?<![\\w])(${t[0].toUpperCase()}${esc(t.slice(1))}|${esc(t.toUpperCase())})(?![\\w])`).test(raw.replace(/^\W*\w+/, m => (t.length > 3 && m.trim().toLowerCase() === t ? ' ' : m)))) continue;
    out.push(t);
  }
  return out;
}
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

module.exports = { LEXICON, spellings, mentions, has, claims, pad, key, words };
