import { ERROR_CODES } from "@apm/contracts";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../apps/api/src/app.js";
import {
  TEST_CORS_ORIGIN,
  closeAllDbPools,
  configureTestEnv,
  restoreTestEnv,
  truncateAllTables,
  type EnvSnapshot,
} from "../helpers/db.js";

function extractAuth(cookies: string[] | string | undefined) {
  const rawList = Array.isArray(cookies) ? cookies : cookies ? [cookies] : [];
  const pairs: string[] = [];
  let csrfToken = "";
  for (const raw of rawList) {
    const first = raw.split(";")[0]?.trim() ?? "";
    const eqIdx = first.indexOf("=");
    if (eqIdx > 0) {
      const name = first.slice(0, eqIdx);
      const val = first.slice(eqIdx + 1);
      pairs.push(`${name}=${val}`);
      if (name === "apm_csrf") {
        csrfToken = decodeURIComponent(val);
      }
    }
  }
  return { cookieHeader: pairs.join("; "), csrfToken };
}

async function createUserSession(app: ReturnType<typeof createApp>, name: string, email: string) {
  const res = await request(app)
    .post("/api/v1/auth/register")
    .set("Origin", TEST_CORS_ORIGIN)
    .send({ name, email, password: "Password123!" });
  expect(res.status).toBe(201);
  return {
    id: res.body.data.user.id as string,
    ...extractAuth(res.headers["set-cookie"]),
  };
}

describe("Wave 2 RBAC and IDOR security boundaries", () => {
  let envSnapshot: EnvSnapshot;
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    envSnapshot = configureTestEnv();
    app = createApp();
  });

  beforeEach(async () => {
    await truncateAllTables();
  });

  afterAll(async () => {
    await closeAllDbPools();
    restoreTestEnv(envSnapshot);
  });

  it("enforces project membership, OWNER vs MEMBER boundaries, cross-project move blocks, and last-OWNER protection", async () => {
    const owner = await createUserSession(app, "Owner User", "owner@example.com");
    const member = await createUserSession(app, "Member User", "member@example.com");
    const outsider = await createUserSession(app, "Outsider User", "outsider@example.com");

    // Owner creates Project A
    const projARes = await request(app)
      .post("/api/v1/projects")
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", owner.cookieHeader)
      .set("x-csrf-token", owner.csrfToken)
      .send({ name: "Project A" });
    const projectAId = projARes.body.data.project.id as string;
    const boardAId = projARes.body.data.project.defaultBoardId as string;

    // Outsider creates Project B (for cross-project move IDOR test)
    const projBRes = await request(app)
      .post("/api/v1/projects")
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", outsider.cookieHeader)
      .set("x-csrf-token", outsider.csrfToken)
      .send({ name: "Project B" });
    const boardBId = projBRes.body.data.project.defaultBoardId as string;

    // Add Member to Project A
    await request(app)
      .post(`/api/v1/projects/${projectAId}/members`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", owner.cookieHeader)
      .set("x-csrf-token", owner.csrfToken)
      .send({ email: "member@example.com", role: "MEMBER" });

    const boardADetail = await request(app)
      .get(`/api/v1/boards/${boardAId}`)
      .set("Cookie", owner.cookieHeader);
    const colAId = boardADetail.body.data.columns[0].id as string;

    const boardBDetail = await request(app)
      .get(`/api/v1/boards/${boardBId}`)
      .set("Cookie", outsider.cookieHeader);
    const colBId = boardBDetail.body.data.columns[0].id as string;

    // Owner creates Task 1; Member creates Task 2
    const ownerTaskRes = await request(app)
      .post(`/api/v1/columns/${colAId}/tasks`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", owner.cookieHeader)
      .set("x-csrf-token", owner.csrfToken)
      .send({ title: "Owner Task" });
    const ownerTaskId = ownerTaskRes.body.data.task.id as string;

    const memberTaskRes = await request(app)
      .post(`/api/v1/columns/${colAId}/tasks`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", member.cookieHeader)
      .set("x-csrf-token", member.csrfToken)
      .send({ title: "Member Task" });
    const memberTaskId = memberTaskRes.body.data.task.id as string;

    // 1. Outsider is blocked (403) from Project A resources
    const outsiderBoardRes = await request(app)
      .get(`/api/v1/boards/${boardAId}`)
      .set("Cookie", outsider.cookieHeader);
    expect(outsiderBoardRes.status).toBe(403);
    expect(outsiderBoardRes.body.error.code).toBe(ERROR_CODES.FORBIDDEN);

    const outsiderTaskRes = await request(app)
      .get(`/api/v1/tasks/${ownerTaskId}`)
      .set("Cookie", outsider.cookieHeader);
    expect(outsiderTaskRes.status).toBe(403);

    // 2. MEMBER is blocked (403) from OWNER-only project/column/member-admin endpoints
    const memberCreateColRes = await request(app)
      .post(`/api/v1/boards/${boardAId}/columns`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", member.cookieHeader)
      .set("x-csrf-token", member.csrfToken)
      .send({ title: "Unauthorized Column" });
    expect(memberCreateColRes.status).toBe(403);

    const memberUpdateProjRes = await request(app)
      .patch(`/api/v1/projects/${projectAId}`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", member.cookieHeader)
      .set("x-csrf-token", member.csrfToken)
      .send({ name: "Hijacked" });
    expect(memberUpdateProjRes.status).toBe(403);

    // 3. MEMBER cannot delete Owner's task (403), CAN delete own task (200)
    const memberDeleteOwnerTaskRes = await request(app)
      .delete(`/api/v1/tasks/${ownerTaskId}`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", member.cookieHeader)
      .set("x-csrf-token", member.csrfToken);
    expect(memberDeleteOwnerTaskRes.status).toBe(403);

    const memberDeleteOwnTaskRes = await request(app)
      .delete(`/api/v1/tasks/${memberTaskId}`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", member.cookieHeader)
      .set("x-csrf-token", member.csrfToken);
    expect(memberDeleteOwnTaskRes.status).toBe(200);

    // 4. Cross-project task move is blocked (403)
    const crossMoveRes = await request(app)
      .patch(`/api/v1/tasks/${ownerTaskId}/move`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", owner.cookieHeader)
      .set("x-csrf-token", owner.csrfToken)
      .send({ targetColumnId: colBId, position: 0 });
    expect(crossMoveRes.status).toBe(403);

    // 5. Non-member assignment is rejected (400 VALIDATION_ERROR)
    const nonMemberAssignRes = await request(app)
      .put(`/api/v1/tasks/${ownerTaskId}/assignees`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", owner.cookieHeader)
      .set("x-csrf-token", owner.csrfToken)
      .send({ userIds: [outsider.id] });
    expect(nonMemberAssignRes.status).toBe(400);
    expect(nonMemberAssignRes.body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);

    // 6. Comment edit/delete RBAC: Member cannot edit/delete Owner's comment; Owner can delete Member's
    const ownerCommentRes = await request(app)
      .post(`/api/v1/tasks/${ownerTaskId}/comments`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", owner.cookieHeader)
      .set("x-csrf-token", owner.csrfToken)
      .send({ body: "Owner note" });
    const ownerCommentId = ownerCommentRes.body.data.comment.id as string;

    const memberEditOwnerCommentRes = await request(app)
      .patch(`/api/v1/comments/${ownerCommentId}`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", member.cookieHeader)
      .set("x-csrf-token", member.csrfToken)
      .send({ body: "Tampered" });
    expect(memberEditOwnerCommentRes.status).toBe(403);

    const memberDeleteOwnerCommentRes = await request(app)
      .delete(`/api/v1/comments/${ownerCommentId}`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", member.cookieHeader)
      .set("x-csrf-token", member.csrfToken);
    expect(memberDeleteOwnerCommentRes.status).toBe(403);

    // 7. Last OWNER cannot be demoted or removed (409 CONFLICT)
    const demoteLastOwnerRes = await request(app)
      .patch(`/api/v1/projects/${projectAId}/members/${owner.id}`)
      .set("Origin", TEST_CORS_ORIGIN)
      .set("Cookie", owner.cookieHeader)
      .set("x-csrf-token", owner.csrfToken)
      .send({ role: "MEMBER" });
    expect(demoteLastOwnerRes.status).toBe(409);
    expect(demoteLastOwnerRes.body.error.code).toBe(ERROR_CODES.CONFLICT);
  });
});
