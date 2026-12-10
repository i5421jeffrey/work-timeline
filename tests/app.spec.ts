import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("region", { name: /工作甘特圖/ })).toBeVisible();
});
async function addTask(page: Page, title: string) {
  await page.getByRole("button", { name: "新增工作", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".inline-task-editor")).toHaveCount(0);
  await page.getByLabel("工作名稱", { exact: true }).fill(title);
  await page.getByLabel("工作名稱", { exact: true }).press("Enter");
  await expect(page.locator(".quick-title")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: `編輯工作 ${title}`, exact: true }),
  ).toBeEnabled();
}
async function editTask(page: Page, title: string) {
  await page
    .getByRole("button", { name: `編輯工作 ${title}`, exact: true })
    .click();
  await expect(page.locator(".inline-task-editor")).toBeVisible();
  return page.locator(".inline-task-editor");
}

test("compact chrome reserves most of the viewport for the chart", async ({
  page,
}, info) => {
  const chart = await page.locator(".timeline-wrap").boundingBox();
  expect(chart!.y).toBeLessThan(info.project.name === "desktop" ? 120 : 180);
  expect(chart!.height / page.viewportSize()!.height).toBeGreaterThan(0.7);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(page.locator(".summary,.page-heading,.demo-banner")).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("button", { name: "示範 · 重整重置" }),
  ).toBeVisible();
  await expect(page.locator(".workspace")).toHaveCSS(
    "background-color",
    "rgb(0, 0, 0)",
  );
  await expect(page.locator(".add-task")).toHaveCSS(
    "background-color",
    "rgb(237, 237, 237)",
  );
});

test("today stays centered and manual browsing pauses following", async ({
  page,
}) => {
  const chart = page.getByRole("region", { name: /工作甘特圖/ });
  const distance = () =>
    chart.evaluate((el) => {
      const line = el.querySelector(".today-line")!.getBoundingClientRect();
      const bounds = el.getBoundingClientRect(),
        fixed = el.querySelector(".fixed-label")!.getBoundingClientRect().width;
      return Math.abs(
        line.left - (bounds.left + fixed + (el.clientWidth - fixed) / 2),
      );
    });
  await expect.poll(distance).toBeLessThan(3);
  await chart.evaluate((el) => {
    el.scrollLeft += 600;
  });
  await expect(page.locator(".workspace-footer")).toContainText("手動瀏覽");
  await page.getByRole("button", { name: "今天", exact: true }).click();
  await expect.poll(distance).toBeLessThan(3);
  await chart.evaluate((el) => {
    el.scrollLeft += 800;
  });
  await page.getByRole("button", { name: "月", exact: true }).click();
  await expect(page.locator(".workspace-footer")).toContainText("手動瀏覽");
  expect(await distance()).toBeGreaterThan(150);
});

test("quick add, inline edit, progress, completion and deletion without a drawer", async ({
  page,
}) => {
  await addTask(page, "測試工作 A");
  const editor = await editTask(page, "測試工作 A");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const left = await page.locator(".task-left.is-editing").boundingBox();
  const form = await editor.boundingBox();
  expect(form!.x).toBeGreaterThanOrEqual(left!.x);
  expect(form!.width).toBeLessThanOrEqual(left!.width);
  await editor
    .getByLabel("所屬專案", { exact: true })
    .selectOption({ label: "RCM" });
  await editor
    .getByLabel("負責人", { exact: true })
    .selectOption({ label: "自己" });
  await editor.getByLabel("完成百分比").fill("35");
  await editor.getByLabel("新增進度紀錄").fill("等待設備確認");
  await editor.getByRole("button", { name: "儲存工作" }).click();
  await expect(editor).toHaveCount(0);
  await editTask(page, "測試工作 A");
  await expect(editor.getByText("等待設備確認", { exact: true })).toBeVisible();
  await expect(editor.getByLabel("完成百分比")).toHaveValue("35");
  await editor.getByRole("button", { name: "標記完成" }).click();
  await editor.getByRole("button", { name: "儲存工作" }).click();
  await editTask(page, "測試工作 A");
  await expect(editor.getByLabel("完成百分比")).toHaveValue("100");
  await expect(editor.getByLabel("工作狀態")).toHaveValue("completed");
  await editor.getByRole("button", { name: "刪除工作", exact: true }).click();
  await editor.getByRole("button", { name: "確認刪除" }).click();
  await expect(editor).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "編輯工作 測試工作 A" }),
  ).toHaveCount(0);
});

test("search and optional filters including project health and stage", async ({
  page,
}) => {
  await page.getByLabel("搜尋工作").fill("設備訊息");
  await expect(page.locator(".task-label")).toHaveCount(1);
  await page.getByRole("button", { name: /^篩選/ }).click();
  await page.getByRole("button", { name: "清除", exact: true }).click();
  await page.getByLabel("篩選 DR 階段").selectOption("4");
  await page.getByLabel("篩選專案健康").selectOption("3");
  await expect(page.locator(".task-label")).toHaveCount(1);
  await expect(page.locator(".task-label")).toContainText("驗證資料串接");
  await page.getByRole("button", { name: "清除", exact: true }).click();
  await page.getByLabel("篩選狀態").selectOption("waiting");
  await expect(page.locator(".task-label")).toHaveCount(1);
  await expect(page.locator(".task-label")).toContainText("追蹤廠商報價");
  await page.getByRole("button", { name: "月", exact: true }).click();
  await expect(page.locator(".task-label")).toHaveCount(1);
});

test("project manager uses exact DR codes and retains archived associations", async ({
  page,
}) => {
  const manage = page.getByRole("button", { name: "專案管理", exact: true });
  await ((await manage.count()) > 1 ? manage.last() : manage).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "新增專案", exact: true }).click();
  await dialog.getByLabel("專案名稱", { exact: true }).fill("新專案");
  await dialog.getByLabel("DR 階段", { exact: true }).selectOption("4");
  await dialog.getByLabel("專案健康狀態", { exact: true }).selectOption("3");
  await dialog.getByLabel("候選方案").fill("方案 A / 方案 B");
  await dialog.getByLabel("決策日期").fill("2026-12-20");
  await dialog.getByRole("button", { name: "儲存專案" }).click();
  const row = dialog.locator(".manager-list>div").filter({ hasText: "新專案" });
  await expect(row).toContainText("△ DR4-3");
  await row.getByRole("button", { name: "封存" }).click();
  await expect(row).toContainText("已封存");
  await row.getByRole("button", { name: "恢復" }).click();
  await expect(row).toContainText("DR4-3");
  await dialog.getByRole("button", { name: "關閉" }).click();
});

test("project health and gated stage advancement can be edited inside the left list", async ({
  page,
}) => {
  await page.getByRole("button", { name: "△ DR4-3", exact: true }).click();
  const editor = page.locator(".inline-panel .project-editor");
  await expect(editor).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await editor.getByLabel("專案健康狀態", { exact: true }).selectOption("4");
  await expect(editor.getByLabel("DR 階段", { exact: true })).toHaveValue("4");
  await editor.getByLabel("DR 階段", { exact: true }).selectOption("5");
  await editor.getByRole("button", { name: "儲存專案" }).click();
  await expect(editor.getByRole("alert")).toContainText("Gate");
  await editor.getByLabel("確認已通過前一階段 Gate").check();
  await editor.getByRole("button", { name: "儲存專案" }).click();
  await expect(editor).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "× DR5-4", exact: true }),
  ).toBeVisible();
});

test("crossing midnight moves unchanged tasks left, not their dates", async ({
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
  const editor = await editTask(page, "確認系統導入範圍與需求");
  await expect(editor.getByLabel("預計開始", { exact: true })).toHaveValue(
    "2026-12-05T00:00",
  );
});

test("quick-added work supports drag move and both resize handles", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "desktop",
    "Touch edits precise dates in the left list",
  );
  await addTask(page, "拖曳測試");
  const editor = await editTask(page, "拖曳測試");
  const beforeStart = await editor
    .getByLabel("預計開始", { exact: true })
    .inputValue();
  const beforeEnd = await editor
    .getByLabel("預計完成", { exact: true })
    .inputValue();
  await editor.getByRole("button", { name: "取消", exact: true }).click();
  const bar = page.locator(".task-bar").filter({ hasText: "拖曳測試" });
  async function drag(locator: ReturnType<Page["locator"]>, delta: number) {
    const box = (await locator.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      box.x + box.width / 2 + delta,
      box.y + box.height / 2,
      { steps: 8 },
    );
    await page.mouse.up();
    await expect(page.locator(".add-task")).toBeEnabled();
  }
  await drag(bar, 64);
  await drag(bar.locator(".resize-handle.end"), 64);
  await drag(bar.locator(".resize-handle.start"), -64);
  await editTask(page, "拖曳測試");
  await expect(editor.getByLabel("預計開始", { exact: true })).toHaveValue(
    beforeStart,
  );
  const afterEnd = await editor
    .getByLabel("預計完成", { exact: true })
    .inputValue();
  expect(Date.parse(afterEnd) - Date.parse(beforeEnd)).toBe(2 * 86400000);
  await expect(editor.locator(".history")).toContainText("調整排程");
});

test("keyboard opens and closes inline editing without a modal", async ({
  page,
}) => {
  await page.locator(".task-title").first().focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".inline-task-editor")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator(".inline-task-editor")).toHaveCount(0);
});

test("a newly inserted default work can be resized immediately without naming or a form", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "Mouse-only gesture");
  await page.getByRole("button", { name: "新增工作", exact: true }).click();
  await expect(page.locator(".quick-title")).toBeVisible();
  const bar = page.locator(".task-bar").filter({ hasText: "新工作" });
  const handle = (await bar.locator(".resize-handle.end").boundingBox())!;
  await page.mouse.move(handle.x + 3, handle.y + 15);
  await page.mouse.down();
  await page.mouse.move(handle.x + 67, handle.y + 15, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator(".quick-title")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".inline-task-editor")).toHaveCount(0);
  await expect.poll(async () => (await bar.boundingBox())!.width).toBe(128);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("dragging while editing preserves unsaved notes without reverting the schedule", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "Mouse-only gesture");
  await addTask(page, "同步拖曳測試");
  const editor = await editTask(page, "同步拖曳測試");
  await editor.getByLabel("最新進度說明").fill("保留尚未儲存的進度");
  const before = await editor
    .getByLabel("預計完成", { exact: true })
    .inputValue();
  const handle = page
    .locator(".task-bar")
    .filter({ hasText: "同步拖曳測試" })
    .locator(".resize-handle.end");
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + 3, box.y + 15);
  await page.mouse.down();
  await page.mouse.move(box.x + 67, box.y + 15, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(
      async () =>
        Date.parse(
          await editor.getByLabel("預計完成", { exact: true }).inputValue(),
        ) - Date.parse(before),
    )
    .toBe(86400000);
  await expect(editor.getByLabel("最新進度說明")).toHaveValue(
    "保留尚未儲存的進度",
  );
  await editor.getByRole("button", { name: "儲存工作" }).click();
  await editTask(page, "同步拖曳測試");
  await expect(editor.getByLabel("最新進度說明")).toHaveValue(
    "保留尚未儲存的進度",
  );
});
