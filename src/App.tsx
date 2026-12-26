import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, BookOpen, Check, ChevronDown,
  Database, Download, FileSpreadsheet, FileText, GitCompareArrows, Info,
  LayoutDashboard, Layers3, RotateCcw, ShieldCheck, Upload, X,
} from 'lucide-react';
import {
  METRICS, metricList, compare, exportComparison, exportReport, exportResults,
  formatDelta, formatScore, importResults, summarize,
} from './domain.ts';
import type { Comparison, Metric, ResultRow } from './domain.ts';
import { sampleResults } from './sample.ts';

type Workspace = { rows: ResultRow[]; source: string; synthetic: boolean };
const storageKey = 'cohortlens-v1-workspace';
const demo: Workspace = { rows: sampleResults, source: 'Synthetic demonstration dataset', synthetic: true };
const experimentNames = (rows: ResultRow[]) => [...new Set(rows.map(r => r.experiment))];
function loadWorkspace(): Workspace {
  try {
    const stored = localStorage.getItem(storageKey);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (typeof parsed.source === 'string' && typeof parsed.synthetic === 'boolean' && Array.isArray(parsed.rows)) {
        return { rows: importResults(exportResults(parsed.rows, false)), source: parsed.source, synthetic: parsed.synthetic };
      }
    }
  } catch { /* An invalid or unavailable store is replaced by the example. */ }
  return demo;
}
function downloadFile(filename: string, contents: string, mime: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function Brand() {
  return <div className="brand"><img src="./mark.svg" alt="" /><div><strong>CohortLens</strong><span>EXPERIMENT WORKSPACE</span></div></div>;
}
function MetricCard({ label, value, detail, icon, accent }: {
  label: string; value: string; detail: string; icon: React.ReactNode; accent?: 'positive' | 'negative' | 'neutral';
}) {
  return <div className="stat-card"><div className="stat-top"><span>{label}</span><div className={`stat-icon ${accent ?? 'neutral'}`}>{icon}</div></div>
    <div className={`stat-value ${accent ?? ''}`}>{value}</div><div className="stat-detail">{detail}</div></div>;
}
function ChangeMark({ item }: { item: Comparison }) {
  if (item.improvement === null) return <span className="change missing">Missing</span>;
  const up = item.improvement > 1e-10, down = item.improvement < -1e-10;
  return <span className={`change ${up ? 'gain' : down ? 'loss' : 'even'}`}>{up ? <ArrowUpRight size={14} /> : down ? <ArrowDownRight size={14} /> : null}{formatDelta(item.delta)}</span>;
}
function ConfidenceChart({ items, metric, baseline, candidate }: { items: Comparison[]; metric: Metric; baseline: string; candidate: string }) {
  const left = 176, right = 582, width = 685, top = 31, step = 47;
  const height = top + items.length * step + 28;
  const scale = (v: number) => left + v * (right - left);
  if (!items.length) return <div className="empty-chart"><Activity size={32}/><p>No comparison rows for this metric.</p></div>;
  return <div className="chart-scroll"><svg className="cohort-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Full-scale 0 to 1 cohort comparison for ${METRICS[metric].label}. Exact scores and intervals are in the table below.`}>
    <title>{METRICS[metric].label} — {baseline} vs {candidate}</title>
    {[0, .2, .4, .6, .8, 1].map(t => <g key={t}><line x1={scale(t)} x2={scale(t)} y1={top-16} y2={height-29} stroke="#e4eae5" strokeDasharray={t===0 || t===1 ? undefined : '3 4'}/><text x={scale(t)} y={height-8} textAnchor="middle" className="axis-text">{t.toFixed(1)}</text></g>)}
    <text x={width-4} y="13" className="axis-text" textAnchor="end">RAW CHANGE</text>
    {items.map((item, i) => {
      const y = top + i * step;
      const plot = (row: ResultRow | null, color: string, cy: number) => {
        if (!row) return null;
        return <g><title>{row.experiment}: {formatScore(row.value)}; n={row.n}{row.ci_low !== null ? `; CI ${formatScore(row.ci_low)} to ${formatScore(row.ci_high)}` : ''}</title>
          {row.ci_low !== null && row.ci_high !== null && <g stroke={color} strokeWidth="1.5" opacity=".75"><line x1={scale(row.ci_low)} y1={cy} x2={scale(row.ci_high)} y2={cy}/><line x1={scale(row.ci_low)} y1={cy-4} x2={scale(row.ci_low)} y2={cy+4}/><line x1={scale(row.ci_high)} y1={cy-4} x2={scale(row.ci_high)} y2={cy+4}/></g>}
          <circle cx={scale(row.value)} cy={cy} r="5.8" stroke="white" strokeWidth="1.5" fill={color}/>
        </g>;
      };
      const txt = item.cohort.length > 23 ? item.cohort.slice(0,21)+'…' : item.cohort;
      return <g key={item.cohort}><title>{item.cohort}</title>
        <text x="0" y={y+4} className="cohort-label">{txt}</text>
        {item.baseline && item.candidate && <line x1={scale(item.baseline.value)} y1={y-5} x2={scale(item.candidate.value)} y2={y+5} stroke="#a5b7ad" strokeWidth="1.8"/>}
        {plot(item.baseline, '#a1aca9', y-5)}{plot(item.candidate, '#14795c', y+5)}
        <text x={width-4} y={y+4} textAnchor="end" className="delta-label" fill={item.improvement === null ? '#6f8079' : item.improvement > 0 ? '#14694e' : item.improvement < 0 ? '#b34d41' : '#65746c'}>{formatDelta(item.delta)}</text>
        <line x1={0} x2={width} y1={y+23} y2={y+23} stroke="#f1f3f0"/>
      </g>;
    })}
  </svg></div>;
}
function App() {
  const [workspace, setWorkspace] = useState<Workspace>(loadWorkspace);
  const experiments = useMemo(() => experimentNames(workspace.rows), [workspace]);
  const [baseline, setBaseline] = useState(experiments[0] ?? '');
  const [candidate, setCandidate] = useState(experiments[1] ?? experiments[0] ?? '');
  const availableMetrics = metricList.filter(m => workspace.rows.some(row => row.metric === m));
  const [metric, setMetric] = useState<Metric>(availableMetrics.includes('AUROC') ? 'AUROC' : availableMetrics[0] ?? 'AUROC');
  const [sort, setSort] = useState('original');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [guide, setGuide] = useState(false);
  const [storageOK, setStorageOK] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const exportWrapper = useRef<HTMLDivElement>(null);
  const isSame = baseline === candidate;
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(workspace)); setStorageOK(true); }
    catch { setStorageOK(false); }
  }, [workspace]);
  useEffect(() => {
    if (guide) dialog.current?.showModal();
    else dialog.current?.close();
  }, [guide]);
  useEffect(() => {
    if (!exportOpen) return;
    const close = (event: MouseEvent) => {
      if (!exportWrapper.current?.contains(event.target as Node)) setExportOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setExportOpen(false); };
    document.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', onKey); };
  }, [exportOpen]);
  const items = useMemo(() => {
    const list = isSame ? [] : compare(workspace.rows, baseline, candidate, metric);
    if (sort === 'delta') list.sort((a, b) => (a.improvement ?? Infinity) - (b.improvement ?? Infinity));
    if (sort === 'alphabetical') list.sort((a,b) => a.cohort.localeCompare(b.cohort));
    return list;
  }, [workspace, baseline, candidate, metric, sort, isSame]);
  const summary = summarize(items);
  const countCohorts = new Set(workspace.rows.map(row => row.cohort)).size;
  const sampleMismatch = summary.changedN > 0;
  const selectWorkspace = (next: Workspace) => {
    const names = experimentNames(next.rows);
    setWorkspace(next); setBaseline(names[0]); setCandidate(names[1] ?? names[0]);
    setMetric(metricList.find(m => next.rows.some(row => row.metric === m)) ?? 'AUROC');
    setSort('original'); setError('');
  };
  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 1_000_000) throw new Error('This file exceeds the 1 MB limit.');
      const rows = importResults(await file.text());
      if (experimentNames(rows).length < 2) throw new Error('At least two distinct experiments are needed for a comparison.');
      selectWorkspace({ rows, source: file.name, synthetic: false });
      setNotice(`${rows.length} aggregate rows imported from ${file.name}.`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Import failed.'); setNotice(''); }
  };
  const reset = () => {
    selectWorkspace(demo); setNotice('Synthetic example restored.'); setExportOpen(false);
  };
  const swap = () => { setBaseline(candidate); setCandidate(baseline); };
  const report = (kind: 'markdown' | 'csv') => {
    if (!items.length) return;
    if (kind === 'markdown') downloadFile('cohortlens-report.md', exportReport(items, metric, baseline, candidate, workspace.source), 'text/markdown;charset=utf-8');
    else downloadFile('cohortlens-comparison.csv', exportComparison(items, metric), 'text/csv;charset=utf-8');
    setExportOpen(false); setNotice('Comparison downloaded.');
  };
  return <div className="app-shell">
    <aside className="sidebar">
      <Brand/>
      <div className="sidebar-section"><span className="sidebar-label">WORKSPACE</span>
        <a className="nav-item active" href="#dashboard" aria-label="Overview"><LayoutDashboard size={19}/><span>Overview</span></a>
        <a className="nav-item" href="#cohort-breakdown" aria-label="Cohort breakdown"><GitCompareArrows size={19}/><span>Cohort breakdown</span></a>
        <button className="nav-item" aria-label="Import results" onClick={() => input.current?.click()}><Database size={19}/><span>Import results</span></button>
      </div>
      <div className="sidebar-section second"><span className="sidebar-label">RESOURCES</span>
        <button className="nav-item" onClick={() => setGuide(true)}><BookOpen size={19}/><span>Data format guide</span></button>
        <button className="nav-item" onClick={() => downloadFile('cohortlens-example.csv', exportResults(sampleResults), 'text/csv;charset=utf-8')}><FileSpreadsheet size={19}/><span>Example dataset</span></button>
      </div>
      <div className="sidebar-bottom">
        <div className="privacy-note"><div className="privacy-icon"><ShieldCheck size={18}/></div><div><strong>Local by design</strong><p>Aggregate metrics stay in your browser. No upload to a server.</p></div></div>
        <div className="sidebar-version"><span className="online-dot"/> v1.0 · Research utility</div>
      </div>
    </aside>
    <main className="main" id="dashboard">
      <div className="topbar"><div className="breadcrumb"><span>Workspace</span><ArrowRight size={13}/><strong>Experiment comparison</strong></div><div className="status-pill"><span className="online-dot"/>{workspace.synthetic ? 'Synthetic demo' : 'Imported data'}</div></div>
      <section className="page-heading"><div><div className="eyebrow"><span className="eyebrow-dot"/> RESEARCH OPERATIONS</div><h1>See the difference.</h1><p>Compare model performance across cohorts, in one clear view.</p></div>
        <div className="heading-actions"><input type="file" aria-label="Import aggregate results CSV" accept=".csv,text/csv" ref={input} onChange={importFile} className="file-input"/>
          <button className="button secondary" onClick={() => input.current?.click()}><Upload size={17}/> Import CSV</button>
          <div ref={exportWrapper} className="export-wrapper"><button className="button primary" disabled={!items.length} onClick={() => setExportOpen(!exportOpen)} aria-expanded={exportOpen}><Download size={17}/> Export report <ChevronDown size={14}/></button>
            {exportOpen && <div className="export-menu"><button onClick={() => report('markdown')}><FileText size={17}/><span>Markdown report</span></button><button onClick={() => report('csv')}><FileSpreadsheet size={17}/><span>Comparison CSV</span></button></div>}
          </div>
        </div>
      </section>
      {(notice || error || !storageOK) && <div role={error ? 'alert' : 'status'} className={`notification ${error ? 'error' : ''}`}>{error ? <Info size={17}/> : <Check size={17}/>}<span>{error || notice || 'Browser storage unavailable; this session will not persist.'}</span><button aria-label="Dismiss notification" onClick={() => { setNotice(''); setError(''); }}><X size={16}/></button></div>}
      <section className="dataset-banner"><div className="dataset-badge"><Layers3 size={20}/></div><div className="dataset-name"><strong>{workspace.source}</strong><span>{workspace.rows.length} aggregate rows · {experiments.length} experiments · {countCohorts} cohorts</span></div><span className="dataset-tag">{workspace.synthetic ? 'Illustrative, not clinical data' : 'User-supplied aggregate results'}</span>
      {!workspace.synthetic && <button className="text-button" onClick={reset}><RotateCcw size={14}/> Restore demo</button>}</section>
      <section className="selection-panel" aria-label="Experiment comparison controls">
        <div className="field"><label htmlFor="baseline">Baseline experiment</label><div className="select-wrap"><span className="select-dot gray"/><select id="baseline" value={baseline} onChange={e => setBaseline(e.target.value)}>{experiments.map(e => <option key={e}>{e}</option>)}</select><ChevronDown size={15}/></div></div>
        <button className="swap-button" aria-label="Swap baseline and candidate" title="Swap experiments" onClick={swap}><GitCompareArrows size={19}/></button>
        <div className="field"><label htmlFor="candidate">Candidate experiment</label><div className="select-wrap"><span className="select-dot green"/><select id="candidate" value={candidate} onChange={e => setCandidate(e.target.value)}>{experiments.map(e => <option key={e}>{e}</option>)}</select><ChevronDown size={15}/></div></div>
        <div className="field metric-field"><label htmlFor="metric">Evaluation metric</label><div className="select-wrap"><Activity size={16}/><select id="metric" value={metric} onChange={e => setMetric(e.target.value as Metric)}>{availableMetrics.map(m => <option value={m} key={m}>{METRICS[m].label}</option>)}</select><ChevronDown size={15}/></div></div>
      </section>
      {isSame && <div className="notification error" role="alert"><Info size={16}/><span>Choose two different experiments to compare.</span></div>}
      <section className="stats-grid" aria-label="Comparison summary">
        <MetricCard label="Matched cohorts" value={items.length ? `${summary.matched}/${items.length}` : '—'} detail={summary.missing ? `${summary.missing} missing comparison` : 'Both experiments represented'} icon={<Layers3 size={18}/>}/>
        <MetricCard label="Mean improvement" value={formatDelta(summary.meanImprovement)} detail="Unweighted; direction-adjusted" icon={<Activity size={18}/>} accent={summary.meanImprovement === null ? 'neutral' : summary.meanImprovement > 0 ? 'positive' : summary.meanImprovement < 0 ? 'negative' : 'neutral'}/>
        <MetricCard label="Cohorts improved" value={items.length ? String(summary.gains) : '—'} detail={`${METRICS[metric].better === 'higher' ? 'Higher' : 'Lower'} is better`} icon={<ArrowUpRight size={18}/>} accent="positive"/>
        <MetricCard label="Cohorts regressed" value={items.length ? String(summary.regressions) : '—'} detail="Review before conclusions" icon={<ArrowDownRight size={18}/>} accent="negative"/>
      </section>
      <section className="analysis-grid">
        <article className="panel chart-panel"><div className="panel-heading"><div><div className="panel-kicker">PERFORMANCE BY COHORT</div><h2>{METRICS[metric].label} comparison</h2><p>Point estimates and supplied confidence intervals.</p></div><span className="chart-unit">Full scale 0–1</span></div>
          <div className="legend"><span><i className="legend-dot base"/>{baseline}</span><span><i className="legend-dot cand"/>{candidate}</span><span className="legend-ci"><span/> CI whiskers</span></div>
          <ConfidenceChart items={items} metric={metric} baseline={baseline} candidate={candidate}/>
          <div className="chart-footer"><Info size={15}/><span>Raw change is candidate minus baseline (pp = 100 × score change). Interval overlap is not a significance test.</span></div>
        </article>
        <article className="panel insights-panel"><div className="panel-kicker">REVIEW FOCUS</div><h2>What changed?</h2><p>Descriptive signals to investigate, not conclusions.</p>
          <div className="insight-callout"><div className="insight-label"><span className="mini-dot"/> MOST NEEDS REVIEW</div>
            <strong>{summary.largestRegression?.cohort ?? (items.length ? 'No observed regression' : 'No match selected')}</strong>
            <div className="insight-number">{summary.largestRegression ? formatDelta(summary.largestRegression.delta) : '—'}</div><div className="insight-sub">{summary.largestRegression ? 'Raw change vs. baseline' : 'Check uncertainty and cohort comparability'}</div>
          </div>
          <div className="insight-row"><div className="insight-icon green"><ArrowUpRight size={17}/></div><div><strong>{summary.gains} improved {summary.gains===1 ? "cohort" : "cohorts"}</strong><span>{METRICS[metric].better === 'higher' ? 'Metric increased' : 'Metric decreased'}</span></div></div>
          <div className="insight-row"><div className="insight-icon orange"><Info size={17}/></div><div><strong>{summary.missing} missing · {summary.changedN} size mismatches</strong><span>Check evaluation consistency</span></div></div>
          <div className="insight-bottom">A matched label and sample count do not prove identical evaluated individuals.</div>
        </article>
      </section>
      <section className="panel table-panel" id="cohort-breakdown"><div className="table-heading"><div><div className="panel-kicker">AGGREGATE EVIDENCE</div><h2>Cohort breakdown</h2><p>Exact reported values, sample sizes and intervals.</p></div><div className="sort-control"><label htmlFor="sort">Sort:</label><select id="sort" value={sort} onChange={e => setSort(e.target.value)}><option value="original">Source order</option><option value="delta">Worst improvement first</option><option value="alphabetical">Cohort name</option></select></div></div>
        {sampleMismatch && <div className="table-warning"><Info size={16}/> Some cohorts have different reported sample counts. Interpret changes carefully.</div>}
        <div className="table-scroll"><table><thead><tr><th scope="col">Cohort</th><th scope="col"><span className="table-dot base"/> Baseline</th><th scope="col"><span className="table-dot cand"/> Candidate</th><th scope="col">Raw change</th><th scope="col">Sample check</th></tr></thead>
          <tbody>{items.map(item => <tr key={item.cohort}><th scope="row">{item.cohort}</th>{[item.baseline,item.candidate].map((row,i) => <td key={i}><span className="score">{formatScore(row?.value)}</span><span className="score-detail">{row ? `n=${row.n.toLocaleString()}${row.ci_low !== null ? ` · CI ${formatScore(row.ci_low)}–${formatScore(row.ci_high)}` : ' · No CI'}` : 'Not supplied'}</span></td>)}<td><ChangeMark item={item}/></td><td><span className={`check-label ${item.issue ? 'warn' : ''}`}>{item.issue ? <Info size={13}/> : <Check size={13}/>} {item.issue === 'missing' ? 'Missing result' : item.issue === 'sample-size' ? 'Different n' : 'Same n'}</span></td></tr>)}
          {!items.length && <tr><td colSpan={5} className="table-empty">No comparable rows. Choose a different metric or experiments.</td></tr>}</tbody>
        </table></div>
      </section>
      <footer className="footer"><span>Built for honest, reproducible aggregate analysis. Not for clinical decisions.</span><button className="text-button" onClick={() => setGuide(true)}>Method & data limits <ArrowRight size={15}/></button></footer>
    </main>
    <dialog ref={dialog} className="guide-dialog" onClose={() => setGuide(false)} onClick={e => { if(e.target === dialog.current) setGuide(false); }}><div className="dialog-content"><div className="dialog-heading"><div><div className="panel-kicker">GET STARTED</div><h2>Import aggregate results</h2></div><button className="close-button" onClick={() => setGuide(false)} aria-label="Close data format guide"><X size={22}/></button></div>
      <p>Use a CSV with one row per experiment, cohort and metric. The required columns are <code>experiment</code>, <code>cohort</code>, <code>metric</code>, <code>value</code> and <code>n</code>. Optional interval columns <code>ci_low</code> and <code>ci_high</code> must both be present or both omitted.</p>
      <pre>experiment,cohort,metric,value,n,ci_low,ci_high<br/>Reference,Site A,AUROC,0.82,500,0.78,0.86<br/>Candidate,Site A,AUROC,0.85,500,0.81,0.89</pre>
      <h3>Validation and interpretation</h3><ul><li>Allowed metrics: {metricList.join(', ')}. Values and interval bounds must be between 0 and 1. A supplied interval must contain its point estimate.</li><li>At least two experiments are required; duplicate keys and invalid rows are rejected without changing your dataset.</li><li>Keep only aggregate metrics; never import identifiers or patient-level data. Data stays in local browser storage until replaced or storage is cleared.</li><li>Positive direction-adjusted improvement always means better. Brier score is lower-is-better; all other supported metrics are higher-is-better.</li><li>Unweighted cohort means are descriptive, not pooled metrics. Neither matching counts nor interval overlap establishes statistical significance.</li></ul>
      <div className="dialog-actions"><button className="button secondary" onClick={() => downloadFile('cohortlens-example.csv',exportResults(sampleResults),'text/csv;charset=utf-8')}><Download size={17}/> Get example CSV</button><button className="button primary" onClick={() => { setGuide(false); input.current?.click(); }}><Upload size={17}/> Import my results</button></div>
    </div></dialog>
  </div>;
}
export default App;
