import { expect, test } from "@playwright/test";

test("landing is functional and the integrated workspace opens only on request", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "Desktop navigation");
  await page.goto("/");
  await expect(page.getByRole("region", { name: /工作甘特圖/ })).toBeVisible();
  await expect(page.locator(".sidebar")).toHaveCSS("width", "52px");
  await expect(page.locator("#workspace-projects")).toBeHidden();
  await expect(page.getByText(/Autopilot|Work Agent|UI Preview/)).toHaveCount(
    0,
  );
  await expect(page.locator(".vp-agent-composer")).toHaveCount(0);
  const open = page.getByRole("button", { name: "展開工作空間", exact: true });
  await expect(open).toHaveAttribute("aria-expanded", "false");
  await open.click();
  await expect(page.locator("#workspace-projects")).toBeVisible();
  await page.getByRole("button", { name: "專案 RPA", exact: true }).click();
  await expect(page.locator(".current-project")).toHaveText("RPA");
  await page.getByRole("button", { name: "收合工作空間", exact: true }).click();
  await expect(page.locator("#workspace-projects")).toBeHidden();
  await expect(page.locator(".current-project")).toHaveText("RPA");
  await page.getByRole("button", { name: "OWNER 管理", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "關閉", exact: true }).click();
  await page.getByRole("button", { name: "新增工作", exact: true }).click();
  await page.getByLabel("工作名稱", { exact: true }).fill("新介面測試");
  await page.getByRole("button", { name: "儲存工作", exact: true }).click();
  await page
    .getByRole("button", { name: "編輯甘特 新介面測試", exact: true })
    .focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".inline-task-editor")).toBeVisible();
});
