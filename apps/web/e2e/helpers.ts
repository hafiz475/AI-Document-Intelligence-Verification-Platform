import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const apiBase = process.env.PLAYWRIGHT_API_URL ?? "http://localhost:8000";

export interface SeededWorkspace {
  projectId: string;
  documentId: string;
  fieldId: string;
  runId: string;
  shareUrl: string;
}

async function json<T>(
  response: Awaited<ReturnType<APIRequestContext["get"]>>,
): Promise<T> {
  expect(response.ok(), await response.text()).toBeTruthy();
  return response.json() as Promise<T>;
}

export async function developmentLogin(page: Page) {
  const response = await page.request.post(
    `${apiBase}/api/v1/auth/development/login`,
    {
      data: {
        subject: "phase2-playwright",
        email: "phase2@localhost",
        display_name: "Phase 2 Test",
      },
    },
  );
  expect(response.ok(), await response.text()).toBeTruthy();
}

async function waitFor<T>(
  load: () => Promise<T>,
  complete: (value: T) => boolean,
) {
  let latest = await load();
  for (let attempt = 0; attempt < 90 && !complete(latest); attempt += 1) {
    await new Promise((resolveWait) => setTimeout(resolveWait, 1_000));
    latest = await load();
  }
  expect(complete(latest)).toBeTruthy();
  return latest;
}

export async function seedWorkspace(page: Page): Promise<SeededWorkspace> {
  await developmentLogin(page);
  const project = await json<{ id: string }>(
    await page.request.post(`${apiBase}/api/v1/projects`, {
      data: {
        name: "Phase 2 deterministic browser workspace",
        description: "Synthetic Playwright data only",
      },
    }),
  );
  const file = readFileSync(
    resolve(
      process.cwd(),
      "../../sample-data/sample-wind-turbine-inspection.txt",
    ),
  );
  const document = await json<{ id: string }>(
    await page.request.post(
      `${apiBase}/api/v1/projects/${project.id}/documents`,
      {
        multipart: {
          file: {
            name: "phase2-synthetic-inspection.txt",
            mimeType: "text/plain",
            buffer: file,
          },
        },
      },
    ),
  );
  await waitFor(
    async () =>
      json<{ status: string }>(
        await page.request.get(
          `${apiBase}/api/v1/projects/${project.id}/documents/${document.id}`,
        ),
      ),
    (item) => item.status === "READY",
  );
  const run = await json<{ id: string }>(
    await page.request.post(
      `${apiBase}/api/v1/projects/${project.id}/documents/${document.id}/extractions`,
    ),
  );
  const completedRun = await waitFor(
    async () =>
      json<{ status: string; fields: Array<{ id: string }> }>(
        await page.request.get(
          `${apiBase}/api/v1/projects/${project.id}/documents/${document.id}/extractions/${run.id}`,
        ),
      ),
    (item) => item.status === "COMPLETED",
  );
  const fieldId = completedRun.fields[0]?.id;
  expect(fieldId).toBeTruthy();
  await json(
    await page.request.patch(
      `${apiBase}/api/v1/projects/${project.id}/documents/${document.id}/extractions/${run.id}/fields/${fieldId}/review`,
      {
        data: { decision: "VERIFIED" },
      },
    ),
  );
  const embedding = await json<{ id: string }>(
    await page.request.post(
      `${apiBase}/api/v1/projects/${project.id}/documents/${document.id}/embeddings`,
    ),
  );
  await waitFor(
    async () =>
      json<Array<{ id: string; status: string }>>(
        await page.request.get(
          `${apiBase}/api/v1/projects/${project.id}/documents/${document.id}/embeddings`,
        ),
      ),
    (items) =>
      items.some(
        (item) => item.id === embedding.id && item.status === "COMPLETED",
      ),
  );
  const shared = await json<{ url: string }>(
    await page.request.post(
      `${apiBase}/api/v1/projects/${project.id}/documents/${document.id}/report-shares`,
      {
        data: {
          expires_in_days: 1,
          sections: {
            document_metadata: true,
            verified_fields: true,
            corrected_fields: true,
            rejected_fields: false,
            evidence_snippets: true,
            review_history: false,
            rag_answers: false,
            citations: false,
            evaluation_summary: false,
          },
        },
      },
    ),
  );
  return {
    projectId: project.id,
    documentId: document.id,
    fieldId,
    runId: run.id,
    shareUrl: shared.url,
  };
}

export async function assertNoSeriousA11yViolations(page: Page) {
  const { default: AxeBuilder } = await import("@axe-core/playwright");
  const results = await new AxeBuilder({ page }).analyze();
  expect(
    results.violations.filter((item) =>
      ["serious", "critical"].includes(item.impact ?? ""),
    ),
  ).toEqual([]);
}
