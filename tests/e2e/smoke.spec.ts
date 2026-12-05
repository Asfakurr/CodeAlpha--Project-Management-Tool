import { expect, test } from "@playwright/test";

test("Unauthenticated home redirects to Wave 2 sign-in view", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Sign in to apmTools" })).toBeVisible();
});
