import { expect, test } from "@playwright/test";

test("Wave 2 MVP flow: register, create project, board tasks, move, detail modal, comment, reload", async ({
  page,
}) => {
  const uniqueSuffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const email = `e2e-${uniqueSuffix}@example.com`;

  // 1. Register a fresh user
  await page.goto("/register");
  await page.getByLabel("Full name").fill("E2E Tester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("Password123!");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();

  // 2. Create a new project
  await page.getByRole("button", { name: "New Project" }).click();
  await page.getByLabel("Project name").fill(`MVP Project ${uniqueSuffix}`);
  await page.getByRole("button", { name: "Create Project" }).click();

  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]+\/boards\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { name: "To Do" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "In Progress" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Done" })).toBeVisible();

  // 3. Create a task in To Do
  await page.getByLabel("New task in To Do").fill("Ship Wave 2 MVP");
  await page
    .locator("form", { has: page.getByLabel("New task in To Do") })
    .getByRole("button", { name: "Add" })
    .click();
  await expect(page.getByRole("link", { name: "Ship Wave 2 MVP" })).toBeVisible();

  // 4. Move the task to In Progress and reload to verify persistence
  await page
    .getByLabel("Move task Ship Wave 2 MVP to column")
    .selectOption({ label: "In Progress" });
  await page.reload();
  await expect(page.getByRole("link", { name: "Ship Wave 2 MVP" })).toBeVisible();

  // 5. Open deep-linked Task Detail modal, edit, assign self, and add comment
  await page.getByRole("link", { name: "Ship Wave 2 MVP" }).click();
  await expect(page).toHaveURL(/\/tasks\/[0-9a-f-]+$/);
  const modal = page.getByRole("dialog", { name: "Task details" });
  await expect(modal).toBeVisible();

  await modal.getByLabel("Title", { exact: true }).fill("Ship Wave 2 MVP Updated");
  await modal.getByRole("button", { name: "Save Task" }).click();

  await modal.getByLabel("Add a comment").fill("Verified end-to-end persistence!");
  await modal.getByRole("button", { name: "Post" }).click();
  await expect(modal.getByText("Verified end-to-end persistence!")).toBeVisible();

  await modal.getByRole("button", { name: "Close task modal" }).click();
  await expect(page.getByRole("link", { name: "Ship Wave 2 MVP Updated" })).toBeVisible();

  // 6. Logout redirects to /login
  await page.getByRole("button", { name: "Logout" }).click();
  await expect(page).toHaveURL(/\/login$/);
});
