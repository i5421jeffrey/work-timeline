import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const parent = (page: Page, name: string) =>
  page.locator(".task-row").filter({
    has: page.getByRole("button", { name: `編輯甘特 ${name}`, exact: true }),
  });
const child = (page: Page, name: string) =>
  page.locator(".task-row").filter({
    has: page.getByRole("checkbox", {
      name: `完成子任務 ${name}`,
      exact: true,
    }),
  });
async function edit(page: Page, name: string, isChild = false) {
  if (isChild) await child(page, name).locator(".plot-child-name").click();
  else {
    await page
      .getByRole("button", { name: `編輯甘特 ${name}`, exact: true })
      .focus();
    await page.keyboard.press("Enter");
  }
  await expect(page.locator(".task-popover")).toBeVisible();
  return page.locator(".task-popover");
}
async function add(page: Page, name: string) {
  await page.getByRole("button", { name: "新增工作", exact: true }).click();
  const editor = page.locator(".task-popover");
  await editor.getByLabel("工作名稱", { exact: true }).fill(name);
  await editor.getByRole("button", { name: "儲存工作", exact: true }).click();
  await expect(editor).toHaveCount(0);
  return parent(page, name);
}
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Desktop plot-only UI");
  await page.clock.install({ time: new Date("2026-12-14T12:00:00+08:00") });
  await page.goto("/");
  await expect(page.locator(".gantt")).toBeVisible();
});

test("desktop has no left task list, toggle or hidden naming field", async ({
  page,
}) => {
  await expect(
    page.locator(
      ".tree-header,.task-left,.task-list-underlay,.task-list-toggle,.quick-title",
    ),
  ).toHaveCount(0);
  await expect(page.locator(".gantt")).toHaveCSS("--task-list-width", "0px");
  const row = await add(page, "全寬新增");
  await expect(row.locator(".task-bar")).toBeVisible();
  await expect(page.locator(".quick-title,.task-left")).toHaveCount(0);
  const chart = (await page.locator(".gantt").boundingBox())!;
  const today = (await page.locator(".today-line").boundingBox())!;
  expect(Math.abs(today.x - chart.x - chart.width / 2)).toBeLessThan(3);
});

test("end handle has its own space after progress on short and long bars and supports resizing", async ({
  page,
}) => {
  const short = await add(page, "123");
  const handle = short.getByRole("slider", {
    name: "調整DUE DATE 123",
    exact: true,
  });
  await expect(short.locator(".due-endpoint")).toHaveCount(0);
  await expect(handle.locator(".lucide-arrow-right-from-line")).toHaveCount(1);
  await expect(short.locator(".bar-task-title")).toBeVisible();
  await expect(short.locator(".bar-text b")).toBeVisible();
  for (const row of [short, parent(page, "確認系統導入範圍與需求")]) {
    const pct = (await row.locator(".bar-text b").boundingBox())!;
    const grip = (await row.locator(".resize-handle.end").boundingBox())!;
    expect(grip.width).toBe(10);
    expect(pct.x + pct.width).toBeLessThanOrEqual(grip.x);
    expect(
      await row.locator(".resize-handle.end").evaluate((node) => {
        const box = node.getBoundingClientRect();
        return (
          document
            .elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
            ?.closest(".resize-handle.end") === node
        );
      }),
    ).toBe(true);
  }
  const original = Number(await handle.getAttribute("aria-valuenow"));
  const box = (await handle.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 64, box.y + box.height / 2, {
    steps: 8,
  });
  await page.mouse.up();
  await expect(handle).toHaveAttribute(
    "aria-valuenow",
    String(original + 86400000),
  );
  await handle.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(handle).toHaveAttribute("aria-valuenow", String(original));
  await page.getByRole("button", { name: "月", exact: true }).click();
  await expect(handle).toBeVisible();
  expect((await handle.boundingBox())!.width).toBe(10);
});

test("sidebar no longer contains help or backup entries", async ({ page }) => {
  await page.getByRole("button", { name: "展開工作空間", exact: true }).click();
  await expect(
    page
      .locator(".sidebar")
      .getByRole("button", { name: "使用說明", exact: true }),
  ).toHaveCount(0);
  await expect(
    page
      .locator(".sidebar")
      .getByRole("button", { name: "匯出備份", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "專案管理", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "OWNER 管理", exact: true }),
  ).toBeVisible();
});

test("parents are due-sorted, preserving children beneath their own parent", async ({
  page,
}) => {
  const names = await page
    .locator(".task-row[data-parent-id=''] .bar-open")
    .evaluateAll((nodes) =>
      nodes.map((node) =>
        node.getAttribute("aria-label")!.replace("編輯甘特 ", ""),
      ),
    );
  expect(names.slice(0, 4)).toEqual([
    "完成第一階段規格整理",
    "彙整本週設備維修紀錄",
    "驗證資料串接與異常處理",
    "確認系統導入範圍與需求",
  ]);
  await page
    .getByRole("button", { name: "甘特展開子任務 編寫腳本", exact: true })
    .click();
  const due = await page
    .locator(".task-row[data-parent-id='']")
    .evaluateAll((nodes) =>
      nodes.map((n) => Date.parse(n.getAttribute("data-due-date")!)),
    );
  expect(due).toEqual([...due].sort((a, b) => a - b));
  const family = await parent(page, "編寫腳本").getAttribute("data-task-id");
  const order = await page
    .locator(".task-row[data-task-id]")
    .evaluateAll((nodes) =>
      nodes.map((n) => ({
        id: n.getAttribute("data-task-id"),
        parent: n.getAttribute("data-parent-id"),
      })),
    );
  const index = order.findIndex((n) => n.id === family);
  expect(
    order.slice(index + 1, index + 7).every((n) => n.parent === family),
  ).toBe(true);
});

test("manual browsing pauses follow, zoom keeps the date, and today recenters", async ({
  page,
}) => {
  const chart = page.locator(".gantt");
  const distance = () =>
    chart.evaluate((node) =>
      Math.abs(
        node.querySelector(".today-line")!.getBoundingClientRect().left -
          (node.getBoundingClientRect().left + node.clientWidth / 2),
      ),
    );
  await expect.poll(distance).toBeLessThan(3);
  await chart.evaluate((node) => {
    node.scrollLeft += 800;
  });
  await expect(page.locator(".workspace-footer")).toContainText("手動瀏覽");
  await page.getByRole("button", { name: "月", exact: true }).click();
  expect(await distance()).toBeGreaterThan(150);
  await page.getByRole("button", { name: "今天", exact: true }).click();
  await expect.poll(distance).toBeLessThan(3);
});

test("midnight moves the chart without changing task dates, and ISO week years remain correct", async ({
  page,
}) => {
  await page.clock.setSystemTime(new Date("2026-12-10T23:59:50+08:00"));
  await page.reload();
  const row = parent(page, "確認系統導入範圍與需求");
  await expect(row.locator(".task-bar")).toBeVisible();
  const x = await row
    .locator(".task-bar")
    .evaluate((node) => parseFloat((node as HTMLElement).style.left));
  const due = await row.getAttribute("data-due-date");
  await page.clock.fastForward(40_000);
  await expect(page.locator(".today-label")).toContainText("12/11");
  await expect
    .poll(() =>
      row
        .locator(".task-bar")
        .evaluate((node) => parseFloat((node as HTMLElement).style.left)),
    )
    .toBe(x - 64);
  await expect(row).toHaveAttribute("data-due-date", due!);
  await page.clock.setSystemTime(new Date("2026-01-01T12:00:00+08:00"));
  await page.reload();
  await page.getByRole("button", { name: "月", exact: true }).click();
  await expect(
    page.locator(".week-cell").filter({ hasText: "2026 W01" }),
  ).toBeVisible();
  await expect(page.locator(".grid-day.weekend,.date-cell.muted")).toHaveCount(
    0,
  );
});

test("every leaf parent has an arrow and can create its first child", async ({
  page,
}) => {
  const arrow = page.getByRole("button", {
    name: "甘特展開子任務 確認系統導入範圍與需求",
    exact: true,
  });
  const before = await parent(page, "確認系統導入範圍與需求").getAttribute(
    "data-due-date",
  );
  await arrow.click();
  await expect(page.locator(".task-popover")).toHaveCount(0);
  await page
    .getByRole("button", {
      name: "甘特新增子任務 確認系統導入範圍與需求",
      exact: true,
    })
    .click();
  const editor = page.locator(".task-popover");
  await editor.getByLabel("工作名稱", { exact: true }).fill("第一個子任務");
  await editor.getByRole("button", { name: "儲存工作", exact: true }).click();
  await expect(child(page, "第一個子任務")).toBeVisible();
  await expect(parent(page, "確認系統導入範圍與需求")).toHaveAttribute(
    "data-due-date",
    before!,
  );
  await page
    .getByRole("button", {
      name: "甘特收合子任務 確認系統導入範圍與需求",
      exact: true,
    })
    .click();
  await expect(child(page, "第一個子任務")).toHaveCount(0);
});

test("compact plot children use completion dots and can toggle without opening an editor", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "甘特展開子任務 編寫腳本", exact: true })
    .click();
  await expect(page.locator(".plot-child-label")).toHaveCount(6);
  await expect(page.locator(".plot-child-label.completed")).toHaveCount(2);
  await expect(page.locator(".plot-child-label.completed").first()).toHaveCSS(
    "color",
    "rgb(119, 201, 172)",
  );
  await expect(page.locator(".plot-child-label.incomplete").first()).toHaveCSS(
    "color",
    "rgb(238, 242, 239)",
  );
  await expect(
    page.locator(".plot-child-label.incomplete .plot-child-dot").first(),
  ).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(
    page.locator(".plot-child-label.completed .plot-child-dot").first(),
  ).toHaveCSS("background-color", "rgb(119, 201, 172)");
  await expect(page.locator(".plot-child-label").first()).toHaveCSS(
    "border-top-width",
    "0px",
  );
  expect((await child(page, "確認參數").boundingBox())!.height).toBe(28);
  expect((await parent(page, "編寫腳本").boundingBox())!.height).toBe(40);
  await child(page, "確認參數").getByRole("checkbox").check();
  await expect(parent(page, "編寫腳本").locator(".bar-text")).toContainText(
    "50%",
  );
  await expect(page.locator(".task-popover")).toHaveCount(0);
  await child(page, "確認參數").getByRole("checkbox").uncheck();
  const editor = await edit(page, "確認參數", true);
  await expect(editor.getByLabel("工作狀態", { exact: true })).toHaveCount(0);
  await expect(editor.getByRole("radio")).toHaveCount(5);
  await expect(editor.getByText("主工作狀態", { exact: true })).toHaveCount(0);
  await expect(
    page.locator(".is-subtask .task-bar,.schedule-trunk,.schedule-branch"),
  ).toHaveCount(0);
});

test("child deadline picker carries the start backwards, resorts siblings and leaves parent dates alone", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "甘特展開子任務 編寫腳本", exact: true })
    .click();
  const rootDue = await parent(page, "編寫腳本").getAttribute("data-due-date");
  const oldStart = Date.parse(
    (await child(page, "確認參數").getAttribute("data-start-date"))!,
  );
  const oldEnd = Date.parse(
    (await child(page, "確認參數").getAttribute("data-due-date"))!,
  );
  const editor = await edit(page, "確認參數", true);
  await editor.getByLabel("DUE DATE", { exact: true }).fill("2026-12-12");
  await editor.getByRole("button", { name: "儲存工作", exact: true }).click();
  const newStart = Date.parse(
    (await child(page, "確認參數").getAttribute("data-start-date"))!,
  );
  const newEnd = Date.parse(
    (await child(page, "確認參數").getAttribute("data-due-date"))!,
  );
  expect(newEnd - newStart).toBe(oldEnd - oldStart);
  await expect(parent(page, "編寫腳本")).toHaveAttribute(
    "data-due-date",
    rootDue!,
  );
  const order = await page
    .locator(".is-subtask")
    .evaluateAll((nodes) =>
      nodes.map((n) => Date.parse(n.getAttribute("data-due-date")!)),
    );
  expect(order).toEqual([...order].sort((a, b) => a - b));
  await expect(page.locator(".plot-child-name").first()).toHaveText("確認參數");
});

test("independent parent health has colors, never changes project health, and survives completion", async ({
  page,
}) => {
  const title = "確認系統導入範圍與需求";
  await expect(parent(page, title).locator(".task-health-symbol")).toHaveCount(
    0,
  );
  const values = [
    ["順利進行", "◎", "rgb(69, 222, 196)"],
    ["執行中", "○", "rgb(82, 168, 255)"],
    ["方案待決", "△", "rgb(255, 178, 36)"],
    ["無方向", "×", "rgb(255, 99, 105)"],
  ];
  for (const [name, symbol, color] of values) {
    const editor = await edit(page, title);
    await editor.getByRole("radio", { name, exact: true }).check();
    await editor.getByRole("button", { name: "儲存工作", exact: true }).click();
    await expect(parent(page, title).locator(".task-health-symbol")).toHaveText(
      symbol,
    );
    await expect(parent(page, title).locator(".task-health-symbol")).toHaveCSS(
      "color",
      color,
    );
    await expect(parent(page, title).locator(".bar-text")).toContainText("0%");
  }
  await page.getByRole("button", { name: "展開工作空間", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "專案 RCM", exact: true }),
  ).toContainText("DR2-1");
  let editor = await edit(page, title);
  await expect(editor.getByLabel("工作狀態", { exact: true })).toHaveCount(0);
  await editor.getByRole("radio", { name: "已完成", exact: true }).check();
  await editor.getByRole("button", { name: "儲存工作", exact: true }).click();
  await expect(
    parent(page, title).locator(".bar-text .lucide-check"),
  ).toHaveCSS("color", "rgb(69, 222, 196)");
  await expect(parent(page, title).locator(".task-health-symbol")).toHaveCount(
    0,
  );
  editor = await edit(page, title);
  await expect(
    editor.getByRole("radio", { name: "已完成", exact: true }),
  ).toBeChecked();
  await editor.getByRole("radio", { name: "無方向", exact: true }).check();
  await editor.getByRole("button", { name: "儲存工作", exact: true }).click();
  await expect(parent(page, title).locator(".task-health-symbol")).toHaveText(
    "×",
  );
  editor = await edit(page, title);
  await editor.getByRole("radio", { name: "順利進行", exact: true }).check();
  await editor.getByRole("button", { name: "儲存工作", exact: true }).click();
  await expect(parent(page, title).locator(".task-health-symbol")).toHaveText(
    "◎",
  );
});

test("saving a project move moves the family atomically and supports undo", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "甘特展開子任務 編寫腳本", exact: true })
    .click();
  const rootId = await parent(page, "編寫腳本").getAttribute("data-task-id");
  const family = page.locator(
    `.task-row[data-task-id="${rootId}"],.task-row[data-parent-id="${rootId}"]`,
  );
  const snapshot = () =>
    family.evaluateAll((nodes) =>
      nodes
        .map((n) => ({
          id: n.getAttribute("data-task-id"),
          start: n.getAttribute("data-start-date"),
          due: n.getAttribute("data-due-date"),
        }))
        .sort((a, b) => a.id!.localeCompare(b.id!)),
    );
  const before = await snapshot();
  const oldProject = await parent(page, "編寫腳本").getAttribute(
    "data-project-id",
  );
  const editor = await edit(page, "編寫腳本");
  await editor
    .getByLabel("移至專案", { exact: true })
    .selectOption({ label: "RPA" });
  await editor.getByRole("button", { name: "儲存工作", exact: true }).click();
  await expect(page.locator(".current-project")).toHaveText("RPA");
  expect(await snapshot()).toEqual(before);
  const projects = await family.evaluateAll((nodes) =>
    nodes.map((n) => n.getAttribute("data-project-id")),
  );
  expect(new Set(projects).size).toBe(1);
  expect(projects[0]).not.toBe(oldProject);
  await page.getByRole("button", { name: "復原", exact: true }).click();
  await expect(page.locator(".current-project")).toHaveText("T5833");
  expect(await snapshot()).toEqual(before);
  await expect(parent(page, "編寫腳本")).toHaveAttribute(
    "data-project-id",
    oldProject!,
  );
});

test("keyboard and pointer scheduling still work and re-sort parents by due date", async ({
  page,
}) => {
  const row = await add(page, "排程測試");
  const end = row.getByRole("slider", {
    name: "調整DUE DATE 排程測試",
    exact: true,
  });
  const old = Number(await end.getAttribute("aria-valuenow"));
  await end.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(end).toHaveAttribute("aria-valuenow", String(old - 86400000));
  const bar = row.locator(".task-bar");
  const box = (await bar.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 64, box.y + box.height / 2, {
    steps: 8,
  });
  await page.mouse.up();
  await expect(end).toHaveAttribute("aria-valuenow", String(old));
  await expect(page.locator(".task-popover")).toHaveCount(0);
  const dates = await page
    .locator(".task-row[data-parent-id='']")
    .evaluateAll((nodes) =>
      nodes.map((n) => Date.parse(n.getAttribute("data-due-date")!)),
    );
  expect(dates).toEqual([...dates].sort((a, b) => a - b));
});

test("parents automatically complete from children and reopen when a new child is added", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "甘特展開子任務 編寫腳本", exact: true })
    .click();
  let editor = await edit(page, "編寫腳本");
  await expect(editor.getByRole("radio")).toHaveCount(0);
  await expect(editor.getByLabel("主工作狀態")).toContainText("尚未設定");
  await editor.getByRole("button", { name: "取消", exact: true }).click();
  for (const name of ["確認參數", "確認異常流程", "畫出架構圖", "畫出完整分支"])
    await child(page, name).getByRole("checkbox").check();
  await expect(parent(page, "編寫腳本").locator(".bar-text")).toContainText(
    "100%",
  );
  editor = await edit(page, "編寫腳本");
  await expect(editor.getByLabel("主工作狀態")).toHaveText("✓ 已完成");
  await editor.getByRole("button", { name: "取消", exact: true }).click();
  await page
    .getByRole("button", { name: "甘特新增子任務 編寫腳本", exact: true })
    .click();
  await page.getByRole("radio", { name: "執行中", exact: true }).check();
  await page.getByRole("button", { name: "儲存工作", exact: true }).click();
  await expect(parent(page, "編寫腳本").locator(".bar-text")).toContainText(
    "86%",
  );
  editor = await edit(page, "編寫腳本");
  await expect(editor.getByLabel("主工作狀態")).toHaveText("○ 執行中");
});

test("parents use the worst unfinished state and completed blockers no longer affect the result", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "甘特展開子任務 編寫腳本", exact: true })
    .click();
  const setChildState = async (name: string, state: string) => {
    const editor = await edit(page, name, true);
    await expect(editor.getByLabel("工作狀態", { exact: true })).toHaveCount(0);
    await editor.getByRole("radio", { name: state, exact: true }).check();
    await editor.getByRole("button", { name: "儲存工作", exact: true }).click();
  };
  for (const name of ["確認參數", "確認異常流程", "畫出架構圖", "畫出完整分支"])
    await setChildState(name, "順利進行");
  await expect(
    parent(page, "編寫腳本").locator(".task-health-symbol"),
  ).toHaveText("◎");
  for (const [state, symbol, color] of [
    ["無方向", "×", "rgb(255, 99, 105)"],
    ["方案待決", "△", "rgb(255, 178, 36)"],
    ["執行中", "○", "rgb(82, 168, 255)"],
    ["順利進行", "◎", "rgb(69, 222, 196)"],
  ]) {
    await setChildState("確認參數", state);
    const symbolNode = parent(page, "編寫腳本").locator(".task-health-symbol");
    await expect(symbolNode).toHaveText(symbol);
    await expect(symbolNode).toHaveCSS("color", color);
  }
  await setChildState("確認參數", "無方向");
  await child(page, "確認參數").getByRole("checkbox").check();
  await expect(
    parent(page, "編寫腳本").locator(".task-health-symbol"),
  ).toHaveText("◎");
  await child(page, "確認參數").getByRole("checkbox").uncheck();
  await expect(
    parent(page, "編寫腳本").locator(".task-health-symbol"),
  ).toHaveText("×");
  const editor = await edit(page, "編寫腳本");
  await expect(editor.getByLabel("主工作狀態")).toHaveText("× 無方向");
  await expect(editor.getByRole("radio")).toHaveCount(0);
});

test("deleting the last child restores manual state selection for its parent", async ({
  page,
}) => {
  const title = "確認系統導入範圍與需求";
  await page
    .getByRole("button", { name: `甘特展開子任務 ${title}`, exact: true })
    .click();
  await page
    .getByRole("button", { name: `甘特新增子任務 ${title}`, exact: true })
    .click();
  await page.getByRole("radio", { name: "無方向", exact: true }).check();
  await page.getByRole("button", { name: "儲存工作", exact: true }).click();
  let editor = await edit(page, title);
  await expect(editor.getByRole("radio")).toHaveCount(0);
  await expect(editor.getByLabel("主工作狀態")).toHaveText("× 無方向");
  await editor.getByRole("button", { name: "取消", exact: true }).click();
  editor = await edit(page, "新子任務", true);
  await editor.getByRole("button", { name: "刪除工作", exact: true }).click();
  await editor.getByRole("button", { name: "確認刪除", exact: true }).click();
  editor = await edit(page, title);
  await expect(editor.getByRole("radio")).toHaveCount(5);
  await editor.getByRole("radio", { name: "順利進行", exact: true }).check();
  await editor.getByRole("button", { name: "儲存工作", exact: true }).click();
  await expect(parent(page, title).locator(".task-health-symbol")).toHaveText(
    "◎",
  );
});

test("project pencil remains independent, and task editing has no project tabs", async ({
  page,
}) => {
  await page.getByRole("button", { name: "展開工作空間", exact: true }).click();
  await page.getByRole("button", { name: "專案 RPA", exact: true }).click();
  await page.getByRole("button", { name: "編輯專案 RCM", exact: true }).click();
  const dialog = page.getByRole("dialog", {
    name: "編輯專案 RCM",
    exact: true,
  });
  await dialog.getByLabel("專案健康狀態", { exact: true }).selectOption("3");
  await dialog.getByRole("button", { name: "儲存專案", exact: true }).click();
  await expect(page.locator(".current-project")).toHaveText("RPA");
  await expect(
    page.getByRole("button", { name: "專案 RCM", exact: true }),
  ).toContainText("DR2-3");
  const editor = await edit(page, "建立自動化流程測試案例");
  await expect(editor.locator(".inline-tabs,.project-editor")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
});

test("owner avatar edits the task, while children keep independent owners", async ({
  page,
}) => {
  const prefix = page.getByRole("group", {
    name: "甘特工作導覽 編寫腳本",
    exact: true,
  });
  await prefix
    .getByRole("button", { name: "甘特 OWNER 自己", exact: true })
    .click();
  await page
    .getByRole("option", { name: "指派 OWNER 設備廠商", exact: true })
    .click();
  const editor = await edit(page, "編寫腳本");
  await expect(
    editor.getByRole("button", { name: "OWNER 設備廠商", exact: true }),
  ).toBeVisible();
  await editor.getByRole("button", { name: "取消", exact: true }).click();
  await page
    .getByRole("button", { name: "甘特展開子任務 編寫腳本", exact: true })
    .click();
  const childEditor = await edit(page, "錄製畫面", true);
  await expect(
    childEditor.getByRole("button", { name: "OWNER 自己", exact: true }),
  ).toBeVisible();
});

test("overdue extensions remain parent-only and editor stays inside the viewport", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "甘特展開子任務 編寫腳本", exact: true })
    .click();
  await page.clock.fastForward(10 * 86400000);
  await page.getByRole("button", { name: "月", exact: true }).click();
  const extension = parent(page, "編寫腳本").locator(".parent-overrun");
  await expect(extension).toBeVisible();
  await expect(extension).toHaveCSS("border-top-style", "dashed");
  await expect(page.locator(".is-subtask .schedule-overrun")).toHaveCount(0);
  const editor = await edit(page, "畫出完整分支", true);
  const bounds = (await editor.boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(
    page.viewportSize()!.height,
  );
  await expect(page.locator(".task-row .inline-panel")).toHaveCount(0);
});

test("delete confirms and removes the family from the plot", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "甘特展開子任務 編寫腳本", exact: true })
    .click();
  const editor = await edit(page, "編寫腳本");
  await editor.getByRole("button", { name: "刪除工作", exact: true }).click();
  await expect(editor).toContainText("6 個子任務");
  await editor.getByRole("button", { name: "確認刪除", exact: true }).click();
  await expect(parent(page, "編寫腳本")).toHaveCount(0);
  await expect(page.locator(".plot-child-label")).toHaveCount(0);
});
