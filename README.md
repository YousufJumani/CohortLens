<div align="center">

<img width="80" alt="CohortLens icon" src="public/mark.svg" />

# CohortLens

**Make cohort-level model evaluation clear, comparable and reproducible.**

A local-first research utility for comparing aggregate ML experiment metrics, visualizing supplied uncertainty, flagging inconsistent cohorts, and exporting transparent reports.

![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6)
![React](https://img.shields.io/badge/React-frontend-23899b)
![Python](https://img.shields.io/badge/Python-stdlib-386f55)
![Data](https://img.shields.io/badge/Data-synthetic%20demo-7d9a68)

</div>

![CohortLens desktop dashboard with synthetic aggregate results](docs/dashboard.png)

## Try it offline

**[Download the portable demo (ZIP)](https://github.com/YousufJumani/CohortLens/raw/refs/heads/main/demo/CohortLens-offline.zip)**

Extract the ZIP and open `CohortLens.html` in a current desktop browser. The full dashboard, synthetic dataset, CSV import and report exports work locally without Node.js, Python, a login, a server or an internet connection. Browser policies for local files may restrict persistent storage, so export your work before closing the tab.

## Why build this?

Model averages alone can conceal cohort-level regressions. A model might improve on one dataset while getting worse on another. CohortLens consolidates aggregate results across runs into an inspectable comparison, keeping reported confidence intervals, missing results and unequal sample counts visible.

The included dataset is **synthetic**, created purely to demonstrate the workflow. It is not a real evaluation, clinical evidence, or an example of model deployment.

## What it does

- Import aggregate results from CSV; validate required columns, duplicate experiment/cohort/metric keys, bounded scores, sample counts, and optional confidence intervals.
- Compare any two experiments across AUROC, AUPRC, Brier score, accuracy, F1, sensitivity and specificity.
- Inspect cohort-level point estimates and supplied intervals on a consistent **0–1 axis**.
- View direction-adjusted improvement, with lower Brier score treated as better. Missing rows and differing sample counts are flagged.
- Filter metrics, swap baseline/candidate, and sort cohorts by worst improvement or name.
- Export the comparison as Markdown with interpretation caveats or detailed CSV, including original reported values and intervals.
- Persist the aggregate workspace locally in the browser. No server upload, external LLM service, or API keys.
- Optionally use the dependency-free Python CLI to calculate aggregate metrics from locally authorized binary prediction rows.

<img width="310" alt="Mobile CohortLens dashboard" src="docs/mobile.png" />

## Run locally

Requires Node.js 24 (LTS), npm, and optionally Python 3.10+ for the standalone CLI.

```bash
git clone https://github.com/YousufJumani/CohortLens.git
cd CohortLens
npm ci
npm run dev
```

Open the address shown by Vite. To verify the production build:

```bash
npm run build
npm run preview
```

To reproduce the portable ZIP from the production build:

```bash
npm run build
python tools/build_offline.py
```

The generator inlines the built JavaScript, CSS and logo, and produces a reproducible archive at `demo/CohortLens-offline.zip`. The offline browser test extracts an independently generated archive, disables the network, opens the HTML directly, imports aggregate data and verifies report download.

The generated `dist/` directory is a self-contained static site. It can be served from a static host, including GitHub Pages, with no backend. The app makes no third-party requests during normal use. Local browser storage retains the dataset; this is not a service-worker-based offline PWA.

## Import format

Click **Import CSV** in the application, or download the example dataset from its sidebar. Each row must identify one experiment, cohort and metric.

```csv
experiment,cohort,metric,value,n,ci_low,ci_high
Reference,Site A,AUROC,0.82,500,0.78,0.86
Candidate,Site A,AUROC,0.85,500,0.81,0.89
Reference,Site B,BRIER,0.19,300,,
Candidate,Site B,BRIER,0.16,300,,
```

Required columns: `experiment`, `cohort`, `metric`, `value`, `n`. The optional `ci_low` and `ci_high` may be blank, but a supplied interval must be complete and contain its point estimate. Extra columns are ignored. At least two experiments are needed, values must be 0–1, and the file is limited to 1 MB / 2,000 rows.

Supported metric identifiers: `AUROC`, `AUPRC`, `BRIER`, `ACCURACY`, `F1`, `SENSITIVITY`, `SPECIFICITY`.

### From prediction scores (Python)

The local CLI reads two binary classes and probabilities grouped by experiment and cohort. It produces the same aggregate CSV schema without retaining labels or scores in its output:

```bash
python tools/aggregate_predictions.py examples/synthetic-predictions.csv /tmp/cohort-results.csv
```

Import `cohort-results.csv` into the dashboard. The CLI computes tie-aware Mann–Whitney AUROC, average precision (stored as AUPRC/AP, not trapezoidal PR area), and Brier score. For one-class groups, AUROC and AP are omitted rather than invented. It does not calculate confidence intervals. Only use prediction files you are authorized to process; the CLI requires no patient identifiers and never uses a network.

## Architecture

![CohortLens data flow, from local prediction aggregation to on-device comparison reports](docs/architecture.svg)

| Module | Responsibility |
| :--- | :--- |
| `src/domain.ts` | Dependency-free CSV parsing, validation, comparison, summary and export |
| `src/sample.ts` | Explicitly synthetic demonstration cohorts and metrics |
| `src/App.tsx` | Responsive React dashboard, SVG chart, import/export controls and local storage |
| `tools/aggregate_predictions.py` | Standard-library Python local score-to-metric aggregation |
| `tools/build_offline.py` | Reproducible offline ZIP packager |
| `tests/` | Domain, statistical aggregation, offline packaging and browser interaction tests |

## Quality checks

```bash
npm ci
npm run build
npm test
python -m unittest discover -s tests -p 'test_*.py'
npx playwright install chromium
npm run test:e2e
```

The JavaScript tests cover CSV edge cases, invalid data, missing/mismatched cohorts, lower-is-better metrics, and spreadsheet formula injection protection. Python tests check perfect, reversed and tied scores, explicit pair enumeration, missing classes and invalid input. Browser tests cover the interactive comparison, a real report download, atomic import failures, persistence, the data guide, and the mobile layout.

## Interpretation and privacy

- A raw change is the candidate score minus the baseline score. “pp” displays the change multiplied by 100 on the 0–1 score scale; it is not a relative percent.
- The direction-adjusted mean is an **unweighted mean over matched cohorts**, not pooled AUROC or a patient-weighted estimate.
- Matching labels and sample counts do not prove that the same individuals, selection criteria, or splits were evaluated.
- Confidence intervals are displayed exactly as supplied. Neither overlap nor non-overlap is a statistical significance test. The app does not infer confidence intervals for differences.
- The included synthetic metrics and intervals are illustrative. This project is not a diagnostic medical device and must not be used for clinical decisions.
- Imported data remains in the browser's local storage until replaced or site storage is cleared. Never import identifiable or confidential patient-level data. The exported comparison includes the aggregate data you supplied.

## Next steps

- Schema versioning and additional comparison dimensions such as seed and dataset version.
- Optional paired bootstrap support using explicitly authorized predictions and documented sampling assumptions.
- Provenance manifests and reproducible experiment bundle validation.

---

Built as a portfolio research utility by Yousaf Nasurullah with AI-assisted implementation and testing; all demo data is synthetic.
