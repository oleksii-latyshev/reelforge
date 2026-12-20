// Prints the Lighthouse runs in .lighthouseci/ as a Markdown table, for the PR comment and the job page.
import { readdirSync, readFileSync } from 'node:fs';

type Report = {
  finalDisplayedUrl: string;
  categories: Record<string, { title: string; score: number | null }>;
  audits: Record<string, { displayValue?: string }>;
};

const FOLDER = '.lighthouseci';
const VITALS = {
  LCP: 'largest-contentful-paint',
  TBT: 'total-blocking-time',
  CLS: 'cumulative-layout-shift',
};

const read = (file: string) => JSON.parse(readFileSync(`${FOLDER}/${file}`, 'utf8'));
const files = readdirSync(FOLDER);
const runs: Report[] = files.filter((file) => /^lhr-.*\.json$/.test(file)).map(read);
const speed = (run: Report) => run.categories.performance?.score ?? 0;
const median = runs.sort((a, b) => speed(a) - speed(b))[Math.floor(runs.length / 2)];
if (!median) throw new Error(`No Lighthouse runs in ${FOLDER}`);

const links: Record<string, string> = files.includes('links.json') ? read('links.json') : {};
const link = Object.values(links)[0];
const row = (cells: string[]) => `| ${cells.join(' | ')} |`;

const categories = Object.values(median.categories);
const points = categories.map(({ score }) => {
  const value = Math.round((score ?? 0) * 100);
  return `${value === 100 ? '🟢' : '🔴'} ${value}`;
});
const vitals = Object.values(VITALS).map((id) => median.audits[id]?.displayValue ?? 'n/a');
const heads = [...categories.map(({ title }) => title), ...Object.keys(VITALS)];

process.stdout.write(`### Lighthouse: landing page

${row(heads)}
${row(heads.map(() => ':---:'))}
${row([...points, ...vitals])}

Mobile, the median of ${runs.length} runs.${link ? ` [Full report](${link}), kept for a few days.` : ''}
`);
