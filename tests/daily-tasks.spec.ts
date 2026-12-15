import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const row = (page: Page, title: string) =>
  page
    .locator(".daily-row")
    .filter({
      has: page.getByRole("button", {
        name: `編輯每日任務 ${title}`,
        exact: true,
      }),
    });
async function add(page: Page, title: string, urgency = "today", time = "") {
  await page.getByLabel("每日任務名稱", { exact: true }).fill(title);
  await page
    .getByLabel("每日任務急迫程度", { exact: true })
    .selectOption(urgency);
  await page.getByLabel("今日完成時間", { exact: true }).fill(time);
  await page.getByRole("button", { name: "加入今日任務", exact: true }).click();
  await expect(row(page, title)).toBeVisible();
  await expect(page.getByLabel("每日任務名稱", { exact: true })).toHaveValue(
    "",
  );
  return row(page, title);
}
async function setState(page: Page, title: string, state: string) {
  await row(page, title).locator("button.daily-state-chip").click();
  await page.getByRole("option", { name: state, exact: true }).click();
  await expect(
    page.getByRole("listbox", { name: `選擇任務狀態 ${title}`, exact: true }),
  ).toHaveCount(0);
}
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-15T12:00:00+08:00") });
  await page.goto("/");
  await page
    .getByRole("button", { name: "開啟今日任務清單", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "今日任務清單", exact: true }),
  ).toBeVisible();
});

test("daily capture groups immediate/today work, supports precise deadlines, and has no completion checkboxes", async ({
  page,
}) => {
  const task = await add(page, "立刻處理測試", "immediate", "15:30");
  await expect(
    page
      .locator(".daily-group-immediate")
      .getByRole("button", { name: "編輯每日任務 立刻處理測試", exact: true }),
  ).toBeVisible();
  await expect(task.locator("time")).toHaveText("今天 15:30");
  await expect(page.locator(".daily-view").getByRole("checkbox")).toHaveCount(
    0,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "新增每日任務", exact: true }).click();
  await expect(page.getByLabel("每日任務名稱", { exact: true })).toBeFocused();
  await setState(page, "立刻處理測試", "無方向");
  await expect(
    page
      .locator(".daily-group-waiting")
      .getByRole("button", { name: "編輯每日任務 立刻處理測試", exact: true }),
  ).toBeVisible();
  await expect(task.locator("button.daily-state-chip")).toHaveCSS(
    "color",
    "rgb(255, 99, 105)",
  );
  await setState(page, "立刻處理測試", "已完成");
  await expect(
    page
      .locator(".daily-group-completed")
      .getByRole("button", { name: "編輯每日任務 立刻處理測試", exact: true }),
  ).toBeVisible();
  await expect(task.locator("time")).toContainText("完成 今天 12:00");
});

test("daily children inherit deadline and urgency, use all five states, and automatically complete their parent", async ({
  page,
}) => {
  const root = await add(page, "交辦主任務", "immediate", "16:20");
  const due = await root.getAttribute("data-due-date");
  await root
    .getByRole("button", { name: "展開每日子任務 交辦主任務", exact: true })
    .click();
  const form = root.locator("..").locator(".daily-child-add");
  for (const title of ["步驟一", "步驟二"]) {
    await form
      .getByRole("textbox", { name: "新增子任務名稱 交辦主任務", exact: true })
      .fill(title);
    await form.getByRole("button", { name: "新增子任務", exact: true }).click();
    await expect(row(page, title)).toHaveAttribute("data-due-date", due!);
  }
  await setState(page, "步驟一", "順利進行");
  await setState(page, "步驟二", "無方向");
  await expect(root.locator("output.daily-state-chip")).toContainText("×");
  await expect(root.locator("button.daily-state-chip")).toHaveCount(0);
  await expect(page.locator(".daily-view").getByRole("checkbox")).toHaveCount(
    0,
  );
  await setState(page, "步驟二", "方案待決");
  await expect(root.locator("output.daily-state-chip")).toContainText("△");
  await setState(page, "步驟二", "執行中");
  await expect(root.locator("output.daily-state-chip")).toContainText("○");
  await setState(page, "步驟一", "已完成");
  await expect(root).toContainText("1/2 · 50%");
  await setState(page, "步驟二", "已完成");
  await expect(root.locator("output.daily-state-chip")).toContainText("✓");
  await expect(root).toContainText("2/2 · 100%");
  await setState(page, "步驟二", "順利進行");
  await expect(root.locator("output.daily-state-chip")).toContainText("◎");
  await expect(root).toHaveAttribute("data-due-date", due!);
});

test("editing daily metadata persists through state changes and opt-in timeline display keeps one record", async ({
  page,
}) => {
  const task = await add(page, "不複製的每日任務");
  const id = await task.getAttribute("data-task-id");
  await page
    .getByRole("button", { name: "返回專案時間軸", exact: true })
    .click();
  await expect(
    page.getByRole("button", {
      name: "編輯甘特 不複製的每日任務",
      exact: true,
    }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "開啟今日任務清單", exact: true })
    .click();
  await task
    .getByRole("button", { name: "編輯每日任務 不複製的每日任務", exact: true })
    .click();
  const editor = page.locator(".task-popover");
  await editor.getByLabel("交辦人", { exact: true }).fill("主管");
  await editor
    .getByLabel("急迫程度", { exact: true })
    .selectOption("immediate");
  await editor.getByLabel("DUE DATE", { exact: true }).fill("2026-12-15T14:45");
  await editor.getByLabel("時間軸顯示", { exact: true }).selectOption("show");
  await editor
    .getByLabel("移至專案", { exact: true })
    .selectOption({ label: "RPA" });
  await editor.getByRole("button", { name: "儲存工作", exact: true }).click();
  await expect(task).toContainText("交辦：主管");
  await expect(task.locator("time")).toHaveText("今天 14:45");
  await setState(page, "不複製的每日任務", "順利進行");
  await expect(task).toContainText("交辦：主管");
  await page
    .getByRole("button", { name: "返回專案時間軸", exact: true })
    .click();
  const bar = page.getByRole("button", {
    name: "編輯甘特 不複製的每日任務",
    exact: true,
  });
  await expect(bar).toHaveCount(1);
  await expect(page.locator(`.task-row[data-task-id="${id}"]`)).toHaveCount(1);
});

test("overdue work remains visible after midnight without shifting its deadline", async ({
  page,
}) => {
  const task = await add(page, "跨日未完成", "today", "17:00");
  const due = await task.getAttribute("data-due-date");
  await page.clock.fastForward(86400000);
  await expect(
    page
      .locator(".daily-group-overdue")
      .getByRole("button", { name: "編輯每日任務 跨日未完成", exact: true }),
  ).toBeVisible();
  await expect(task).toHaveAttribute("data-due-date", due!);
});

test("due project work shares its task record and status with the timeline", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "返回專案時間軸", exact: true })
    .click();
  await page.getByRole("button", { name: "新增工作", exact: true }).click();
  await page.getByLabel("工作名稱", { exact: true }).fill("今日專案工作");
  if (page.viewportSize()!.width > 700)
    await page.getByRole("button", { name: "儲存工作", exact: true }).click();
  else await page.getByLabel("工作名稱", { exact: true }).press("Enter");
  const bar = page.getByRole("button", {
    name: "編輯甘特 今日專案工作",
    exact: true,
  });
  const plotRow = page.locator(".task-row").filter({ has: bar });
  const id = await plotRow.getAttribute("data-task-id");
  const end = plotRow.getByRole("slider", {
    name: "調整DUE DATE 今日專案工作",
    exact: true,
  });
  await end.focus();
  await page.keyboard.press("ArrowLeft");
  await page
    .getByRole("button", { name: "開啟今日任務清單", exact: true })
    .click();
  await expect(row(page, "今日專案工作")).toHaveAttribute("data-task-id", id!);
  await setState(page, "今日專案工作", "順利進行");
  await page
    .getByRole("button", { name: "返回專案時間軸", exact: true })
    .click();
  if (page.viewportSize()!.width > 700)
    await expect(plotRow.locator(".task-health-symbol")).toHaveText("◎");
  else {
    await page
      .getByRole("button", { name: "編輯工作 今日專案工作", exact: true })
      .click();
    await expect(
      page
        .locator(".inline-task-editor")
        .getByRole("radio", { name: "順利進行", exact: true }),
    ).toBeChecked();
  }
  await expect(plotRow).toHaveCount(1);
});

test("state menu is keyboard accessible and Escape closes without changing state", async ({
  page,
}) => {
  const task = await add(page, "鍵盤狀態選擇");
  const trigger = task.locator("button.daily-state-chip");
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("listbox", {
      name: "選擇任務狀態 鍵盤狀態選擇",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("option", { name: "順利進行", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(trigger).toHaveAccessibleName("設定狀態 鍵盤狀態選擇：執行中");
  await trigger.click();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAccessibleName("設定狀態 鍵盤狀態選擇：執行中");
});

test("child deadline edits can expose a prior-day overrun without changing the parent schedule", async ({
  page,
}) => {
  const root = await add(page, "獨立期限主任務", "today", "18:00");
  const original = await root.getAttribute("data-due-date");
  await root
    .getByRole("button", { name: "展開每日子任務 獨立期限主任務", exact: true })
    .click();
  const form = root.locator("..").locator(".daily-child-add");
  await form.getByRole("textbox").fill("獨立期限子任務");
  await form.getByRole("button", { name: "新增子任務", exact: true }).click();
  const item = row(page, "獨立期限子任務");
  await item
    .getByRole("button", { name: "編輯每日任務 獨立期限子任務", exact: true })
    .click();
  await page
    .locator(".task-popover")
    .getByLabel("DUE DATE", { exact: true })
    .fill("2026-12-14T16:30");
  await page.getByRole("button", { name: "儲存工作", exact: true }).click();
  await expect(
    page
      .locator(".daily-group-overdue")
      .getByRole("button", {
        name: "編輯每日任務 獨立期限主任務",
        exact: true,
      }),
  ).toBeVisible();
  await expect(root).toHaveAttribute("data-due-date", original!);
  await expect(item.locator("time")).toHaveText("12/14 16:30");
});

test("reopening and finishing again records today's completion while keeping the original deadline", async ({
  page,
}) => {
  const task = await add(page, "重新完成紀錄", "today", "18:00");
  const original = await task.getAttribute("data-due-date");
  await task
    .getByRole("button", { name: "編輯每日任務 重新完成紀錄", exact: true })
    .click();
  await page.getByLabel("時間軸顯示", { exact: true }).selectOption("show");
  await page.getByRole("button", { name: "儲存工作", exact: true }).click();
  await setState(page, "重新完成紀錄", "已完成");
  await page
    .getByRole("button", { name: "返回專案時間軸", exact: true })
    .click();
  await page.clock.fastForward(86400000);
  await page
    .getByRole("button", { name: "編輯甘特 重新完成紀錄", exact: true })
    .click();
  await page
    .locator(".inline-task-editor")
    .getByRole("radio", { name: "執行中", exact: true })
    .check();
  await page
    .locator(".inline-task-editor")
    .getByRole("button", { name: "儲存工作", exact: true })
    .click();
  await page
    .getByRole("button", { name: "開啟今日任務清單", exact: true })
    .click();
  await expect(
    page
      .locator(".daily-group-overdue")
      .getByRole("button", { name: "編輯每日任務 重新完成紀錄", exact: true }),
  ).toBeVisible();
  await setState(page, "重新完成紀錄", "已完成");
  await expect(
    page
      .locator(".daily-group-completed")
      .getByRole("button", { name: "編輯每日任務 重新完成紀錄", exact: true }),
  ).toBeVisible();
  await expect(task.locator("time")).toContainText("完成 今天 12:00");
  await expect(task).toHaveAttribute("data-due-date", original!);
});
