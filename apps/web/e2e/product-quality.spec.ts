import { expect, test } from "@playwright/test";

import { assertNoSeriousA11yViolations, seedWorkspace } from "./helpers";

test("@visual captures deterministic key product surfaces", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveScreenshot("landing.png", { fullPage: true });
  const seeded = await seedWorkspace(page);
  const routes: Array<[string, string]> = [
    [`/app/projects/${seeded.projectId}/overview`, "overview.png"],
    [
      `/app/projects/${seeded.projectId}/documents/${seeded.documentId}?tab=evidence&field=${seeded.fieldId}`,
      "document-workspace.png",
    ],
    [`/app/projects/${seeded.projectId}/review`, "review-queue.png"],
    [`/app/projects/${seeded.projectId}/ask`, "ask.png"],
    [`/app/projects/${seeded.projectId}/evaluations`, "evaluations.png"],
    [
      `/app/projects/${seeded.projectId}/documents/${seeded.documentId}/report`,
      "report.png",
    ],
    [new URL(seeded.shareUrl).pathname, "share.png"],
  ];
  for (const [route, name] of routes) {
    await page.goto(route);
    await page
      .locator(".loading-state")
      .waitFor({ state: "detached" })
      .catch(() => undefined);
    await expect(page).toHaveScreenshot(name, {
      fullPage: true,
      mask: [
        page.locator("time"),
        page.locator("[datetime]"),
        page.locator(".one-time-share"),
        page.locator(".report-header p:not(.eyebrow)"),
      ],
    });
  }
});

test("@a11y has no serious or critical axe findings on trust surfaces", async ({
  page,
}) => {
  await page.goto("/");
  await assertNoSeriousA11yViolations(page);
  const seeded = await seedWorkspace(page);
  for (const route of [
    `/app/projects/${seeded.projectId}/overview`,
    `/app/projects/${seeded.projectId}/documents/${seeded.documentId}?tab=evidence&field=${seeded.fieldId}`,
    `/app/projects/${seeded.projectId}/review`,
    `/app/projects/${seeded.projectId}/ask`,
    `/app/projects/${seeded.projectId}/documents/${seeded.documentId}/report`,
    new URL(seeded.shareUrl).pathname,
  ]) {
    await page.goto(route);
    await page
      .locator(".loading-state")
      .waitFor({ state: "detached" })
      .catch(() => undefined);
    await assertNoSeriousA11yViolations(page);
  }
});

test("@responsive keeps read-oriented surfaces within tablet and mobile viewports", async ({
  page,
}) => {
  const seeded = await seedWorkspace(page);
  for (const viewport of [
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    for (const route of [
      "/",
      `/app/projects/${seeded.projectId}/overview`,
      `/app/projects/${seeded.projectId}/documents`,
      `/app/projects/${seeded.projectId}/ask`,
      `/app/projects/${seeded.projectId}/documents/${seeded.documentId}/report`,
      new URL(seeded.shareUrl).pathname,
    ]) {
      await page.goto(route);
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth + 1,
          ),
        )
        .toBeTruthy();
    }
  }
});
