import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const row = (page: Page, title: string) =>
  page.locator(".task-row[data-task-id]").filter({
    has: page.getByRole("button", { name: title, exact: true }),
  });

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Desktop-only UI iteration");
  await page.clock.install({ time: new Date("2026-12-14T00:00:00+08:00") });
  await page.goto("/?workspace=1");
  await page.getByRole("button", { name: "展開工作清單", exact: true }).click();
  await page
    .getByRole("button", { name: "展開子任務 編寫腳本", exact: true })
    .click();
});

test("compact checklist replaces every child line but keeps the parent Gantt", async ({
  page,
}) => {
  const parent = row(page, "編寫腳本"),
    child = row(page, "錄製畫面");
  await expect(parent.locator(".task-bar")).toHaveCSS(
    "border-top-style",
    "solid",
  );
  await expect(page.locator(".is-checklist")).toHaveCount(6);
  await expect(
    page.locator(".is-subtask .task-bar,.schedule-trunk,.schedule-branch"),
  ).toHaveCount(0);
  await expect(
    child.getByRole("checkbox", { name: "完成子任務 錄製畫面" }),
  ).toBeChecked();
  expect((await parent.boundingBox())!.height).toBe(40);
  expect((await child.boundingBox())!.height).toBe(28);
  await expect(page.locator(".grid-day").first()).toHaveCSS("display", "none");
  await page
    .getByRole("button", { name: "收合子任務 編寫腳本", exact: true })
    .click();
  await expect(page.locator(".is-subtask")).toHaveCount(0);
});

test("checking and unchecking updates parent progress and leaf status", async ({
  page,
}) => {
  const parent = row(page, "編寫腳本"),
    child = row(page, "確認參數");
  const due = await child.locator("time").getAttribute("datetime");
  const check = child.getByRole("checkbox", {
    name: "完成子任務 確認參數",
    exact: true,
  });
  await expect(parent.locator(".subtask-count")).toHaveText("2/6");
  await check.check();
  await expect(parent.locator(".subtask-count")).toHaveText("3/6");
  await expect(parent.locator(".bar-text")).toContainText("50%");
  await expect(check).toBeEnabled();
  await check.uncheck();
  await expect(parent.locator(".subtask-count")).toHaveText("2/6");
  await expect(parent.locator(".bar-text")).toContainText("33%");
  await expect(child.locator("time")).toHaveAttribute("datetime", due!);
  await child
    .getByRole("button", { name: "編輯工作 確認參數", exact: true })
    .click();
  await expect(
    page.locator(".inline-task-editor").getByLabel("工作狀態", { exact: true }),
  ).toHaveValue("not_started");
});

test("checklist date picker edits past deadlines without changing parent or siblings", async ({
  page,
}) => {
  const parentDue = await row(page, "編寫腳本")
    .locator("time")
    .getAttribute("datetime");
  const siblingDue = await row(page, "確認異常流程")
    .locator("time")
    .getAttribute("datetime");
  const child = row(page, "確認參數");
  await child
    .getByLabel("修改 DUE DATE 確認參數", { exact: true })
    .fill("2026-12-12");
  await expect(child.locator("time")).toHaveText("12/12");
  await expect(child.locator(".checklist-due")).toHaveClass(/overdue/);
  await expect(child.locator(".task-bar,.schedule-overrun")).toHaveCount(0);
  await expect(row(page, "編寫腳本").locator("time")).toHaveAttribute(
    "datetime",
    parentDue!,
  );
  await expect(row(page, "確認異常流程").locator("time")).toHaveAttribute(
    "datetime",
    siblingDue!,
  );
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("overdue dashes remain on parents only and do not move due dates", async ({
  page,
}) => {
  const parent = row(page, "編寫腳本");
  const parentDue = await parent.locator("time").getAttribute("datetime");
  await page.clock.fastForward(10 * 86400000);
  await page.getByRole("button", { name: "月", exact: true }).click();
  const extension = parent.locator(".parent-overrun");
  await expect(extension).toBeVisible();
  await expect(extension).toHaveCSS("border-top-style", "dashed");
  await expect(page.locator(".is-subtask .schedule-overrun")).toHaveCount(0);
  await expect(row(page, "確認參數").locator(".checklist-due")).toHaveClass(
    /overdue/,
  );
  const extra = (await extension.boundingBox())!,
    planned = (await parent.locator(".task-bar").boundingBox())!,
    today = (await page.locator(".today-line").boundingBox())!;
  expect(Math.abs(extra.x - (planned.x + planned.width))).toBeLessThan(2);
  expect(Math.abs(extra.x + extra.width - today.x)).toBeLessThan(2);
  await expect(parent.locator("time")).toHaveAttribute("datetime", parentDue!);
});
