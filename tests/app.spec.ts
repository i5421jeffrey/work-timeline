import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

test.beforeEach(async ({ page }, info) => {
  test.skip(
    info.project.name === "desktop",
    "Desktop plot-only workspace is covered in plot-workspace.spec.ts",
  );
  await page.goto("/");
  await expect(page.getByRole("region", { name: /工作甘特圖/ })).toBeVisible();
});
const taskRow = (page: Page, title: string) =>
  page
    .locator(".task-row[data-task-id]")
    .filter({ has: page.getByRole("button", { name: title, exact: true }) });
async function openList(page: Page) {
  const button = page.getByRole("button", { name: "展開甘特工作清單" });
  if (await button.isVisible()) await button.click();
}
async function expand(page: Page, title: string) {
  await openList(page);
  const button = page.getByRole("button", {
    name: new RegExp(`^(展開|收合)子任務 ${title}$`),
  });
  if ((await button.getAttribute("aria-expanded")) === "false")
    await button.click();
}
async function add(page: Page, title: string, parent?: string) {
  await openList(page);
  if (parent) {
    await expand(page, parent);
    await page
      .getByRole("button", { name: `新增子任務 ${parent}`, exact: true })
      .click();
  } else
    await page.getByRole("button", { name: "新增工作", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByLabel("工作名稱", { exact: true }).fill(title);
  await page.getByLabel("工作名稱", { exact: true }).press("Enter");
  await expect(page.locator(".quick-title")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: `編輯工作 ${title}`, exact: true }),
  ).toBeEnabled();
}
async function edit(page: Page, title: string) {
  await openList(page);
  await page
    .getByRole("button", { name: `編輯工作 ${title}`, exact: true })
    .click();
  await expect(page.locator(".inline-task-editor")).toBeVisible();
  return page.locator(".inline-task-editor");
}
async function setStatus(page: Page, title: string, status: string) {
  const editor = await edit(page, title);
  await editor
    .getByRole("radio", {
      name: status === "completed" ? "已完成" : "執行中",
      exact: true,
    })
    .check();
  await editor.getByRole("button", { name: "儲存工作" }).click();
  await expect(editor).toHaveCount(0);
}
test("phone Gantt starts folded at 320px and unfolding preserves the date being browsed", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 570 });
  const chart = page.locator("#task-timeline");
  const expandList = page.getByRole("button", { name: "展開甘特工作清單" });
  await expect(expandList).toHaveAttribute("aria-expanded", "false");
  await expect(
    chart.locator(".task-left,.tree-header,.task-list-underlay"),
  ).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const longBar = chart.getByRole("button", {
    name: "編輯甘特 確認系統導入範圍與需求",
    exact: true,
  });
  await expect
    .poll(async () => {
      const label = await longBar.locator(".bar-task-title").boundingBox();
      const bounds = await chart.boundingBox();
      return !!label && !!bounds && label.x >= bounds.x && label.width > 0;
    })
    .toBe(true);
  const center = () =>
    chart.evaluate((element) => {
      const width =
        element.querySelector(".tree-header")?.getBoundingClientRect().width ??
        0;
      return element.scrollLeft + (element.clientWidth - width) / 2;
    });
  await chart.evaluate((element) => {
    element.scrollLeft += 384;
  });
  await expect(page.locator(".workspace-footer")).toContainText("手動瀏覽");
  const before = await center();
  await expandList.tap();
  const collapse = page.getByRole("button", { name: "收合甘特工作清單" });
  await expect(collapse).toHaveAttribute("aria-expanded", "true");
  await expect(chart.locator(".tree-header")).toContainText("OWNER");
  await expect
    .poll(async () => Math.abs((await center()) - before))
    .toBeLessThan(2);
  await collapse.tap();
  await expect(chart.locator(".tree-header")).toHaveCount(0);
  await expect
    .poll(async () => Math.abs((await center()) - before))
    .toBeLessThan(2);
  await expect(page.locator(".workspace-footer")).toContainText("手動瀏覽");
});

test("folded Gantt can create, tap to edit, and add a child without forcing the list open", async ({
  page,
}) => {
  const expandList = page.getByRole("button", { name: "展開甘特工作清單" });
  await page.getByRole("button", { name: "新增工作", exact: true }).tap();
  const sheet = page.getByRole("dialog", { name: /^編輯工作/ });
  await expect(sheet).toBeVisible();
  await sheet.getByLabel("工作名稱", { exact: true }).fill("全寬圖表工作");
  await sheet.getByRole("button", { name: "儲存工作", exact: true }).click();
  await expect(sheet).toHaveCount(0);
  const bar = page.getByRole("button", {
    name: "編輯甘特 全寬圖表工作",
    exact: true,
  });
  await bar.tap();
  await sheet.getByRole("button", { name: "關閉", exact: true }).tap();
  await expect(bar).toBeFocused();
  await bar.tap();
  await sheet.getByRole("button", { name: "新增子任務", exact: true }).tap();
  await expect(
    page.getByRole("dialog", { name: "編輯工作 新子任務", exact: true }),
  ).toBeVisible();
  await sheet.getByLabel("工作名稱", { exact: true }).fill("全寬子任務");
  await sheet.getByRole("button", { name: "儲存工作", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "編輯甘特 全寬子任務", exact: true }),
  ).toBeVisible();
  await expect(expandList).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".tree-header")).toHaveCount(0);
});

test("chart-first UI has OWNER / DUE DATE and none of the removed controls", async ({
  page,
}) => {
  const graph = (await page.locator(".timeline-wrap").boundingBox())!;
  expect(graph.y).toBeLessThan(165);
  expect(graph.height / page.viewportSize()!.height).toBeGreaterThan(0.7);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(page.locator(".tree-header")).toHaveCount(0);
  await openList(page);
  await expect(page.locator(".tree-header")).toContainText("OWNER");
  await expect(page.locator(".tree-header")).toContainText("DUE DATE");
  await expect(page.getByLabel("搜尋工作")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^篩選/ })).toHaveCount(0);
  await expect(page.getByLabel("排序方式")).toHaveCount(0);
  const editor = await edit(page, "確認系統導入範圍與需求");
  for (const label of [
    "所屬專案",
    "預計開始",
    "預計完成",
    "實際開始",
    "實際完成",
    "預估工時（小時）",
    "完成百分比",
    "最新進度說明",
    "備註",
    "新增進度紀錄",
  ])
    await expect(editor.getByLabel(label, { exact: true })).toHaveCount(0);
  await expect(
    editor.locator(
      'input[type="date"],input[type="datetime-local"],input[type="number"]',
    ),
  ).toHaveCount(0);
  await expect(editor.getByLabel("完成進度")).toHaveText("0%");
});
test("ISO weeks include their week-year and weekends share weekday styling", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-01-01T12:00:00+08:00") });
  await page.reload();
  await page.getByRole("button", { name: "月", exact: true }).click();
  await expect(
    page.locator(".week-cell").filter({ hasText: "2026 W01" }),
  ).toBeVisible();
  await expect(page.locator(".grid-day.weekend,.date-cell.muted")).toHaveCount(
    0,
  );
  const colors = await page.locator(".date-cell").evaluateAll((nodes) =>
    nodes.map((el) => ({
      background: getComputedStyle(el).backgroundColor,
      color: getComputedStyle(el).color,
    })),
  );
  expect(new Set(colors.map((c) => c.background)).size).toBe(1);
  expect(new Set(colors.map((c) => c.color)).size).toBe(1);
});
test("today is centered, browsing pauses follow and returning restores it", async ({
  page,
}) => {
  const chart = page.getByRole("region", { name: /工作甘特圖/ });
  const distance = () =>
    chart.evaluate((el) => {
      const line = el.querySelector(".today-line")!.getBoundingClientRect(),
        bounds = el.getBoundingClientRect(),
        fixed =
          el.querySelector(".fixed-label")?.getBoundingClientRect().width ?? 0;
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
test("script expands into its desktop checklist and collapses cleanly", async ({
  page,
}, info) => {
  await openList(page);
  const parent = taskRow(page, "編寫腳本");
  await expect(parent.locator(".subtask-count")).toHaveText("2/6");
  await expect(page.locator(".is-subtask")).toHaveCount(0);
  await expand(page, "編寫腳本");
  await expect(page.locator(".is-subtask")).toHaveCount(6);
  for (const title of [
    "錄製畫面",
    "分析畫面截圖",
    "確認參數",
    "確認異常流程",
    "畫出架構圖",
    "畫出完整分支",
  ]) {
    const row = taskRow(page, title);
    await expect(row.locator(".task-bar")).toHaveCount(
      info.project.name === "desktop" ? 0 : 1,
    );
    await expect(row.locator(".owner-avatar")).toHaveCount(1);
    await expect(row.locator(".due-date")).toHaveText(/\d{2}\/\d{2}/);
    await expect(row.locator(".project-move-handle")).toHaveCount(0);
  }
  await page
    .getByRole("button", { name: "收合子任務 編寫腳本", exact: true })
    .click();
  await expect(page.locator(".is-subtask")).toHaveCount(0);
});
test("new subtasks calculate progress and automatically complete/reopen the parent", async ({
  page,
}) => {
  await add(page, "主任務");
  await add(page, "步驟一", "主任務");
  await add(page, "步驟二", "主任務");
  await setStatus(page, "步驟一", "completed");
  let editor = await edit(page, "主任務");
  await expect(editor.getByLabel("完成進度")).toHaveText("50%");
  await expect(editor.getByLabel("主工作狀態")).toContainText("尚未設定");
  await expect(editor.getByRole("radio")).toHaveCount(0);
  await editor.getByRole("button", { name: "取消", exact: true }).click();
  await setStatus(page, "步驟二", "completed");
  editor = await edit(page, "主任務");
  await expect(editor.getByLabel("完成進度")).toHaveText("100%");
  await expect(editor.getByLabel("主工作狀態")).toHaveText("✓ 已完成");
  await editor.getByRole("button", { name: "取消", exact: true }).click();
  await add(page, "步驟三", "主任務");
  editor = await edit(page, "主任務");
  await expect(editor.getByLabel("完成進度")).toHaveText("67%");
  await expect(editor.getByLabel("主工作狀態")).toContainText("尚未設定");
  await editor.getByRole("button", { name: "取消", exact: true }).click();
  const childEditor = await edit(page, "步驟三");
  await childEditor
    .getByRole("button", { name: "刪除工作", exact: true })
    .click();
  await childEditor.getByRole("button", { name: "確認刪除" }).click();
  editor = await edit(page, "主任務");
  await expect(editor.getByLabel("完成進度")).toHaveText("100%");
});
test("OWNER avatars can be changed independently for a child", async ({
  page,
}) => {
  await expand(page, "編寫腳本");
  const child = taskRow(page, "錄製畫面"),
    parent = taskRow(page, "編寫腳本");
  await child.getByRole("button", { name: "OWNER 自己", exact: true }).click();
  await page
    .getByRole("option", { name: "指派 OWNER 工程同事", exact: true })
    .click();
  await expect(
    child.getByRole("button", { name: "OWNER 工程同事", exact: true }),
  ).toBeVisible();
  await expect(child.locator(".lucide-cat")).toHaveCount(1);
  await expect(
    parent.getByRole("button", { name: "OWNER 自己", exact: true }),
  ).toBeVisible();
});
test("OWNER manager has preset icons and color choices", async ({ page }) => {
  await page.getByRole("button", { name: "OWNER 管理", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("OWNER 名稱", { exact: true }).fill("測試工程師");
  await dialog
    .getByRole("button", { name: "頭像 rabbit", exact: true })
    .click();
  await dialog.getByRole("button", { name: "頭像底色 2", exact: true }).click();
  await dialog.getByRole("button", { name: "新增 OWNER", exact: true }).click();
  const row = dialog
    .locator(".manager-list>div")
    .filter({ hasText: "測試工程師" });
  await expect(row.locator(".lucide-rabbit")).toHaveCount(1);
  await expect(row.locator(".owner-avatar")).toHaveCSS(
    "background-color",
    "rgb(40, 95, 153)",
  );
});
test("dragging a parent into another project moves its children, and undo restores it", async ({
  page,
}) => {
  await expand(page, "編寫腳本");
  const root = taskRow(page, "編寫腳本"),
    id = await root.getAttribute("data-task-id");
  const family = page.locator(
    `.task-row[data-task-id="${id}"],.task-row[data-parent-id="${id}"]`,
  );
  const snapshot = () =>
    family.evaluateAll((rows) =>
      rows
        .map((el) => ({
          id: el.getAttribute("data-task-id"),
          owner: el.querySelector(".owner-trigger")?.getAttribute("title"),
          due: el.querySelector("time")?.getAttribute("datetime"),
        }))
        .sort((a, b) => a.id!.localeCompare(b.id!)),
    );
  const before = await snapshot();
  const handle = root.getByRole("button", {
    name: "移動專案 編寫腳本",
    exact: true,
  });
  await handle.scrollIntoViewIfNeeded();
  const start = (await handle.boundingBox())!,
    target = page.getByRole("button", { name: "專案 RPA", exact: true }),
    end = (await target.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, {
    steps: 12,
  });
  await expect(target).toHaveClass(/drop-target/);
  await page.mouse.up();
  await expect(page.locator(".undo-banner")).toContainText("編寫腳本");
  await expect(page.locator(".current-project")).toHaveText("RPA");
  expect(await snapshot()).toEqual(before);
  await page.getByRole("button", { name: "復原", exact: true }).click();
  await expect(page.locator(".current-project")).toHaveText("T5833");
  expect(await snapshot()).toEqual(before);
});
test("dragging a fresh bar and both endpoints updates DUE DATE without a form", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "Desktop mouse gesture");
  await add(page, "排程測試");
  const row = taskRow(page, "排程測試"),
    bar = row.locator(".task-bar"),
    before = await row.locator("time").getAttribute("datetime");
  async function drag(selector: string | null, delta: number) {
    const element = selector ? bar.locator(selector) : bar,
      box = (await element.boundingBox())!;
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
  await drag(null, 64);
  await drag(".resize-handle.end", 64);
  await drag(".resize-handle.start", -64);
  expect(
    Date.parse((await row.locator("time").getAttribute("datetime"))!) -
      Date.parse(before!),
  ).toBe(2 * 86400000);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".inline-task-editor")).toHaveCount(0);
});
test("mobile touch endpoint supports date adjustment while bar swipe stays scrollable", async ({
  page,
}, info) => {
  test.skip(
    info.project.name !== "mobile",
    "Chromium touch injection verifies a real touch-pointer gesture",
  );
  await add(page, "觸控排程");
  const row = taskRow(page, "觸控排程"),
    handle = row.locator(".resize-handle.end"),
    box = (await handle.boundingBox())!,
    before = await row.locator("time").getAttribute("datetime");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
  });
  for (const step of [16, 32, 48, 64])
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [
        { x: box.x + box.width / 2 + step, y: box.y + box.height / 2 },
      ],
    });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect
    .poll(
      async () =>
        Date.parse((await row.locator("time").getAttribute("datetime"))!) -
        Date.parse(before!),
    )
    .toBe(86400000);
  await cdp.detach();
});
test("crossing midnight moves the chart but preserves due dates", async ({
  page,
}, info) => {
  await page.clock.install({ time: new Date("2026-12-10T23:59:50+08:00") });
  await page.reload();
  await openList(page);
  const row = taskRow(page, "確認系統導入範圍與需求"),
    bar = row.locator(".task-bar");
  await expect(bar).toBeVisible();
  const left = await bar.evaluate((el) => parseFloat(el.style.left)),
    due = await row.locator("time").getAttribute("datetime");
  await page.clock.fastForward(40_000);
  await expect(page.locator(".today-label")).toContainText("12/11");
  await expect
    .poll(() => bar.evaluate((el) => parseFloat(el.style.left)))
    .toBe(left - 64);
  await expect(row.locator("time")).toHaveAttribute("datetime", due!);
});
test("project DR editing and avatar picker remain available inside a modal", async ({
  page,
}) => {
  await page.getByRole("button", { name: "專案管理", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "新增專案", exact: true }).click();
  await dialog.getByLabel("專案名稱", { exact: true }).fill("新專案");
  await dialog.getByLabel("DR 階段", { exact: true }).selectOption("4");
  await dialog.getByLabel("專案健康狀態", { exact: true }).selectOption("3");
  await dialog
    .getByRole("button", { name: "OWNER 未指派", exact: true })
    .click();
  await page
    .getByRole("option", { name: "指派 OWNER 自己", exact: true })
    .click();
  await dialog.getByRole("button", { name: "儲存專案", exact: true }).click();
  await expect(
    dialog.locator(".manager-list>div").filter({ hasText: "新專案" }),
  ).toContainText("△ DR4-3");
});
test("deleting a parent confirms and removes the complete family", async ({
  page,
}) => {
  await expand(page, "編寫腳本");
  const editor = await edit(page, "編寫腳本");
  await editor.getByRole("button", { name: "刪除工作", exact: true }).click();
  await expect(editor).toContainText("6 個子任務");
  await editor.getByRole("button", { name: "確認刪除", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "編輯工作 編寫腳本", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator(".is-subtask")).toHaveCount(0);
});
test("keyboard date handles are accessible without restoring date inputs", async ({
  page,
}) => {
  await add(page, "鍵盤排程");
  const row = taskRow(page, "鍵盤排程"),
    before = await row.locator("time").getAttribute("datetime");
  await row
    .getByRole("slider", { name: "調整DUE DATE 鍵盤排程", exact: true })
    .focus();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(
      async () =>
        Date.parse((await row.locator("time").getAttribute("datetime"))!) -
        Date.parse(before!),
    )
    .toBe(86400000);
});
