import { test, expect } from '@playwright/test';

test('demo comparison, metric change, swap, and report download', async ({page}) => {
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'See the difference.'})).toBeVisible();
  await expect(page.getByText('4 improved cohorts')).toBeVisible();
  await expect(page.getByRole('rowheader',{name:'Site C · Mixed views'})).toBeVisible();
  await page.getByLabel('Evaluation metric').selectOption('BRIER');
  await expect(page.getByRole('heading',{name:'Brier score comparison'})).toBeVisible();
  await expect(page.getByText('4 improved cohorts')).toBeVisible();
  await page.getByRole('button',{name:'Swap baseline and candidate'}).click();
  await expect(page.getByText('1 improved cohort')).toBeVisible();
  await page.getByRole('button',{name:'Export report'}).click();
  const waitDownload = page.waitForEvent('download');
  await page.getByRole('button',{name:'Markdown report'}).click();
  const download = await waitDownload;
  expect(download.suggestedFilename()).toBe('cohortlens-report.md');
});
test('valid CSV imports; malformed upload is atomic; refresh persists; reset restores demo', async ({page}) => {
  await page.goto('/');
  const file = page.getByLabel('Import aggregate results CSV');
  await file.setInputFiles({name:'custom.csv',mimeType:'text/csv',buffer:Buffer.from('experiment,cohort,metric,value,n\nOld,Cohort 1,AUROC,0.6,100\nNew,Cohort 1,AUROC,0.7,110\nOld,Cohort 2,AUROC,0.4,50')});
  await expect(page.getByText('custom.csv',{exact:true})).toBeVisible();
  await expect(page.getByText('1 missing · 1 size mismatches')).toBeVisible();
  await expect(page.getByText('Different n',{exact:true})).toBeVisible();
  await expect(page.getByText('Missing result',{exact:true})).toBeVisible();
  await file.setInputFiles({name:'broken.csv',mimeType:'text/csv',buffer:Buffer.from('experiment,cohort,metric,value,n\nOld,A,AUROC,4,10')});
  await expect(page.getByRole('alert')).toContainText('0 to 1');
  await expect(page.getByText('custom.csv',{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByText('custom.csv',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Restore demo'}).click();
  await expect(page.getByText('Synthetic demonstration dataset')).toBeVisible();
});
test('data guide, full mobile layout and no external requests', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const network: string[] = [];
  page.on('request',req=>{if (!req.url().startsWith('http://127.0.0.1:4173')) network.push(req.url());});
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'See the difference.'})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('button',{name:'Method & data limits'}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('never import identifiers');
  await page.getByRole('button',{name:'Close data format guide'}).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  expect(network).toEqual([]);
});
