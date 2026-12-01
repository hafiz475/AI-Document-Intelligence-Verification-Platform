import { expect, test } from "@playwright/test";

test("@e2e completes the core trust workflow and revokes a public share", async ({
  browser,
  page,
}) => {
  await page.goto("/app");
  await page.getByRole("button", { name: "Sign in to demo" }).click();
  await page.getByRole("link", { name: "Create project" }).click();
  await page.getByLabel("Project name").fill(`Phase 2 UI ${Date.now()}`);
  await page.getByLabel("Description").fill("Synthetic E2E data only");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(
    page.getByText("Project overview", { exact: true }),
  ).toBeVisible();
  const projectId = page.url().match(/projects\/([^/]+)/)?.[1];
  expect(projectId).toBeTruthy();

  await page.getByRole("link", { name: "Documents", exact: true }).click();
  await page
    .locator('input[type="file"]')
    .setInputFiles("../../sample-data/sample-wind-turbine-inspection.txt");
  await expect(
    page.getByText("Upload accepted. Processing has been queued."),
  ).toBeVisible();
  await expect
    .poll(
      async () => {
        const response = await page.request.get(
          `http://localhost:8000/api/v1/projects/${projectId}/document-index?limit=10&offset=0`,
        );
        const body = (await response.json()) as {
          items: Array<{ status: string }>;
        };
        return body.items[0]?.status;
      },
      { timeout: 90_000 },
    )
    .toBe("READY");
  await page.reload();
  await page.getByRole("link", { name: "Open workspace" }).first().click();
  await page.getByRole("button", { name: "Extraction" }).click();
  await page.getByRole("button", { name: "Run AI Extraction" }).click();
  await expect(page.getByText("COMPLETED").first()).toBeVisible({
    timeout: 90_000,
  });
  await page.getByRole("button", { name: "Verify" }).first().click();

  await page.getByRole("button", { name: "Overview" }).click();
  await page.getByRole("button", { name: "Generate Embeddings" }).click();
  await expect(
    page.locator("section.embedding-panel").getByText("READY", { exact: true }),
  ).toBeVisible({ timeout: 90_000 });
  await page.getByRole("link", { name: "Search" }).click();
  await page
    .getByPlaceholder("Ask what evidence exists in these documents…")
    .fill("Blade A coating chip");
  await page.getByRole("button", { name: "Search evidence" }).click();
  await expect(
    page.getByRole("link", { name: "Open source evidence" }).first(),
  ).toBeVisible();
  await page.getByRole("link", { name: "Ask AssureAI" }).click();
  await page
    .getByLabel("Question", { exact: true })
    .fill("Blade A coating chip");
  await page.getByRole("button", { name: "Ask AssureAI" }).click();
  await expect(
    page.locator("article").getByText("SUPPORTED", { exact: true }),
  ).toBeVisible({ timeout: 90_000 });
  await page
    .getByLabel("Question", { exact: true })
    .fill("What is the CEO's private home address?");
  await page.getByRole("button", { name: "Ask AssureAI" }).click();
  await expect(
    page.locator("article").getByText("INSUFFICIENT EVIDENCE", { exact: true }),
  ).toBeVisible({ timeout: 90_000 });
  await page.getByRole("link", { name: "Evaluations" }).click();
  await expect(
    page.getByRole("heading", { name: "Evaluation dashboard" }),
  ).toBeVisible();

  const index = await page.request.get(
    `http://localhost:8000/api/v1/projects/${projectId}/document-index?limit=10&offset=0`,
  );
  const documentId = ((await index.json()) as { items: Array<{ id: string }> })
    .items[0].id;
  await page.goto(`/app/projects/${projectId}/documents/${documentId}/report`);
  await expect(
    page.getByRole("heading", { name: "Secure sharing" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Create secure link" }).click();
  const shareUrl = await page.locator(".one-time-share code").textContent();
  expect(shareUrl).toBeTruthy();
  const anonymous = await browser.newContext();
  const sharedPage = await anonymous.newPage();
  await sharedPage.goto(shareUrl!);
  await expect(sharedPage.getByText("read-only shared report")).toBeVisible();
  await expect(
    sharedPage.getByText("This external view is read-only."),
  ).toBeVisible();
  await anonymous.close();
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByText("REVOKED", { exact: true })).toBeVisible();
  const revokedContext = await browser.newContext();
  const revokedPage = await revokedContext.newPage();
  await revokedPage.goto(shareUrl!);
  await expect(
    revokedPage.getByText("This link may be invalid, expired, or revoked."),
  ).toBeVisible();
  await revokedContext.close();
});
