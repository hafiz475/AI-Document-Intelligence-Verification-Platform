# Testing AssureAI

## Repository validation

Backend CI runs Ruff check/format, mypy, pytest, pip-audit, fresh SQLite/PostgreSQL
migrations, and historical upgrade paths. Frontend CI runs npm audit, Prettier, ESLint,
TypeScript, Vitest, and the production build. Compose, Gitleaks, Trivy filesystem/image,
and runtime image scans remain separate required jobs.

## Browser tests

Playwright requires the deterministic Compose stack:

```bash
ASSUREAI_AI_PROVIDER=development ASSUREAI_EMBEDDING_PROVIDER=development docker compose up -d --build
cd apps/web
npx playwright install chromium
npm run test:browser
```

Available subsets are `test:e2e`, `test:visual`, `test:a11y`, and `test:responsive`.
Tests create synthetic projects/documents and never use production data. CI retains
screenshots, traces, videos, and the HTML report only on failure.

The core flow covers login, project creation, upload/READY, extraction, review,
embeddings/search, supported and unsupported Q&A, evaluation navigation, report, public
share, revocation, and subsequent denial. Visual coverage captures landing, overview,
document evidence, review, Q&A, evaluation, authenticated report, and shared report.
Axe rejects serious/critical findings on six trust surfaces. Responsive checks use
768×1024 and 390×844 viewports and assert no page-level horizontal overflow.

Automated axe checks are regression aids, not WCAG certification. Screenshot baselines
must be updated only after intentional review with `npx playwright test --grep @visual
--update-snapshots`; never auto-approve unexplained diffs.
