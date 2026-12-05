import { describe, expect, it } from "vitest";
import { selectCommentNotificationRecipients } from "./notifications.service.js";

describe("@apm/api Wave 3 notifications service", () => {
  it("selects task assignees for comment notifications excluding the comment author", () => {
    expect(
      selectCommentNotificationRecipients(
        ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"],
        "11111111-1111-4111-8111-111111111111",
      ),
    ).toEqual(["22222222-2222-4222-8222-222222222222"]);
  });

  it("deduplicates recipients and ignores empty author", () => {
    expect(
      selectCommentNotificationRecipients(
        ["11111111-1111-4111-8111-111111111111", "11111111-1111-4111-8111-111111111111"],
        null,
      ),
    ).toEqual(["11111111-1111-4111-8111-111111111111"]);
  });

  it("returns no recipients when there are no assignees or no author filtering applies", () => {
    expect(selectCommentNotificationRecipients([], "11111111-1111-4111-8111-111111111111")).toEqual(
      [],
    );
  });
});
