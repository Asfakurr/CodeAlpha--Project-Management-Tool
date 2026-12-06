import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "Password123!";

async function registerUser(page: Page, input: { name: string; email: string }): Promise<void> {
  await page.goto("/register");
  await page.getByLabel("Full name").fill(input.name);
  await page.getByLabel("Email").fill(input.email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/projects$/);
}

test("realtime notifications: assignee receives live toasts/badges and can mark them read", async ({
  browser,
}) => {
  test.setTimeout(180_000);

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const ownerEmail = `e2e-realtime-owner-${suffix}@example.com`;
  const memberName = `E2E Member ${suffix}`;
  const memberEmail = `e2e-realtime-member-${suffix}@example.com`;
  const projectName = `E2E Realtime ${suffix}`;
  const taskTitle = `Realtime task ${suffix}`;
  const commentBody = `Realtime comment ${suffix}`;

  // The member registers first and stays on the projects page with a live realtime socket.
  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  await registerUser(memberPage, { name: memberName, email: memberEmail });

  // The owner registers, creates a project and adds the member to it.
  const ownerContext = await browser.newContext();
  const ownerPage = await ownerContext.newPage();
  await registerUser(ownerPage, { name: `E2E Owner ${suffix}`, email: ownerEmail });

  await ownerPage.getByRole("button", { name: "New Project" }).click();
  await ownerPage.getByLabel("Project name").fill(projectName);
  await ownerPage.getByRole("button", { name: "Create Project" }).click();
  await expect(ownerPage).toHaveURL(/\/projects\/[0-9a-f-]+\/boards\/[0-9a-f-]+$/);
  const boardUrl = ownerPage.url();

  await ownerPage.getByRole("link", { name: "Project Settings & Members" }).click();
  await expect(ownerPage).toHaveURL(/\/projects\/[0-9a-f-]+\/settings$/);
  await ownerPage.getByLabel("Add member by email").fill(memberEmail);
  await ownerPage.getByRole("button", { name: "Add Member" }).click();
  await expect(ownerPage.getByText(memberName)).toBeVisible();

  // The member receives a live TASK_ASSIGNED notification once assigned below.
  await ownerPage.goto(boardUrl);
  await ownerPage.getByLabel("New task in To Do").fill(taskTitle);
  await ownerPage
    .locator("form", { has: ownerPage.getByLabel("New task in To Do") })
    .getByRole("button", { name: "Add" })
    .click();
  await ownerPage.getByRole("link", { name: taskTitle }).click();

  const modal = ownerPage.getByRole("dialog", { name: "Task details" });
  await expect(modal).toBeVisible();

  const assignResponse = ownerPage.waitForResponse(
    (response) =>
      response.url().includes("/assignees") &&
      response.request().method() === "PUT" &&
      response.ok(),
  );
  await modal.getByText(memberName).click();
  await assignResponse;

  // The member should now see the live assignment notification (plus the earlier member-added one).
  await expect(memberPage.getByTestId("toast").filter({ hasText: "Task assigned" })).toBeVisible();
  await expect(memberPage.getByTestId("notifications-unread-badge")).toHaveText("2");

  // Posting a comment fans out a live COMMENT_ADDED notification to the assignee.
  await modal.getByLabel("Add a comment").fill(commentBody);
  await modal.getByRole("button", { name: "Post" }).click();
  await expect(modal.getByText(commentBody)).toBeVisible();

  await expect(memberPage.getByTestId("toast").filter({ hasText: "New comment" })).toBeVisible();
  await expect(memberPage.getByTestId("notifications-unread-badge")).toHaveText("3");

  // Open the notifications panel, verify the items, and mark everything read.
  await memberPage.getByTestId("notifications-button").click();
  const panel = memberPage.getByTestId("notifications-panel");
  await expect(panel).toBeVisible();
  await expect(panel.getByText("Project member added", { exact: true })).toBeVisible();
  await expect(panel.getByText("Task assigned", { exact: true })).toBeVisible();
  await expect(panel.getByText("New comment", { exact: true })).toBeVisible();

  await panel.getByRole("button", { name: "Mark all read" }).click();
  await expect(memberPage.getByTestId("notifications-unread-badge")).toHaveCount(0);

  await memberContext.close();
  await ownerContext.close();
});
