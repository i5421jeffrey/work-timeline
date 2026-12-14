import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Desktop plot checklist");
  await page.goto("/");
  await expect(page.locator(".gantt")).toBeVisible();
});

test("sidebar pencil edits the project without switching selection or using task tabs", async ({
  page,
}) => {
  await page.getByRole("button", { name: "展開工作空間", exact: true }).click();
  await page.getByRole("button", { name: "專案 RPA", exact: true }).click();
  await page.getByRole("button", { name: "編輯專案 RCM", exact: true }).click();
  const editor = page.getByRole("dialog", {
    name: "編輯專案 RCM",
    exact: true,
  });
  await expect(editor.getByLabel("專案名稱", { exact: true })).toHaveValue(
    "RCM",
  );
  await editor.getByLabel("專案健康狀態", { exact: true }).selectOption("3");
  await editor.getByRole("button", { name: "儲存專案", exact: true }).click();
  await expect(editor).toHaveCount(0);
  await expect(page.locator(".current-project")).toHaveText("RPA");
  await expect(
    page.getByRole("button", { name: "專案 RCM", exact: true }),
  ).toContainText("DR2-3");
  await page.getByRole("button", { name: "專案 RCM", exact: true }).click();
  await page
    .getByRole("button", {
      name: "編輯甘特 確認系統導入範圍與需求",
      exact: true,
    })
    .focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".task-popover")).toBeVisible();
  await expect(
    page.locator(".task-popover .inline-tabs,.task-popover .project-editor"),
  ).toHaveCount(0);
});

test("plot arrow shows compact colored text and stays synchronized with the list", async ({
  page,
}) => {
  const arrow = page.getByRole("button", {
    name: "甘特展開子任務 編寫腳本",
    exact: true,
  });
  await expect(page.locator(".tree-header")).toBeHidden();
  await arrow.click();
  await expect(page.locator(".plot-child-label")).toHaveCount(6);
  await expect(page.locator(".plot-child-label.completed")).toHaveCount(2);
  await expect(page.locator(".plot-child-label.incomplete")).toHaveCount(4);
  await expect(page.locator(".plot-child-label.completed").first()).toHaveCSS(
    "color",
    "rgb(119, 201, 172)",
  );
  await expect(
    page.locator(".plot-child-label.completed .plot-child-dot").first(),
  ).toHaveCSS("background-color", "rgb(119, 201, 172)");
  await expect(
    page.locator(".plot-child-label.incomplete .plot-child-dot").first(),
  ).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(page.locator(".plot-child-label.incomplete").first()).toHaveCSS(
    "color",
    "rgb(238, 242, 239)",
  );
  await expect(page.locator(".plot-child-label").first()).toHaveCSS(
    "border-top-width",
    "0px",
  );
  await expect(page.locator(".plot-child-label").first()).toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  );
  expect(
    (await page.locator(".plot-child-label").first().boundingBox())!.height,
  ).toBe(28);
  await expect(page.locator(".task-popover")).toHaveCount(0);
  await page.getByRole("button", { name: "展開工作清單", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "收合子任務 編寫腳本", exact: true }),
  ).toHaveAttribute("aria-expanded", "true");
  await page
    .getByRole("checkbox", { name: "完成子任務 確認參數", exact: true })
    .check();
  await expect(
    page.getByRole("button", {
      name: "編輯甘特子任務 確認參數，已完成",
      exact: true,
    }),
  ).toHaveClass(/completed/);
  await page
    .getByRole("button", { name: "甘特收合子任務 編寫腳本", exact: true })
    .click();
  await expect(page.locator(".plot-child-label")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "展開子任務 編寫腳本", exact: true }),
  ).toHaveAttribute("aria-expanded", "false");
});

test("plot owner changes the same task and leaf tasks have no expansion arrow", async ({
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
  await expect(
    prefix.getByRole("button", { name: "甘特 OWNER 設備廠商", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "展開工作清單", exact: true }).click();
  const row = page
    .locator(".task-row")
    .filter({
      has: page.getByRole("button", { name: "編寫腳本", exact: true }),
    });
  await expect(
    row
      .locator(".task-left")
      .getByRole("button", { name: "OWNER 設備廠商", exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("group", {
        name: "甘特工作導覽 確認系統導入範圍與需求",
        exact: true,
      })
      .locator(".plot-expand"),
  ).toHaveCount(0);
  await expect(page.locator(".task-popover")).toHaveCount(0);
});

test("adding on the plot creates a real child, then its text opens the task editor", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "甘特展開子任務 編寫腳本", exact: true })
    .click();
  await page
    .getByRole("button", { name: "甘特新增子任務 編寫腳本", exact: true })
    .click();
  await page.getByLabel("工作名稱", { exact: true }).fill("右側新增驗證");
  await page.getByLabel("工作名稱", { exact: true }).press("Enter");
  await expect(page.locator(".plot-child-label")).toHaveCount(7);
  await page
    .getByRole("button", {
      name: "編輯甘特子任務 右側新增驗證，未完成",
      exact: true,
    })
    .click();
  const editor = page.locator(".task-popover");
  await editor
    .getByLabel("工作狀態", { exact: true })
    .selectOption("completed");
  await editor.getByRole("button", { name: "儲存工作", exact: true }).click();
  await expect(
    page.getByRole("button", {
      name: "編輯甘特子任務 右側新增驗證，已完成",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("checkbox", {
      name: "完成子任務 右側新增驗證",
      exact: true,
    }),
  ).toBeChecked();
  await expect(page.locator(".is-subtask .task-bar")).toHaveCount(0);
});
