import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare, summarize, importResults, exportComparison, exportReport, exportResults, parseCSV, formatDelta } from '../src/domain.ts';
import { sampleResults } from '../src/sample.ts';

const simple = 'experiment,cohort,metric,value,n\nRef,Group A,AUROC,0.8,100\nCandidate,Group A,AUROC,0.9,100';
test('synthetic fixture round trips and preserves all rows', () => {
  assert.deepEqual(importResults(exportResults(sampleResults)),sampleResults);
});
test('CSV supports BOM, CRLF, quoted commas and escaped quotes', () => {
  assert.deepEqual(parseCSV('\uFEFFfoo,bar\r\n"a,b","quote ""ok"""\r\n'),[['foo','bar'],['a,b','quote "ok"']]);
});
test('reject duplicate metric keys, malformed rows, missing required columns', () => {
  assert.throws(() => importResults(simple+'\nRef,Group A,AUROC,0.81,100'),/duplicate/);
  assert.throws(() => importResults(simple+'\nToo,few'),/expected 5/);
  assert.throws(() => importResults('experiment,cohort,metric,value\nR,A,AUROC,0.2'),/Missing required columns: n/);
  assert.throws(() => parseCSV('"bad"x,abc'),/unexpected text/);
  assert.throws(() => parseCSV('"bad'),/not closed/);
});
test('reject invalid unit scores and invalid sample counts', () => {
  assert.throws(() => importResults(simple.replace('0.9','1.1')),/0 to 1/);
  assert.throws(() => importResults(simple.replace('0.9','NaN')),/0 to 1/);
  assert.throws(() => importResults(simple.replace('0.9','')),/0 to 1/);
  assert.throws(() => importResults(simple.replace('0.9,100','0.9,0')),/positive integer/);
  assert.throws(() => importResults(simple.replace('AUROC','NOTAMETRIC')),/unsupported metric/);
});
test('optional intervals must be paired, bounded and enclose the point estimate', () => {
  assert.throws(() => importResults('experiment,cohort,metric,value,n,ci_low\nR,A,AUROC,.8,10,.7'),/both ci_low/);
  assert.throws(() => importResults('experiment,cohort,metric,value,n,ci_low,ci_high\nR,A,AUROC,.8,10,.81,.9'),/contain/);
  assert.throws(() => importResults('experiment,cohort,metric,value,n,ci_low,ci_high\nR,A,AUROC,.8,10,.7,'),/ci_high/);
  const r = importResults('experiment,cohort,metric,value,n,ci_low,ci_high\nR,A,AUROC,.8,10,,');
  assert.equal(r[0].ci_low,null); assert.equal(r[0].ci_high,null);
});
test('source and candidate use matched cohorts only and flag unequal counts', () => {
  const rows = importResults(simple+'\nRef,Missing,AUROC,0.2,10\nCandidate,Other,AUROC,0.7,21\nRef,Mismatch,AUROC,0.5,10\nCandidate,Mismatch,AUROC,0.4,12');
  const summary = summarize(compare(rows,'Ref','Candidate','AUROC'));
  assert.equal(summary.matched,2); assert.equal(summary.missing,2); assert.equal(summary.changedN,1);
  assert.equal(summary.gains,1); assert.equal(summary.regressions,1); assert.ok(Math.abs(summary.meanImprovement!) < 1e-10);
});
test('Brier correctly flips direction while preserving raw change', () => {
  const rows = importResults(simple.replaceAll('AUROC','BRIER'));
  const c = compare(rows,'Ref','Candidate','BRIER')[0];
  assert.ok(c.delta! > 0); assert.ok(c.improvement! < 0);
  assert.equal(formatDelta(c.delta),'+10.0 pp');
});
test('sample AUROC overview has four improvements, one regression', () => {
  const c = compare(sampleResults,'Reference model','Adapted model','AUROC');
  const s = summarize(c);
  assert.equal(s.gains,4); assert.equal(s.regressions,1); assert.equal(s.matched,5);
  assert.equal(s.largestRegression?.cohort,'Site C · Mixed views');
});
test('reports disclose limitations and score direction; CSV blocks formula cells', () => {
  const rows = importResults(simple.replaceAll('Group A','=SUM(1)'));
  const comparisons = compare(rows,'Ref','Candidate','AUROC');
  assert.match(exportComparison(comparisons,'AUROC'),/'=SUM\(1\)/);
  assert.match(exportReport(comparisons,'AUROC','Ref','Candidate','Synthetic'),/not a significance test/);
  assert.match(exportReport(comparisons,'AUROC','Ref','Candidate','Synthetic'),/not a pooled AUROC/);
  assert.equal(importResults(exportResults(rows,false))[0].cohort,'=SUM(1)');
});
