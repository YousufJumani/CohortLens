import type { ResultRow, Metric } from './domain.ts';

const groups = [
  { name: 'Site A · Frontal', n: 1240 },
  { name: 'Site B · Frontal', n: 980 },
  { name: 'Site C · Mixed views', n: 850 },
  { name: 'External holdout', n: 610 },
  { name: 'Low-prevalence cohort', n: 440 },
];
const experiments = ['Reference model', 'Adapted model', 'Pooled training'];
const values: Record<string, Record<'AUROC' | 'AUPRC' | 'BRIER', number[]>> = {
  'Reference model': { AUROC: [.842,.761,.789,.704,.815], AUPRC: [.713,.568,.609,.505,.383], BRIER: [.176,.216,.201,.239,.152] },
  'Adapted model': { AUROC: [.869,.823,.774,.792,.838], AUPRC: [.748,.644,.598,.602,.421], BRIER: [.145,.181,.215,.193,.136] },
  'Pooled training': { AUROC: [.891,.852,.833,.766,.807], AUPRC: [.781,.668,.652,.571,.397], BRIER: [.137,.167,.169,.202,.149] },
};
export const sampleResults: ResultRow[] = experiments.flatMap(experiment =>
  (Object.keys(values[experiment]) as Metric[]).flatMap(metric => groups.map((group, i) => {
    const value = values[experiment][metric as 'AUROC' | 'AUPRC' | 'BRIER'][i];
    const radius = [.018,.025,.024,.035,.031][i] * (metric === 'BRIER' ? .8 : 1);
    return {
      experiment, cohort: group.name, metric, value, n: group.n,
      ci_low: Number(Math.max(0, value - radius).toFixed(3)),
      ci_high: Number(Math.min(1, value + radius).toFixed(3)),
    };
  })),
);
