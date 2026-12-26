export const METRICS = {
  AUROC: { label: 'AUROC', description: 'ROC area', better: 'higher' },
  AUPRC: { label: 'AUPRC', description: 'Precision–recall area', better: 'higher' },
  BRIER: { label: 'Brier score', description: 'Mean squared probability error', better: 'lower' },
  ACCURACY: { label: 'Accuracy', description: 'Correct prediction proportion', better: 'higher' },
  F1: { label: 'F1', description: 'Harmonic mean of precision and recall', better: 'higher' },
  SENSITIVITY: { label: 'Sensitivity', description: 'True-positive rate', better: 'higher' },
  SPECIFICITY: { label: 'Specificity', description: 'True-negative rate', better: 'higher' },
} as const;
export type Metric = keyof typeof METRICS;
export const metricList = Object.keys(METRICS) as Metric[];
export interface ResultRow {
  experiment: string;
  cohort: string;
  metric: Metric;
  value: number;
  n: number;
  ci_low: number | null;
  ci_high: number | null;
}
export interface Comparison {
  cohort: string;
  baseline: ResultRow | null;
  candidate: ResultRow | null;
  delta: number | null;
  improvement: number | null;
  issue: 'missing' | 'sample-size' | null;
}
const columns = ['experiment', 'cohort', 'metric', 'value', 'n', 'ci_low', 'ci_high'] as const;
const EPS = 1e-10;

export function parseCSV(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', quoted = false, closedQuote = false;
  const text = source.replace(/^\uFEFF/, '');
  const finishField = () => { row.push(field); field = ''; closedQuote = false; };
  const finishRow = () => {
    finishField();
    if (row.some(c => c.trim() !== '')) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i+1] === '"') { field += '"'; i++; }
        else { quoted = false; closedQuote = true; }
      } else field += ch;
      continue;
    }
    if (ch === ',') finishField();
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i+1] === '\n') i++;
      finishRow();
    } else if (ch === '"' && !field && !closedQuote) quoted = true;
    else if (ch === '"' || closedQuote) throw new Error('Malformed CSV: unexpected text beside a quoted cell.');
    else field += ch;
  }
  if (quoted) throw new Error('Malformed CSV: an opening quote was not closed.');
  if (field || row.length || closedQuote) finishRow();
  return rows;
}
function finiteUnit(value: string, name: string, line: number): number {
  const num = Number(value);
  if (!value.trim() || !Number.isFinite(num) || num < 0 || num > 1) {
    throw new Error(`Row ${line}: ${name} must be a numeric value from 0 to 1.`);
  }
  return num;
}
export function importResults(csv: string): ResultRow[] {
  if (csv.length > 1_000_000) throw new Error('CSV exceeds the 1 MB text limit.');
  const [header, ...records] = parseCSV(csv);
  if (!header) throw new Error('CSV is empty.');
  const keys = header.map(c => c.trim().toLowerCase());
  const required = columns.slice(0, 5);
  if (new Set(keys).size !== keys.length) throw new Error('CSV contains duplicate header names.');
  const missing = required.filter(c => !keys.includes(c));
  if (missing.length) throw new Error(`Missing required columns: ${missing.join(', ')}.`);
  if (keys.includes('ci_low') !== keys.includes('ci_high')) throw new Error('Provide both ci_low and ci_high columns or omit both.');
  if (!records.length) throw new Error('No result rows found.');
  if (records.length > 2_000) throw new Error('A maximum of 2,000 aggregate result rows is supported.');
  const unique = new Set<string>();
  return records.map((record, index) => {
    const line = index + 2;
    if (record.length !== keys.length) throw new Error(`Row ${line}: expected ${keys.length} cells, found ${record.length}.`);
    const get = (field: string) => (record[keys.indexOf(field)] ?? '').trim();
    const experiment = get('experiment'), cohort = get('cohort');
    if (!experiment || !cohort || experiment.length > 100 || cohort.length > 100 || /[\r\n]/.test(experiment+cohort)) {
      throw new Error(`Row ${line}: experiment and cohort must be nonempty single-line labels up to 100 characters.`);
    }
    const metric = get('metric').toUpperCase() as Metric;
    if (!Object.hasOwn(METRICS, metric)) throw new Error(`Row ${line}: unsupported metric "${get('metric')}".`);
    const value = finiteUnit(get('value'), 'value', line);
    const n = Number(get('n'));
    if (!get('n') || !Number.isSafeInteger(n) || n <= 0) throw new Error(`Row ${line}: n must be a positive integer.`);
    const hasInterval = Boolean(get('ci_low') || get('ci_high'));
    const ci_low = hasInterval ? finiteUnit(get('ci_low'), 'ci_low', line) : null;
    const ci_high = hasInterval ? finiteUnit(get('ci_high'), 'ci_high', line) : null;
    if (ci_low !== null && ci_high !== null && (ci_low > value || ci_high < value)) {
      throw new Error(`Row ${line}: confidence interval must contain the reported value.`);
    }
    const key = JSON.stringify([experiment, cohort, metric]);
    if (unique.has(key)) throw new Error(`Row ${line}: duplicate experiment/cohort/metric combination.`);
    unique.add(key);
    return { experiment, cohort, metric, value, n, ci_low, ci_high };
  });
}
export function compare(rows: ResultRow[], baselineName: string, candidateName: string, metric: Metric): Comparison[] {
  const base = new Map<string, ResultRow>(), candidate = new Map<string, ResultRow>();
  for (const row of rows) {
    if (row.metric !== metric) continue;
    if (row.experiment === baselineName) base.set(row.cohort, row);
    if (row.experiment === candidateName) candidate.set(row.cohort, row);
  }
  return [...new Set([...base.keys(), ...candidate.keys()])].map(cohort => {
    const baseline = base.get(cohort) ?? null, chosen = candidate.get(cohort) ?? null;
    const raw = baseline && chosen ? chosen.value - baseline.value : null;
    const delta = raw === null ? null : Math.abs(raw) < EPS ? 0 : raw;
    return {
      cohort, baseline, candidate: chosen, delta,
      improvement: delta === null ? null : delta * (METRICS[metric].better === 'higher' ? 1 : -1),
      issue: !baseline || !chosen ? 'missing' : baseline.n !== chosen.n ? 'sample-size' : null,
    };
  });
}
export function summarize(comparisons: Comparison[]) {
  const matched = comparisons.filter(c => c.improvement !== null);
  return {
    matched: matched.length,
    missing: comparisons.length - matched.length,
    gains: matched.filter(c => c.improvement! > EPS).length,
    regressions: matched.filter(c => c.improvement! < -EPS).length,
    changedN: matched.filter(c => c.issue === 'sample-size').length,
    meanImprovement: matched.length ? matched.reduce((sum, c) => sum + c.improvement!, 0) / matched.length : null,
    largestRegression: matched.filter(c => c.improvement! < -EPS).sort((a, b) => a.improvement! - b.improvement!)[0] ?? null,
  };
}
export function formatScore(value: number | null | undefined) { return value == null ? '—' : value.toFixed(3); }
export function formatDelta(value: number | null | undefined) {
  if (value == null) return '—';
  const pp = value * 100;
  return `${Math.abs(pp) < 0.05 ? '0.0' : `${pp > 0 ? '+' : ''}${pp.toFixed(1)}`} pp`;
}
function escapeCSV(value: string | number | null, protectFormula = true) {
  if (value === null) return '';
  let text = String(value);
  if (protectFormula && typeof value === 'string' && /^[\s\t\r]*[=+\-@]/.test(text)) text = "'" + text;
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}
export function exportResults(rows: ResultRow[], protectFormula = true) {
  return [columns.join(','), ...rows.map(row => columns.map(c => escapeCSV(row[c], protectFormula)).join(','))].join('\r\n') + '\r\n';
}
export function exportComparison(rows: Comparison[], metric: Metric) {
  const keys = ['cohort','metric','baseline_experiment','baseline_value','baseline_n','baseline_ci_low','baseline_ci_high','candidate_experiment','candidate_value','candidate_n','candidate_ci_low','candidate_ci_high','raw_delta','direction_adjusted_improvement','comparison_note'];
  return [keys.join(','), ...rows.map(c => [
    c.cohort, metric, c.baseline?.experiment ?? null, c.baseline?.value ?? null, c.baseline?.n ?? null,
    c.baseline?.ci_low ?? null, c.baseline?.ci_high ?? null, c.candidate?.experiment ?? null,
    c.candidate?.value ?? null, c.candidate?.n ?? null, c.candidate?.ci_low ?? null, c.candidate?.ci_high ?? null,
    c.delta === null ? null : Number(c.delta.toFixed(10)), c.improvement === null ? null : Number(c.improvement.toFixed(10)), c.issue ?? '',
  ].map(value => escapeCSV(value)).join(','))].join('\r\n') + '\r\n';
}
function md(text: string) { return text.replace(/[\\|`*_<>]/g, '\\$&').replace(/[\r\n]/g, ' '); }
function markdownCell(row: ResultRow | null) {
  return row ? `${formatScore(row.value)} (n=${row.n})${row.ci_low !== null ? `; CI ${formatScore(row.ci_low)}–${formatScore(row.ci_high)}` : ''}` : 'Missing';
}
export function exportReport(comparisons: Comparison[], metric: Metric, baseline: string, candidate: string, source: string) {
  const s = summarize(comparisons);
  const direction = METRICS[metric].better;
  return [
    '# CohortLens comparison report', '', `Data source: ${md(source)}`, `Metric: ${METRICS[metric].label} (${direction} is better)`,
    `Baseline: ${md(baseline)}`, `Candidate: ${md(candidate)}`, '', '## Summary', '',
    `- Matched cohorts: ${s.matched}/${comparisons.length}`, `- Improved: ${s.gains}; regressed: ${s.regressions}; missing: ${s.missing}`,
    `- Mean direction-adjusted change (unweighted): ${formatDelta(s.meanImprovement)}`, `- Matched cohorts with unequal sample counts: ${s.changedN}`,
    '', '## Cohort breakdown', '', '| Cohort | Baseline | Candidate | Raw change (candidate - baseline) | Note |',
    '| --- | --- | --- | --- | --- |', ...comparisons.map(c => `| ${md(c.cohort)} | ${markdownCell(c.baseline)} | ${markdownCell(c.candidate)} | ${formatDelta(c.delta)} | ${c.issue === 'missing' ? 'Missing row' : c.issue === 'sample-size' ? 'Different sample counts' : 'Matched labels/counts only'} |`),
    '', '## Interpretation limits', '', '- This is a descriptive comparison of user-supplied aggregate metrics, not a causal or statistical significance analysis.',
    '- Equal cohort labels and counts do not establish that the same individuals were evaluated; unequal counts are flagged.',
    '- Confidence intervals are displayed as supplied; overlap or non-overlap is not a significance test.',
    '- The unweighted cohort mean is not a pooled AUROC or patient-weighted metric.', '- Do not use this report for clinical decisions.', '',
  ].join('\n');
}
