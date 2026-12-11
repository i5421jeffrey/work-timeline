import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const row = (page: Page, title: string) =>
  page.locator(".task-row[data-task-id]").filter({
    has: page.getByRole("button", { name: title, exact: true }),
  });

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Desktop-only UI iteration");
  await page.clock.install({ time: new Date("2026-12-11T00:00:00+08:00") });
  await page.goto("/");
  await page
    .getByRole("button", { name: "展開子任務 編寫腳本", exact: true })
    .click();
});

test("outlined parents connect to thin child lines without reducing hit areas", async ({
  page,
}) => {
  const parent = row(page, "編寫腳本").locator(".task-bar");
  const child = row(page, "錄製畫面").locator(".task-bar");
  await expect(parent).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(parent).toHaveCSS("border-top-style", "solid");
  await expect(child).toHaveCSS("border-top-width", "0px");
  await expect(child.locator(".bar-text")).toHaveCSS("display", "none");
  await expect(page.locator(".schedule-trunk")).toHaveCount(1);
  await expect(page.locator(".schedule-branch")).toHaveCount(6);
  expect((await child.boundingBox())!.height).toBe(30);
  expect(
    (await child.locator(".resize-handle.end").boundingBox())!.height,
  ).toBe(30);
  await page
    .getByRole("button", { name: "收合子任務 編寫腳本", exact: true })
    .click();
  await expect(page.locator(".schedule-trunk,.schedule-branch")).toHaveCount(0);
});

test("red dashed overruns end at today without changing the original DUE DATE", async ({
  page,
}) => {
  const parent = row(page, "編寫腳本");
  const child = row(page, "確認參數");
  const parentDue = await parent.locator("time").getAttribute("datetime");
  const childDue = await child.locator("time").getAttribute("datetime");
  await page.clock.fastForward(10 * 86400000);
  await page.getByRole("button", { name: "月", exact: true }).click();
  const extension = parent.locator(".parent-overrun");
  await expect(extension).toBeVisible();
  await expect(extension).toHaveCSS("border-top-style", "dashed");
  await expect(extension).toHaveCSS("border-top-color", "rgb(255, 99, 105)");
  await expect(extension).toHaveCSS("pointer-events", "none");
  await expect(child.locator(".child-overrun")).toHaveCSS(
    "border-top-style",
    "dashed",
  );
  await expect(parent.locator(".task-bar")).toHaveCSS(
    "border-top-style",
    "solid",
  );
  await expect(row(page, "錄製畫面").locator(".schedule-overrun")).toHaveCount(
    0,
  );
  const extra = (await extension.boundingBox())!;
  const planned = (await parent.locator(".task-bar").boundingBox())!;
  const today = (await page.locator(".today-line").boundingBox())!;
  expect(Math.abs(extra.x - (planned.x + planned.width))).toBeLessThan(2);
  expect(Math.abs(extra.x + extra.width - today.x)).toBeLessThan(2);
  await expect(parent.locator("time")).toHaveAttribute("datetime", parentDue!);
  await expect(child.locator("time")).toHaveAttribute("datetime", childDue!);
});
