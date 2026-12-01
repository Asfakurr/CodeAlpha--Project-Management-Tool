import { expect, test } from "@playwright/test";

test("Wave 0 foundation home renders expected heading", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "APM Tools — Wave 0 Foundation" }),
  ).toBeVisible();
});
