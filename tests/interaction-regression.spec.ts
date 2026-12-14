import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }, info) => {
  test.skip(
    !info.project.name.startsWith("desktop"),
    "Desktop pointer regression",
  );
  await page.goto("/");
  await expect(page.locator(".gantt")).toBeVisible();
});

test("OWNER manager avatars remain square instead of expanding with text", async ({
  page,
}) => {
  await page.getByRole("button", { name: "OWNER 管理", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const check = async () => {
    for (const avatar of await dialog
      .locator(".manager-list .owner-avatar")
      .all()) {
      const box = (await avatar.boundingBox())!;
      expect(box.width).toBe(box.height);
      expect(box.width).toBeLessThanOrEqual(28);
      await expect(avatar).toHaveCSS("flex-grow", "0");
    }
  };
  await check();
  await dialog.getByLabel("OWNER 名稱", { exact: true }).fill("測試人員");
  await dialog.getByRole("button", { name: "新增 OWNER", exact: true }).click();
  await expect(
    dialog.locator(".manager-list > div").filter({ hasText: "測試人員" }),
  ).toBeVisible();
  await check();
});

test("real mouse clicks open long and short task bars, including the leading text area", async ({
  page,
}) => {
  const longName = "確認系統導入範圍與需求";
  await page
    .getByRole("button", { name: `編輯甘特 ${longName}`, exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: `編輯工作 ${longName}`, exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  const bar = page
    .getByRole("button", { name: `編輯甘特 ${longName}`, exact: true })
    .locator("..");
  const box = (await bar.boundingBox())!;
  await page.mouse.click(box.x + 5, box.y + box.height / 2);
  await expect(page.locator(".task-popover")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "新增工作", exact: true }).click();
  await page.getByLabel("工作名稱", { exact: true }).fill("123");
  await page.getByRole("button", { name: "儲存工作", exact: true }).click();
  await page.getByRole("button", { name: "編輯甘特 123", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "編輯工作 123", exact: true }),
  ).toBeVisible();
});

test("a real drag reschedules without opening an editor and a handle click is not editing", async ({
  page,
}) => {
  const name = "確認系統導入範圍與需求";
  const open = page.getByRole("button", {
    name: `編輯甘特 ${name}`,
    exact: true,
  });
  const bar = open.locator("..");
  const handle = bar.getByRole("slider", {
    name: `調整DUE DATE ${name}`,
    exact: true,
  });
  const before = Number(await handle.getAttribute("aria-valuenow"));
  const box = (await open.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 64, box.y + box.height / 2, {
    steps: 10,
  });
  await page.mouse.up();
  await expect(handle).toHaveAttribute(
    "aria-valuenow",
    String(before + 86400000),
  );
  await expect(page.locator(".task-popover")).toHaveCount(0);
  await handle.click();
  await expect(page.locator(".task-popover")).toHaveCount(0);
  await open.click();
  await expect(page.locator(".task-popover")).toBeVisible();
});
