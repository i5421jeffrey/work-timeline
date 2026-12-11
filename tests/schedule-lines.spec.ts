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
  await expect(page.locator(".schedule-branch").first()).toHaveCSS(
    "border-top-style",
    "dashed",
  );
  await expect(page.locator(".schedule-trunk")).toHaveCSS(
    "border-left-style",
    "solid",
  );
  expect((await child.boundingBox())!.height).toBe(24);
  expect(
    (await child.locator(".resize-handle.end").boundingBox())!.height,
  ).toBe(24);
  expect((await row(page, "編寫腳本").boundingBox())!.height).toBe(40);
  expect((await row(page, "錄製畫面").boundingBox())!.height).toBe(28);
  await expect(row(page, "錄製畫面").locator(".task-label")).toHaveCSS(
    "height",
    "28px",
  );
  await expect(page.locator(".grid-day").first()).toHaveCSS("display", "none");
  await expect(row(page, "錄製畫面")).toHaveCSS("border-bottom-width", "0px");
  await page
    .getByRole("button", { name: "收合子任務 編寫腳本", exact: true })
    .click();
  await expect(page.locator(".schedule-trunk,.schedule-branch")).toHaveCount(0);
});

test("subtask DUE DATE can be dragged before today and before its former start", async ({
  page,
}) => {
  const parentDue = await row(page, "編寫腳本")
    .locator("time")
    .getAttribute("datetime");
  const siblingDue = await row(page, "確認參數")
    .locator("time")
    .getAttribute("datetime");
  await page
    .getByRole("button", { name: "新增子任務 編寫腳本", exact: true })
    .click();
  await page.getByLabel("工作名稱", { exact: true }).fill("過去期限測試");
  await page.getByLabel("工作名稱", { exact: true }).press("Enter");
  await expect(page.locator(".quick-title")).toHaveCount(0);
  const child = row(page, "過去期限測試"),
    end = child.locator(".resize-handle.end");
  const oldEnd = Date.parse(
    (await child.locator("time").getAttribute("datetime"))!,
  );
  const box = (await end.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 128, box.y + box.height / 2, {
    steps: 10,
  });
  await page.mouse.up();
  await expect
    .poll(async () =>
      Date.parse((await child.locator("time").getAttribute("datetime"))!),
    )
    .toBe(oldEnd - 2 * 86400000);
  await expect(child.locator(".resize-handle.start")).toHaveAttribute(
    "aria-valuetext",
    "2026-12-09",
  );
  await expect(child.locator(".child-overrun")).toBeVisible();
  await expect(row(page, "編寫腳本").locator("time")).toHaveAttribute(
    "datetime",
    parentDue!,
  );
  await expect(row(page, "確認參數").locator("time")).toHaveAttribute(
    "datetime",
    siblingDue!,
  );
  await expect(page.getByRole("alert")).toHaveCount(0);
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
