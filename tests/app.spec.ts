import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("region", { name: /工作甘特圖/ })).toBeVisible();
});

test("Vercel-inspired monochrome theme preserves semantic status colors", async ({
  page,
}) => {
  await expect(page.locator(".workspace")).toHaveCSS(
    "background-color",
    "rgb(0, 0, 0)",
  );
  await expect(page.locator(".heading-actions .primary")).toHaveCSS(
    "background-color",
    "rgb(237, 237, 237)",
  );
  await expect(page.locator(".heading-actions .primary")).toHaveCSS(
    "color",
    "rgb(10, 10, 10)",
  );
  await expect(page.locator(".today-line")).toHaveCSS(
    "background-color",
    "rgb(229, 72, 77)",
  );
  await page.getByRole("button", { name: "新增工作", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCSS(
    "background-color",
    "rgb(10, 10, 10)",
  );
});

test("today is centered, manual browsing pauses following, today restores it", async ({
  page,
}) => {
  const chart = page.getByRole("region", { name: /工作甘特圖/ });
  const centered = () =>
    chart.evaluate((el) => {
      const line = el.querySelector(".today-line")!.getBoundingClientRect();
      const bounds = el.getBoundingClientRect();
      const fixedWidth = el
        .querySelector(".fixed-label")!
        .getBoundingClientRect().width;
      return Math.abs(
        line.left -
          (bounds.left + fixedWidth + (el.clientWidth - fixedWidth) / 2),
      );
    });
  await expect.poll(centered).toBeLessThan(3);
  await chart.evaluate((el) => {
    el.scrollLeft += 600;
  });
  await expect(page.locator(".workspace-footer")).toContainText("手動瀏覽");
  await page.getByRole("button", { name: "回到今天" }).click();
  await expect.poll(centered).toBeLessThan(3);
  await expect(page.locator(".workspace-footer")).toContainText("跟隨今天");
});

test("create, edit progress, complete and delete a task", async ({ page }) => {
  await page.getByRole("button", { name: "新增工作", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("工作名稱", { exact: true }).fill("測試工作 A");
  await dialog
    .getByLabel("所屬專案", { exact: true })
    .selectOption({ label: "RCM" });
  await dialog
    .getByLabel("負責人", { exact: true })
    .selectOption({ label: "自己" });
  await dialog.getByLabel("完成百分比").fill("35");
  await dialog.getByLabel("新增進度紀錄").fill("等待設備確認");
  await dialog.getByRole("button", { name: "儲存工作" }).click();
  await expect(dialog).not.toBeVisible();
  await page.getByRole("button", { name: /測試工作 A.*RCM/ }).click();
  await expect(dialog.getByText("等待設備確認", { exact: true })).toBeVisible();
  await expect(dialog.getByLabel("完成百分比")).toHaveValue("35");
  await dialog.getByRole("button", { name: "標記完成" }).click();
  await dialog.getByRole("button", { name: "儲存工作" }).click();
  await page.getByRole("button", { name: /測試工作 A.*RCM/ }).click();
  await expect(dialog.getByLabel("完成百分比")).toHaveValue("100");
  await expect(dialog.getByLabel("工作狀態")).toHaveValue("completed");
  await dialog.getByRole("button", { name: "刪除工作", exact: true }).click();
  await dialog.getByRole("button", { name: "確認刪除" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole("button", { name: /測試工作 A/ })).toHaveCount(0);
});

test("search, filter and switch scales without altering tasks", async ({
  page,
}) => {
  await page.getByLabel("搜尋工作").fill("設備訊息");
  await expect(page.locator(".task-label")).toHaveCount(1);
  await page.getByRole("button", { name: "月", exact: true }).click();
  await expect(page.locator(".task-label")).toHaveCount(1);
  await page.getByRole("button", { name: "日", exact: true }).click();
  await page.getByRole("button", { name: "清除", exact: true }).click();
  await page.getByLabel("篩選狀態").selectOption("waiting");
  await expect(page.locator(".task-label")).toHaveCount(1);
  await expect(page.locator(".task-label")).toContainText("追蹤廠商報價");
});

test("manage projects and assignees and preserve archive associations", async ({
  page,
}, info) => {
  await page
    .getByRole("button", {
      name: info.project.name !== "desktop" ? "專案" : "專案管理",
      exact: true,
    })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("名稱", { exact: true }).fill("新專案");
  await dialog.getByRole("button", { name: "新增", exact: true }).click();
  const row = dialog.locator(".manager-list>div").filter({ hasText: "新專案" });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "封存" }).click();
  await expect(row).toContainText("已封存");
  await dialog.getByRole("button", { name: "關閉" }).click();
  await page
    .getByRole("button", {
      name: info.project.name !== "desktop" ? "負責人" : "負責人管理",
      exact: true,
    })
    .click();
  await dialog.getByLabel("名稱", { exact: true }).fill("新廠商");
  await dialog.getByLabel("類型").selectOption("vendor");
  await dialog.getByRole("button", { name: "新增", exact: true }).click();
  await expect(dialog.locator(".manager-list")).toContainText("新廠商");
});

test("mobile has no document overflow and accessible keyboard editor", async ({
  page,
}) => {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.locator(".task-label").first().focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
});

test("crossing midnight keeps today centered and moves unchanged tasks left", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-10T23:59:50+08:00") });
  await page.reload();
  const bar = page
    .locator(".task-bar")
    .filter({ hasText: "確認系統導入範圍與需求" });
  await expect(bar).toBeVisible();
  const left = await bar.evaluate((el) => parseFloat(el.style.left));
  await page.clock.fastForward(40_000);
  await expect(page.locator(".today-label")).toContainText("12/11");
  await expect
    .poll(() => bar.evaluate((el) => parseFloat(el.style.left)))
    .toBe(left - 64);
  await page
    .getByRole("button", { name: /確認系統導入範圍與需求.*RCM/ })
    .click();
  await expect(
    page.getByRole("dialog").getByLabel("預計開始", { exact: true }),
  ).toHaveValue("2026-12-05T00:00");
});

test("manual browsing survives zoom after using return to today", async ({
  page,
}) => {
  const chart = page.getByRole("region", { name: /工作甘特圖/ });
  await page.getByRole("button", { name: "回到今天" }).click();
  await chart.evaluate((el) => {
    el.scrollLeft += 800;
  });
  await expect(page.locator(".workspace-footer")).toContainText("手動瀏覽");
  await page.getByRole("button", { name: "月", exact: true }).click();
  await expect(page.locator(".workspace-footer")).toContainText("手動瀏覽");
  const distance = await chart.evaluate((el) => {
    const line = el.querySelector(".today-line")!.getBoundingClientRect();
    const bounds = el.getBoundingClientRect();
    const fixed = el
      .querySelector(".fixed-label")!
      .getBoundingClientRect().width;
    return Math.abs(
      line.left - (bounds.left + fixed + (el.clientWidth - fixed) / 2),
    );
  });
  expect(distance).toBeGreaterThan(150);
});

test("desktop drag adjusts schedule and persists on reopening editor", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop",
    "Touch uses precise form editing instead of dragging",
  );
  const bar = page
    .locator(".task-bar")
    .filter({ hasText: "確認系統導入範圍與需求" });
  const bounds = await bar.boundingBox();
  expect(bounds).not.toBeNull();
  const startX = Math.max(
    bounds!.x + 12,
    (await page.locator(".gantt").boundingBox())!.x + 350,
  );
  await page.mouse.move(startX, bounds!.y + 15);
  await page.mouse.down();
  await page.mouse.move(startX + 64, bounds!.y + 15, { steps: 10 });
  await page.mouse.up();
  await page
    .getByRole("button", { name: /確認系統導入範圍與需求.*RCM/ })
    .click();
  await expect(page.getByRole("dialog").locator(".history")).toContainText(
    "調整排程",
  );
});
