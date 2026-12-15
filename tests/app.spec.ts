import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const gantt = (page: Page) => page.getByRole("region", { name: /工作甘特圖/ });
const bar = (page: Page, title: string) =>
  page.getByRole("button", { name: `查看甘特 ${title}`, exact: true });
const taskRow = (page: Page, title: string) =>
  gantt(page)
    .locator(".task-row")
    .filter({ has: bar(page, title) });
const details = (page: Page, title: string) =>
  page.getByRole("dialog", { name: `工作資訊 ${title}`, exact: true });
const close = (page: Page, title: string) =>
  details(page, title).getByRole("button", { name: "關閉", exact: true }).tap();
async function openList(page: Page) {
  const toggle = page.getByRole("button", { name: "展開甘特工作清單" });
  if (await toggle.isVisible()) await toggle.tap();
}
const visibleCenter = (page: Page) =>
  gantt(page).evaluate((element) => {
    const width =
      element.querySelector(".tree-header")?.getBoundingClientRect().width ?? 0;
    return element.scrollLeft + (element.clientWidth - width) / 2;
  });

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(gantt(page)).toBeVisible();
});

test("narrow phone starts folded and changing the list does not shift the date being browsed", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 570 });
  const chart = gantt(page);
  await expect(
    page.getByRole("button", { name: "展開甘特工作清單" }),
  ).toHaveAttribute("aria-expanded", "false");
  await expect(
    chart.locator(".task-left,.tree-header,.task-list-underlay"),
  ).toHaveCount(0);
  await expect(chart.getByRole("slider")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect
    .poll(async () => {
      const label = await bar(page, "確認系統導入範圍與需求")
        .locator(".bar-task-title")
        .boundingBox();
      const bounds = await chart.boundingBox();
      return !!label && !!bounds && label.x >= bounds.x && label.width > 0;
    })
    .toBe(true);
  await chart.evaluate((element) => {
    element.scrollLeft += 384;
  });
  await expect(page.locator(".workspace-footer")).toContainText("手動瀏覽");
  const before = await visibleCenter(page);
  await openList(page);
  await expect(chart.locator(".tree-header")).toContainText("OWNER");
  await expect(chart.locator(".tree-header")).toContainText("DUE DATE");
  await expect
    .poll(async () => Math.abs((await visibleCenter(page)) - before))
    .toBeLessThan(2);
  await page.getByRole("button", { name: "收合甘特工作清單" }).tap();
  await expect(chart.locator(".tree-header")).toHaveCount(0);
  await expect
    .poll(async () => Math.abs((await visibleCenter(page)) - before))
    .toBeLessThan(2);
});

test("mobile offers project browsing, no planning or management controls, and only state is editable", async ({
  page,
}) => {
  const graph = (await page.locator(".timeline-wrap").boundingBox())!;
  expect(graph.y).toBeLessThan(165);
  expect(graph.height / page.viewportSize()!.height).toBeGreaterThan(0.7);
  for (const name of [
    "新增工作",
    "新增專案",
    "專案管理",
    "OWNER 管理",
    "編輯專案 RCM",
  ])
    await expect(page.getByRole("button", { name, exact: true })).toHaveCount(
      0,
    );
  const nav = page.getByRole("navigation", { name: "手機專案切換" });
  await expect(nav.getByText("RCM", { exact: true })).toBeVisible();
  await nav.getByRole("button", { name: "專案 RCM", exact: true }).tap();
  await expect(page.locator(".current-project")).toHaveText("RCM");
  await nav.getByRole("button", { name: "全部", exact: true }).tap();

  const title = "確認系統導入範圍與需求";
  const row = taskRow(page, title);
  const before = await row.evaluate((node) => ({
    start: (node as HTMLElement).dataset.startDate,
    end: (node as HTMLElement).dataset.dueDate,
    project: (node as HTMLElement).dataset.projectId,
  }));
  await bar(page, title).tap();
  const sheet = details(page, title);
  await expect(sheet).toContainText("OWNER");
  await expect(sheet).toContainText("工作內容");
  await expect(sheet.locator("time")).toHaveCount(2);
  await expect(sheet.locator("input, textarea")).toHaveCount(0);
  await expect(sheet.getByRole("combobox")).toHaveCount(1);
  for (const option of ["順利進行", "執行中", "方案待決", "無方向", "已完成"])
    await expect(
      sheet.getByRole("option", { name: new RegExp(option) }),
    ).toHaveCount(1);
  for (const name of ["儲存工作", "刪除工作", "新增子任務"])
    await expect(sheet.getByRole("button", { name, exact: true })).toHaveCount(
      0,
    );
  await sheet
    .getByRole("combobox", { name: "任務狀態" })
    .selectOption("on_track");
  await expect(row.locator(".task-bar")).toHaveAttribute(
    "aria-label",
    /順利進行/,
  );
  await close(page, title);
  await expect(bar(page, title)).toBeFocused();
  expect(
    await row.evaluate((node) => ({
      start: (node as HTMLElement).dataset.startDate,
      end: (node as HTMLElement).dataset.dueDate,
      project: (node as HTMLElement).dataset.projectId,
    })),
  ).toEqual(before);
});

test("mobile children can finish and reopen the parent without exposing task maintenance", async ({
  page,
}) => {
  const root = "編寫腳本";
  await openList(page);
  await expect(taskRow(page, root).locator(".subtask-count")).toHaveText("2/6");
  await taskRow(page, root)
    .getByRole("button", { name: root, exact: true })
    .tap();
  await expect(details(page, root).getByRole("combobox")).toHaveCount(0);
  await expect(details(page, root).getByLabel("主工作狀態")).toBeVisible();
  await details(page, root)
    .getByRole("button", { name: "展開子任務", exact: true })
    .tap();
  await expect(gantt(page).locator(".is-subtask")).toHaveCount(6);
  await expect(
    gantt(page).getByRole("button", { name: /新增子任務|移動專案|指派 OWNER/ }),
  ).toHaveCount(0);
  const titles = ["確認參數", "確認異常流程", "畫出架構圖", "畫出完整分支"];
  const child = taskRow(page, titles[0]);
  const due = await child.locator("time").getAttribute("datetime");
  const owner = await child.locator(".owner-avatar").getAttribute("style");
  for (const title of titles) {
    await taskRow(page, title)
      .getByRole("button", { name: title, exact: true })
      .tap();
    await details(page, title)
      .getByRole("combobox", { name: "任務狀態" })
      .selectOption("completed");
    await expect(taskRow(page, title).locator(".task-bar")).toHaveAttribute(
      "aria-label",
      /已完成/,
    );
    await close(page, title);
  }
  await expect(taskRow(page, root).locator(".subtask-count")).toHaveText("6/6");
  await taskRow(page, root)
    .getByRole("button", { name: root, exact: true })
    .tap();
  await expect(details(page, root).getByLabel("主工作狀態")).toHaveText(
    "✓ 已完成",
  );
  await close(page, root);
  await child.getByRole("button", { name: titles[0], exact: true }).tap();
  await details(page, titles[0])
    .getByRole("combobox", { name: "任務狀態" })
    .selectOption("blocked");
  await expect(taskRow(page, root).locator(".subtask-count")).toHaveText("5/6");
  await close(page, titles[0]);
  await expect(child.locator("time")).toHaveAttribute("datetime", due!);
  await expect(child.locator(".owner-avatar")).toHaveAttribute("style", owner!);
  await taskRow(page, root)
    .getByRole("button", { name: root, exact: true })
    .tap();
  await expect(details(page, root).getByLabel("主工作狀態")).toHaveText(
    "× 無方向",
  );
});

test("a touch swipe over the bar browses instead of editing or rescheduling", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile", "Chromium touch injection");
  const title = "確認系統導入範圍與需求";
  const row = taskRow(page, title);
  const due = await row.getAttribute("data-due-date");
  const start = await row.getAttribute("data-start-date");
  const point = await row.locator(".bar-task-title").boundingBox();
  const previous = await visibleCenter(page);
  const cdp = await page.context().newCDPSession(page);
  const x = Math.max(155, point!.x + 10),
    y = point!.y + point!.height / 2;
  try {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    for (const distance of [15, 30, 45, 60, 75, 90])
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: x - distance, y }],
      });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect
      .poll(async () => (await visibleCenter(page)) - previous)
      .toBeGreaterThan(30);
  } finally {
    await cdp.detach();
  }
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(row).toHaveAttribute("data-due-date", due!);
  await expect(row).toHaveAttribute("data-start-date", start!);
});

test("today remains centered, browsing pauses follow, and zoom does not recenter", async ({
  page,
}) => {
  const chart = gantt(page);
  const distance = () =>
    chart.evaluate((el) => {
      const line = el.querySelector(".today-line")!.getBoundingClientRect();
      const bounds = el.getBoundingClientRect();
      return Math.abs(line.left - (bounds.left + el.clientWidth / 2));
    });
  await expect.poll(distance).toBeLessThan(3);
  await chart.evaluate((el) => {
    el.scrollLeft += 600;
  });
  await expect(page.locator(".workspace-footer")).toContainText("手動瀏覽");
  await page.getByRole("button", { name: "今天", exact: true }).tap();
  await expect.poll(distance).toBeLessThan(3);
  await chart.evaluate((el) => {
    el.scrollLeft += 800;
  });
  await page.getByRole("button", { name: "月", exact: true }).tap();
  await expect(page.locator(".workspace-footer")).toContainText("手動瀏覽");
  expect(await distance()).toBeGreaterThan(150);
});

test("ISO weeks include their week-year and weekends have the same styling", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-01-01T12:00:00+08:00") });
  await page.reload();
  await page.getByRole("button", { name: "月", exact: true }).tap();
  await expect(
    page.locator(".week-cell").filter({ hasText: "2026 W01" }),
  ).toBeVisible();
  await expect(page.locator(".grid-day.weekend,.date-cell.muted")).toHaveCount(
    0,
  );
  const colors = await page
    .locator(".date-cell")
    .evaluateAll((nodes) =>
      nodes.map((el) => getComputedStyle(el).backgroundColor),
    );
  expect(new Set(colors).size).toBe(1);
});

test("crossing midnight moves the chart but preserves due dates", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-12-10T23:59:50+08:00") });
  await page.reload();
  const row = taskRow(page, "確認系統導入範圍與需求");
  const taskBar = row.locator(".task-bar");
  await expect(taskBar).toBeVisible();
  const left = await taskBar.evaluate((el) =>
    parseFloat((el as HTMLElement).style.left),
  );
  const due = await row.getAttribute("data-due-date");
  await page.clock.fastForward(40_000);
  await expect(page.locator(".today-label")).toContainText("12/11");
  await expect
    .poll(() =>
      taskBar.evaluate((el) => parseFloat((el as HTMLElement).style.left)),
    )
    .toBe(left - 64);
  await expect(row).toHaveAttribute("data-due-date", due!);
});
