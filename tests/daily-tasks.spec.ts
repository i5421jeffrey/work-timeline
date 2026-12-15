import { expect, test, type Page } from "@playwright/test";

const day = new Date("2026-12-17T09:00:00+08:00");
const main = (page: Page) => page.getByRole("region", { name: "今日任務清單" });
const block = (page: Page, name: string) =>
  main(page)
    .locator("details")
    .filter({
      has: page.locator("summary").filter({ hasText: new RegExp(`^${name}`) }),
    })
    .first();

async function add(page: Page, title: string, choice = "today", minutes = 15) {
  await revealQuickCapture(page);
  const form = page.locator(".planner-capture");
  await form.getByLabel("每日任務名稱").fill(title);
  await form.getByLabel("何時完成").selectOption(choice);
  if ([5, 10, 15, 30, 45, 60, 90, 120].includes(minutes))
    await form.getByLabel("預估所需時間").selectOption(String(minutes));
  else {
    await form.getByLabel("預估所需時間").selectOption("custom");
    await form.getByLabel("自訂分鐘").fill(String(minutes));
  }
  await form.getByRole("button", { name: "加入今日任務" }).click();
  await expect(form.getByLabel("每日任務名稱")).toHaveValue("");
}

async function revealQuickCapture(page: Page) {
  const toggle = page.getByRole("button", { name: "快速新增", exact: true });
  if (await toggle.isVisible()) await toggle.click();
}

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: day });
  await page.goto("/");
  await page.getByRole("button", { name: "開啟今日任務清單" }).click();
  await expect(main(page)).toBeVisible();
});

test("quick capture uses the OWNER roster as dispatcher and notes persist in the floating editor", async ({
  page,
}) => {
  await revealQuickCapture(page);
  const form = page.locator(".planner-capture");
  await form.getByRole("button", { name: "指派人 未指派" }).click();
  await page.getByRole("option", { name: "指派 OWNER 工程同事" }).click();
  await add(page, "確認生產資料", "immediate", 10);
  const row = block(page, "上午")
    .locator(".planner-row")
    .filter({ hasText: "確認生產資料" });
  await expect(row).toContainText("指派：工程同事");
  await row.getByRole("button", { name: "確認生產資料", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "編輯工作 確認生產資料" });
  await editor.getByLabel("備註", { exact: true }).fill("回覆前先向現場確認");
  await editor.getByRole("button", { name: "儲存任務" }).click();
  await expect(editor).toHaveCount(0);
  await row.locator(".daily-title").click();
  await expect(editor.getByLabel("備註", { exact: true })).toHaveValue(
    "回覆前先向現場確認",
  );
  await page.keyboard.press("Escape");
  await expect(row.locator(".daily-title")).toBeFocused();
  await row.locator("button.daily-state-chip").click();
  await page.getByRole("option", { name: "已完成", exact: true }).click();
  await expect(main(page).locator(".planner-heading")).toContainText(
    "今天完成 2 件",
  );
  await expect(main(page).getByRole("checkbox")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("plans a long task in parts, retains progress, and counts the task once", async ({
  page,
}) => {
  // Thursday's demo meeting and existing due work reserve some of the normal capacity.
  await add(page, "長工作測試", "today", 200);
  const am = block(page, "上午")
    .locator(".planner-row")
    .filter({ hasText: "長工作測試" });
  const pm = block(page, "下午")
    .locator(".planner-row")
    .filter({ hasText: "長工作測試" });
  await expect(am).toContainText("長工作測試 1/2");
  await expect(pm).toContainText("長工作測試 2/2");
  await am.getByRole("button", { name: "完成本段" }).click();
  await expect(main(page).locator(".planner-heading")).toContainText(
    "今天完成 1 件",
  );
  await page.clock.fastForward(4 * 60 * 60 * 1000);
  await expect(pm).toContainText("長工作測試 2/2");
  await pm.getByRole("button", { name: "完成整件" }).click();
  await expect(main(page).locator(".planner-heading")).toContainText(
    "今天完成 2 件",
  );
  await page.getByRole("button", { name: "顯示已完成 · 2 件" }).click();
  await main(page)
    .getByRole("button", { name: "長工作測試", exact: true })
    .click();
  await page.getByText("已完成工作段", { exact: true }).click();
  await expect(page.getByRole("dialog").locator("li")).toHaveCount(2);
});

test("recurring fixed meetings reserve time; canceling one date releases only that date", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "editing a recurring series is desktop-only");
  await expect(block(page, "下午").locator("summary")).toContainText(
    "／180 分鐘",
  );
  await page.getByRole("button", { name: "開啟固定行程" }).click();
  await page.getByRole("button", { name: "新增固定行程", exact: true }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel("行程名稱").fill("固定議程");
  await form.getByLabel("開始時間").fill("14:00");
  await form.getByLabel("結束時間").fill("15:30");
  await form.getByLabel("重複", { exact: true }).selectOption("weekly");
  await expect(form.getByRole("button", { name: "週四" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await form.getByRole("button", { name: "儲存行程" }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByText("時間重疊").first()).toBeVisible();
  await page.getByRole("button", { name: "開啟今日任務清單" }).click();
  await expect(block(page, "下午").locator("summary")).toContainText(
    "／120 分鐘",
  );
  await page.getByRole("button", { name: "開啟固定行程" }).click();
  const first = page
    .getByRole("button", { name: "固定議程", exact: true })
    .first();
  await first.click();
  await form.getByRole("button", { name: "取消此行程" }).click();
  await form.getByRole("button", { name: "確認取消行程" }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByText("12/24（週四）")).toBeVisible();
  await page.getByRole("button", { name: "開啟今日任務清單" }).click();
  await expect(block(page, "下午").locator("summary")).toContainText(
    "／180 分鐘",
  );
});

test("inactive and waiting daily tasks stay out of the schedule; project work stays in Gantt", async ({
  page,
}) => {
  await add(page, "計畫點子", "inactive", 30);
  await block(page, "待啟動").locator("summary").click();
  await expect(
    block(page, "待啟動").getByRole("button", {
      name: "計畫點子",
      exact: true,
    }),
  ).toBeVisible();
  await add(page, "等回覆測試", "today", 10);
  await main(page)
    .getByRole("button", { name: "等回覆測試", exact: true })
    .click();
  const form = page.getByRole("dialog");
  await form.getByLabel("安排狀態").selectOption("wait");
  await form.getByRole("button", { name: "儲存任務" }).click();
  await block(page, "等待回覆").locator("summary").click();
  await expect(
    block(page, "等待回覆").getByRole("button", {
      name: "等回覆測試",
      exact: true,
    }),
  ).toBeVisible();
  await expect(main(page).getByText("編寫腳本", { exact: true })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "返回專案時間軸" }).click();
  await expect(
    page.getByText("編寫腳本", { exact: true }).first(),
  ).toBeVisible();
});

test("daily child state is keyboard-selectable and counts without double-counting its parent", async ({
  page,
}) => {
  await add(page, "每日父任務");
  await main(page)
    .getByRole("button", { name: "每日父任務", exact: true })
    .click();
  const editor = page.getByRole("dialog");
  await editor.getByRole("button", { name: "新增子任務" }).click();
  await editor.getByRole("textbox", { name: "子任務名稱" }).fill("每日子工作");
  await editor.getByRole("button", { name: "加入子任務" }).click();
  const child = block(page, "上午")
    .locator(".planner-row")
    .filter({ hasText: "每日子工作" });
  const chip = child.locator("button.daily-state-chip");
  await chip.focus();
  await page.keyboard.press("Enter");
  const menu = page.getByRole("listbox", { name: "選擇任務狀態 每日子工作" });
  await expect(menu).toBeVisible();
  await page.keyboard.press("End");
  await expect(
    menu.getByRole("option", { name: "已完成", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(main(page).locator(".planner-heading")).toContainText(
    "今天完成 2 件",
  );
  const family = block(page, "含子任務的每日主工作");
  await family.locator("summary").click();
  await expect(
    family
      .locator(".planner-row")
      .filter({
        has: page.getByRole("button", { name: "每日父任務", exact: true }),
      })
      .locator("output.daily-state-chip"),
  ).toContainText("✓");
});

test("narrow phones get readable tabs, a single scroll surface, and a reachable quick form", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "touch layout");
  await page.setViewportSize({ width: 320, height: 570 });
  const tabs = page.getByRole("navigation", { name: "切換工作檢視" });
  await expect(
    tabs.getByRole("button", { name: "今日任務", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  expect(
    (await tabs.getByText("固定行程").boundingBox())?.height,
  ).toBeGreaterThanOrEqual(44);
  const pane = main(page);
  await expect(pane.getByLabel("每日任務名稱")).toBeHidden();
  await expect(block(page, "上午").locator("summary")).toBeInViewport();
  await add(page, "窄螢幕工作時間", "immediate", 18);
  await expect(pane.getByLabel("每日任務名稱")).toHaveCSS("font-size", "16px");
  expect(
    await pane.evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBe(true);
  expect(
    await pane
      .locator(".planner-scroll")
      .evaluate((node) => getComputedStyle(node).overflowY),
  ).toBe("visible");
  await pane.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  expect(await pane.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "新增每日任務" }).click();
  await expect(pane.getByLabel("每日任務名稱")).toBeFocused();
  await expect(pane.getByLabel("每日任務名稱")).toBeInViewport();
  await tabs.getByRole("button", { name: "開啟固定行程" }).tap();
  await expect(
    tabs.getByRole("button", { name: "固定行程", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("mobile task and event editors open as scrollable bottom sheets", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "touch layout");
  await page.setViewportSize({ width: 320, height: 570 });
  await add(page, "手機編輯備註", "today");
  const row = block(page, "上午")
    .locator(".planner-row")
    .filter({ hasText: "手機編輯備註" });
  const chip = row.locator("button.daily-state-chip");
  const size = await chip.boundingBox();
  expect(size?.width).toBeGreaterThanOrEqual(44);
  expect(size?.height).toBeGreaterThanOrEqual(44);
  await chip.tap();
  const options = page.getByRole("listbox");
  await expect(
    options.getByRole("option", { name: "順利進行" }),
  ).toBeInViewport();
  await page.keyboard.press("Escape");
  const title = row.getByRole("button", { name: "手機編輯備註", exact: true });
  await title.tap();
  const editor = page.locator("dialog.planner-sheet");
  await expect(editor).toBeVisible();
  const box = await editor.boundingBox();
  expect(box!.y + box!.height).toBeCloseTo(570, 0);
  expect(
    await editor.evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBe(true);
  await expect(editor.getByLabel("備註", { exact: true })).toHaveCSS(
    "font-size",
    "16px",
  );
  await expect(
    editor.getByRole("button", { name: "儲存任務" }),
  ).toBeInViewport();
  await editor.getByRole("button", { name: "關閉" }).click();
  await expect(title).toBeFocused();
  await page.getByRole("button", { name: "開啟固定行程" }).click();
  await page.getByRole("button", { name: "新增固定行程", exact: true }).click();
  await expect(editor.getByLabel("行程日期")).toHaveCSS("font-size", "16px");
  await editor.getByLabel("行程名稱").fill("手機單次行程");
  await expect(editor.getByLabel("重複", { exact: true })).toHaveCount(0);
  await editor.getByRole("button", { name: "儲存行程" }).click();
  await expect(editor).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "手機單次行程", exact: true }).first(),
  ).toBeVisible();
});

test("mobile changes and cancels one recurring instance without exposing series editing", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "mobile occurrence-only editor");
  await page.getByRole("button", { name: "開啟固定行程" }).tap();
  const event = page.getByRole("button", {
    name: "設備例會（示範）",
    exact: true,
  });
  await event.first().tap();
  const sheet = page.getByRole("dialog", { name: "編輯固定行程" });
  await expect(
    sheet.getByText("只修改本次行程，不影響後續場次。"),
  ).toBeVisible();
  await expect(sheet.getByLabel("套用範圍")).toHaveCount(0);
  await expect(sheet.getByLabel("重複", { exact: true })).toHaveCount(0);
  await sheet.getByLabel("行程名稱").fill("本次會議改名");
  await sheet.getByRole("button", { name: "儲存行程", exact: true }).tap();
  const renamed = page.getByRole("button", {
    name: "本次會議改名",
    exact: true,
  });
  await expect(renamed).toBeVisible();
  const count = await event.count();
  expect(count).toBeGreaterThan(0);
  await renamed.tap();
  await sheet.getByRole("button", { name: "取消此行程", exact: true }).tap();
  await sheet.getByRole("button", { name: "確認取消行程", exact: true }).tap();
  await expect(renamed).toHaveCount(0);
  await expect(event).toHaveCount(count);
});
