import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

test('portable build works from file with network disabled and supports report and CSV import', async ({ page, context }) => {
  const directory = mkdtempSync(join(tmpdir(), 'cohortlens-offline-test-'));
  const zip = join(directory, 'demo.zip');
  try {
    execFileSync('python', ['tools/build_offline.py', '--output', zip]);
    execFileSync('python', ['-m', 'zipfile', '-e', zip, directory]);
    const requests: string[] = [];
    page.on('request', request => {
      if (/^https?:/i.test(request.url())) requests.push(request.url());
    });
    await context.setOffline(true);
    await page.goto(pathToFileURL(join(directory, 'CohortLens.html')).href);
    await expect(page.getByRole('heading', { name: 'See the difference.' })).toBeVisible();
    await expect(page.getByText('4 improved cohorts')).toBeVisible();
    await expect(page.getByRole('rowheader', { name: 'Site C · Mixed views' })).toBeVisible();
    await page.getByLabel('Evaluation metric').selectOption('BRIER');
    await expect(page.getByRole('heading', { name: 'Brier score comparison' })).toBeVisible();
    await page.getByLabel('Import aggregate results CSV').setInputFiles({
      name: 'offline-results.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('experiment,cohort,metric,value,n\nRef,Offline cohort,AUROC,0.61,20\nCandidate,Offline cohort,AUROC,0.71,20'),
    });
    await expect(page.getByRole('rowheader', { name: 'Offline cohort' })).toBeVisible();
    await page.getByRole('button', { name: 'Export report' }).click();
    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Markdown report' }).click();
    expect((await pending).suggestedFilename()).toBe('cohortlens-report.md');
    expect(requests).toEqual([]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
