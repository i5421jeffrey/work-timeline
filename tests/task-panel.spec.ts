import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Desktop task panel");
  await page.goto("/");
  await expect(page.locator(".gantt")).toBeVisible();
});

test("task list starts collapsed and keeps dates centered when toggled", async ({
  page,
}) => {
  await expect(page.locator(".tree-header")).toBeHidden();
  await expect(
    page.getByRole("button", { name: "展開工作清單", exact: true }),
  ).toHaveAttribute("aria-expanded", "false");
  for (const name of ["展開工作清單", "收合工作清單"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect
      .poll(() =>
        page.locator(".gantt").evaluate((node) => {
          const width = parseFloat(
            getComputedStyle(node).getPropertyValue("--task-list-width"),
          );
          return Math.abs(
            node.querySelector(".today-line")!.getBoundingClientRect().left -
              (node.getBoundingClientRect().left +
                width +
                (node.clientWidth - width) / 2),
          );
        }),
      )
      .toBeLessThan(3);
  }
  await expect(page.locator(".tree-header")).toBeHidden();
});

test("list background fills empty space and masks the timeline even when there are no tasks", async ({
  page,
}) => {
  await page.getByRole("button", { name: "展開工作清單", exact: true }).click();
  await page.getByRole("button", { name: "展開工作空間", exact: true }).click();
  await page.getByRole("button", { name: "專案 未分類", exact: true }).click();
  await expect(page.getByText("尚無工作", { exact: true })).toBeVisible();
  const checkCoverage = () =>
    page.locator(".gantt").evaluate((node) => {
      const bounds = node.getBoundingClientRect();
      const point = document.elementFromPoint(
        bounds.left + 30,
        bounds.bottom - 30,
      );
      return !!point?.closest(".task-list-underlay");
    });
  await expect.poll(checkCoverage).toBe(true);
  await page.locator(".gantt").evaluate((node) => {
    node.scrollLeft += 2000;
  });
  await expect.poll(checkCoverage).toBe(true);
  await expect(page.locator(".today-line")).toBeHidden();
});

test("editor floats beside its row, saves, and closes with Escape", async ({
  page,
}) => {
  await page.getByRole("button", { name: "展開工作清單", exact: true }).click();
  const row = page
    .locator(".task-row")
    .filter({
      has: page.getByRole("button", {
        name: "確認系統導入範圍與需求",
        exact: true,
      }),
    });
  const before = (await row.boundingBox())!;
  await row
    .getByRole("button", {
      name: "編輯工作 確認系統導入範圍與需求",
      exact: true,
    })
    .click();
  const editor = page.getByRole("dialog", {
    name: "編輯工作 確認系統導入範圍與需求",
    exact: true,
  });
  await expect(editor).toBeVisible();
  const bounds = (await editor.boundingBox())!;
  const list = (await row.locator(".task-left").boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(list.x + list.width);
  expect(bounds.y).toBeLessThanOrEqual(before.y + before.height);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(
    page.viewportSize()!.height - 10,
  );
  expect((await row.boundingBox())!.y).toBe(before.y);
  await expect(row.locator(".inline-panel")).toHaveCount(0);
  await editor.getByLabel("工作名稱", { exact: true }).fill("浮動編輯已儲存");
  await editor.getByRole("button", { name: "儲存工作", exact: true }).click();
  await expect(editor).toHaveCount(0);
  await page
    .getByRole("button", { name: "編輯工作 浮動編輯已儲存", exact: true })
    .click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".task-popover")).toHaveCount(0);
});

test("collapsed timeline can open an editor and quick-add reveals the list", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "編輯甘特 編寫腳本", exact: true })
    .focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".task-popover")).toBeVisible();
  await page.getByRole("button", { name: "關閉工作編輯", exact: true }).click();
  await page.getByRole("button", { name: "新增工作", exact: true }).click();
  await expect(page.locator(".tree-header")).toBeVisible();
  await expect(page.getByLabel("工作名稱", { exact: true })).toBeVisible();
});
