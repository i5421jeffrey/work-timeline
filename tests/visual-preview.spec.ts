import { expect, test } from "@playwright/test";

test("desktop landing is a static visual concept with no data API calls", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "Desktop UI concept only");
  const dataRequests: string[] = [];
  page.on("request", (request) => {
    if (/\/(?:auth|rest)\/v1\//.test(request.url()))
      dataRequests.push(request.url());
  });
  await page.goto("/");
  await expect(page.locator(".visual-preview")).toBeVisible();
  await expect(page.getByText("UI Preview", { exact: true })).toBeVisible();
  await expect(
    page.getByLabel("子任務 Checklist").getByRole("checkbox"),
  ).toHaveCount(6);
  await expect(page.locator(".vp-work-row")).toHaveCount(5);
  await page.getByRole("button", { name: "新增工作", exact: true }).click();
  await page
    .getByRole("checkbox", { name: "確認執行參數", exact: true })
    .click();
  await page.getByRole("button", { name: "傳送示意", exact: true }).click();
  await expect(page.locator(".vp-work-row")).toHaveCount(5);
  await expect(
    page.getByRole("checkbox", { name: "確認執行參數", exact: true }),
  ).not.toBeChecked();
  await expect(
    page.locator(".visual-preview input,.visual-preview form"),
  ).toHaveCount(0);
  expect(dataRequests).toEqual([]);
});
