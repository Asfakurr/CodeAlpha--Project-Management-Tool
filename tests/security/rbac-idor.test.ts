import { ERROR_CODES } from "@apm/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  ACCESS_COOKIE_NAME,
  authenticate,
  loginUser,
  requireCommentDeletePermission,
  requireCommentEditPermission,
  requireProjectMember,
  requireProjectRole,
  requireTaskDeletePermission,
  type AuthUser,
  type ProjectContext,
  type ResourceType,
} from "../../apps/api/src/auth/index.js";
import { AppError } from "../../apps/api/src/lib/errors.js";
import {
  DEFAULT_SEED_PASSWORD,
  closeAllDbPools,
  configureTestEnv,
  getDb,
  getTestPgPool,
  restoreTestEnv,
  seedDatabase,
  truncateAllTables,
  type EnvSnapshot,
} from "../helpers/db.js";

type MiddlewareFn = typeof authenticate;
type ExpressReq = Parameters<MiddlewareFn>[0];
type ExpressRes = Parameters<MiddlewareFn>[1];

interface SeededFixture {
  tokens: {
    alice: string;
    bob: string;
    carol: string;
  };
  alpha: {
    projectId: string;
    boardId: string;
    columnId: string;
    aliceTaskId: string;
    bobTaskId: string;
    aliceCommentId: string;
    bobCommentId: string;
  };
  beta: {
    projectId: string;
    boardId: string;
    columnId: string;
    carolTaskId: string;
  };
}

type MiddlewareResult =
  | {
      allowed: true;
      user: AuthUser | undefined;
      projectContext: ProjectContext | undefined;
    }
  | {
      allowed: false;
      statusCode: number;
      code: string;
      message: string;
    };

const NON_EXISTENT_UUID = "00000000-0000-4000-8000-000000000000";
const MALFORMED_UUID = "not-a-valid-uuid";

async function invokeSingleMiddleware(middleware: MiddlewareFn, req: ExpressReq): Promise<unknown> {
  return await new Promise<unknown>((resolve) => {
    let settled = false;
    const next = (err?: unknown): void => {
      if (!settled) {
        settled = true;
        resolve(err);
      }
    };

    try {
      const maybePromise = middleware(req, {} as ExpressRes, next) as unknown;
      if (
        maybePromise !== null &&
        typeof maybePromise === "object" &&
        "then" in maybePromise &&
        typeof (maybePromise as Promise<unknown>).then === "function"
      ) {
        void (maybePromise as Promise<unknown>).catch((err: unknown) => {
          if (!settled) {
            settled = true;
            resolve(err);
          }
        });
      }
    } catch (err) {
      if (!settled) {
        settled = true;
        resolve(err);
      }
    }
  });
}

async function runAuthAndMiddleware(
  accessToken: string | undefined,
  middleware: MiddlewareFn,
  params: Record<string, string>,
): Promise<MiddlewareResult> {
  const req = {
    params,
    cookies: accessToken ? { [ACCESS_COOKIE_NAME]: accessToken } : {},
  } as unknown as ExpressReq;

  const authErr = await invokeSingleMiddleware(authenticate, req);
  if (authErr !== undefined) {
    expect(authErr).toBeInstanceOf(AppError);
    const appErr = authErr as AppError;
    return {
      allowed: false,
      statusCode: appErr.statusCode,
      code: appErr.code,
      message: appErr.message,
    };
  }

  const rbacErr = await invokeSingleMiddleware(middleware, req);
  if (rbacErr !== undefined) {
    expect(rbacErr).toBeInstanceOf(AppError);
    const appErr = rbacErr as AppError;
    return {
      allowed: false,
      statusCode: appErr.statusCode,
      code: appErr.code,
      message: appErr.message,
    };
  }

  return {
    allowed: true,
    user: req.user,
    projectContext: req.projectContext,
  };
}

async function loadSeededFixture(): Promise<SeededFixture> {
  const summary = await seedDatabase(getDb());
  const pool = getTestPgPool();

  const [aliceSession, bobSession, carolSession] = await Promise.all([
    loginUser({ email: "alice@apm.local", password: DEFAULT_SEED_PASSWORD }),
    loginUser({ email: "bob@apm.local", password: DEFAULT_SEED_PASSWORD }),
    loginUser({ email: "carol@apm.local", password: DEFAULT_SEED_PASSWORD }),
  ]);

  const alphaBoardRes = await pool.query<{ id: string }>(
    `SELECT "id" FROM "boards" WHERE "project_id" = $1 LIMIT 1`,
    [summary.projects.alphaId],
  );
  const alphaColumnRes = await pool.query<{ id: string }>(
    `SELECT "id" FROM "board_columns" WHERE "project_id" = $1 ORDER BY "position" ASC LIMIT 1`,
    [summary.projects.alphaId],
  );
  const alphaTasksRes = await pool.query<{ id: string; created_by: string | null }>(
    `SELECT "id", "created_by" FROM "tasks" WHERE "project_id" = $1`,
    [summary.projects.alphaId],
  );

  const aliceTaskId = alphaTasksRes.rows.find((r) => r.created_by === summary.users.aliceId)?.id;
  const bobTaskId = alphaTasksRes.rows.find((r) => r.created_by === summary.users.bobId)?.id;

  const alphaCommentsRes = await pool.query<{ id: string; author_id: string | null }>(
    `SELECT c."id", c."author_id"
     FROM "comments" c
     INNER JOIN "tasks" t ON c."task_id" = t."id"
     WHERE t."project_id" = $1`,
    [summary.projects.alphaId],
  );

  const aliceCommentId = alphaCommentsRes.rows.find(
    (r) => r.author_id === summary.users.aliceId,
  )?.id;
  const bobCommentId = alphaCommentsRes.rows.find((r) => r.author_id === summary.users.bobId)?.id;

  const betaBoardRes = await pool.query<{ id: string }>(
    `SELECT "id" FROM "boards" WHERE "project_id" = $1 LIMIT 1`,
    [summary.projects.betaId],
  );
  const betaColumnRes = await pool.query<{ id: string }>(
    `SELECT "id" FROM "board_columns" WHERE "project_id" = $1 ORDER BY "position" ASC LIMIT 1`,
    [summary.projects.betaId],
  );
  const betaTaskRes = await pool.query<{ id: string }>(
    `SELECT "id" FROM "tasks" WHERE "project_id" = $1 LIMIT 1`,
    [summary.projects.betaId],
  );

  expect(alphaBoardRes.rows[0]?.id).toBeTruthy();
  expect(alphaColumnRes.rows[0]?.id).toBeTruthy();
  expect(aliceTaskId).toBeTruthy();
  expect(bobTaskId).toBeTruthy();
  expect(aliceCommentId).toBeTruthy();
  expect(bobCommentId).toBeTruthy();
  expect(betaBoardRes.rows[0]?.id).toBeTruthy();
  expect(betaColumnRes.rows[0]?.id).toBeTruthy();
  expect(betaTaskRes.rows[0]?.id).toBeTruthy();

  return {
    tokens: {
      alice: aliceSession.accessToken,
      bob: bobSession.accessToken,
      carol: carolSession.accessToken,
    },
    alpha: {
      projectId: summary.projects.alphaId,
      boardId: alphaBoardRes.rows[0]!.id,
      columnId: alphaColumnRes.rows[0]!.id,
      aliceTaskId: aliceTaskId!,
      bobTaskId: bobTaskId!,
      aliceCommentId: aliceCommentId!,
      bobCommentId: bobCommentId!,
    },
    beta: {
      projectId: summary.projects.betaId,
      boardId: betaBoardRes.rows[0]!.id,
      columnId: betaColumnRes.rows[0]!.id,
      carolTaskId: betaTaskRes.rows[0]!.id,
    },
  };
}

describe("Security & RBAC/IDOR integration against seeded PostgreSQL", () => {
  let envSnapshot: EnvSnapshot;
  let fixture: SeededFixture;

  beforeAll(() => {
    envSnapshot = configureTestEnv();
  });

  beforeEach(async () => {
    await truncateAllTables();
    fixture = await loadSeededFixture();
  });

  afterAll(async () => {
    await closeAllDbPools();
    restoreTestEnv(envSnapshot);
  });

  it("blocks unauthenticated requests at authenticate before RBAC runs", async () => {
    const missingAuth = await runAuthAndMiddleware(undefined, requireProjectMember("project"), {
      projectId: fixture.alpha.projectId,
    });
    expect(missingAuth).toMatchObject({
      allowed: false,
      statusCode: 401,
      code: ERROR_CODES.UNAUTHENTICATED,
    });

    const invalidAuth = await runAuthAndMiddleware(
      "tampered.jwt.token",
      requireProjectMember("project"),
      { projectId: fixture.alpha.projectId },
    );
    expect(invalidAuth).toMatchObject({
      allowed: false,
      statusCode: 401,
      code: ERROR_CODES.UNAUTHENTICATED,
    });
  });

  it("blocks non-member Carol (403 FORBIDDEN) across all Project Alpha resources and isolates Project Beta", async () => {
    const alphaChecks: Array<{ resource: ResourceType; params: Record<string, string> }> = [
      { resource: "project", params: { projectId: fixture.alpha.projectId } },
      { resource: "board", params: { boardId: fixture.alpha.boardId } },
      { resource: "column", params: { columnId: fixture.alpha.columnId } },
      { resource: "task", params: { taskId: fixture.alpha.aliceTaskId } },
      { resource: "comment", params: { commentId: fixture.alpha.aliceCommentId } },
    ];

    for (const check of alphaChecks) {
      const result = await runAuthAndMiddleware(
        fixture.tokens.carol,
        requireProjectMember(check.resource),
        check.params,
      );
      expect(result).toMatchObject({
        allowed: false,
        statusCode: 403,
        code: ERROR_CODES.FORBIDDEN,
      });
    }

    // Carol is OWNER of Project Beta, while Alice and Bob are non-members of Project Beta
    const carolBeta = await runAuthAndMiddleware(
      fixture.tokens.carol,
      requireProjectRole("project", ["OWNER"]),
      { projectId: fixture.beta.projectId },
    );
    expect(carolBeta).toMatchObject({
      allowed: true,
      projectContext: { projectId: fixture.beta.projectId, role: "OWNER" },
    });

    for (const token of [fixture.tokens.alice, fixture.tokens.bob]) {
      const betaDenied = await runAuthAndMiddleware(token, requireProjectMember("task"), {
        taskId: fixture.beta.carolTaskId,
      });
      expect(betaDenied).toMatchObject({
        allowed: false,
        statusCode: 403,
        code: ERROR_CODES.FORBIDDEN,
      });
    }
  });

  it("returns 404 NOT_FOUND for non-existent UUIDs and 400 VALIDATION_ERROR for malformed UUIDs", async () => {
    const resourceChecks = [
      {
        middleware: requireProjectMember("project"),
        paramKey: "projectId",
      },
      {
        middleware: requireProjectMember("board"),
        paramKey: "boardId",
      },
      {
        middleware: requireProjectMember("column"),
        paramKey: "columnId",
      },
      {
        middleware: requireProjectMember("task"),
        paramKey: "taskId",
      },
      {
        middleware: requireProjectMember("comment"),
        paramKey: "commentId",
      },
      {
        middleware: requireTaskDeletePermission("taskId"),
        paramKey: "taskId",
      },
      {
        middleware: requireCommentEditPermission("commentId"),
        paramKey: "commentId",
      },
      {
        middleware: requireCommentDeletePermission("commentId"),
        paramKey: "commentId",
      },
    ];

    for (const check of resourceChecks) {
      const notFoundRes = await runAuthAndMiddleware(fixture.tokens.alice, check.middleware, {
        [check.paramKey]: NON_EXISTENT_UUID,
      });
      expect(notFoundRes).toMatchObject({
        allowed: false,
        statusCode: 404,
        code: ERROR_CODES.NOT_FOUND,
      });

      const malformedRes = await runAuthAndMiddleware(fixture.tokens.alice, check.middleware, {
        [check.paramKey]: MALFORMED_UUID,
      });
      expect(malformedRes).toMatchObject({
        allowed: false,
        statusCode: 400,
        code: ERROR_CODES.VALIDATION_ERROR,
      });
    }
  });

  it("allows MEMBER Bob on requireProjectMember but blocks him from OWNER-only routes while allowing OWNER Alice", async () => {
    const memberChecks: Array<{ resource: ResourceType; params: Record<string, string> }> = [
      { resource: "project", params: { projectId: fixture.alpha.projectId } },
      { resource: "board", params: { boardId: fixture.alpha.boardId } },
      { resource: "task", params: { taskId: fixture.alpha.aliceTaskId } },
      { resource: "comment", params: { commentId: fixture.alpha.aliceCommentId } },
    ];

    for (const check of memberChecks) {
      const result = await runAuthAndMiddleware(
        fixture.tokens.bob,
        requireProjectMember(check.resource),
        check.params,
      );
      expect(result).toMatchObject({
        allowed: true,
        projectContext: { projectId: fixture.alpha.projectId, role: "MEMBER" },
      });
    }

    const bobColumnOwner = await runAuthAndMiddleware(
      fixture.tokens.bob,
      requireProjectRole("column", ["OWNER"]),
      { columnId: fixture.alpha.columnId },
    );
    expect(bobColumnOwner).toMatchObject({
      allowed: false,
      statusCode: 403,
      code: ERROR_CODES.FORBIDDEN,
    });

    const bobProjectOwner = await runAuthAndMiddleware(
      fixture.tokens.bob,
      requireProjectRole("project", ["OWNER"]),
      { projectId: fixture.alpha.projectId },
    );
    expect(bobProjectOwner).toMatchObject({
      allowed: false,
      statusCode: 403,
      code: ERROR_CODES.FORBIDDEN,
    });

    const aliceColumnOwner = await runAuthAndMiddleware(
      fixture.tokens.alice,
      requireProjectRole("column", ["OWNER"]),
      { columnId: fixture.alpha.columnId },
    );
    expect(aliceColumnOwner).toMatchObject({
      allowed: true,
      projectContext: { projectId: fixture.alpha.projectId, role: "OWNER" },
    });

    const aliceProjectOwner = await runAuthAndMiddleware(
      fixture.tokens.alice,
      requireProjectRole("project", ["OWNER"]),
      { projectId: fixture.alpha.projectId },
    );
    expect(aliceProjectOwner).toMatchObject({
      allowed: true,
      projectContext: { projectId: fixture.alpha.projectId, role: "OWNER" },
    });
  });

  it("enforces Human ADR-004 task deletion policy (OWNER or task creator only)", async () => {
    // Bob (MEMBER) cannot delete Alice's task
    const bobDeletesAliceTask = await runAuthAndMiddleware(
      fixture.tokens.bob,
      requireTaskDeletePermission("taskId"),
      { taskId: fixture.alpha.aliceTaskId },
    );
    expect(bobDeletesAliceTask).toMatchObject({
      allowed: false,
      statusCode: 403,
      code: ERROR_CODES.FORBIDDEN,
    });

    // Bob (MEMBER + creator) can delete his own task
    const bobDeletesOwnTask = await runAuthAndMiddleware(
      fixture.tokens.bob,
      requireTaskDeletePermission("taskId"),
      { taskId: fixture.alpha.bobTaskId },
    );
    expect(bobDeletesOwnTask).toMatchObject({
      allowed: true,
      projectContext: { projectId: fixture.alpha.projectId, role: "MEMBER" },
    });

    // Alice (OWNER) can delete Bob's task
    const aliceDeletesBobTask = await runAuthAndMiddleware(
      fixture.tokens.alice,
      requireTaskDeletePermission("taskId"),
      { taskId: fixture.alpha.bobTaskId },
    );
    expect(aliceDeletesBobTask).toMatchObject({
      allowed: true,
      projectContext: { projectId: fixture.alpha.projectId, role: "OWNER" },
    });

    // Carol (Non-Member) is blocked from deleting Alpha tasks
    const carolDeletesAlphaTask = await runAuthAndMiddleware(
      fixture.tokens.carol,
      requireTaskDeletePermission("taskId"),
      { taskId: fixture.alpha.bobTaskId },
    );
    expect(carolDeletesAlphaTask).toMatchObject({
      allowed: false,
      statusCode: 403,
      code: ERROR_CODES.FORBIDDEN,
    });
  });

  it("enforces comment edit (author-only) and delete (OWNER or author) permissions", async () => {
    // Bob cannot edit Alice's comment
    const bobEditsAliceComment = await runAuthAndMiddleware(
      fixture.tokens.bob,
      requireCommentEditPermission("commentId"),
      { commentId: fixture.alpha.aliceCommentId },
    );
    expect(bobEditsAliceComment).toMatchObject({
      allowed: false,
      statusCode: 403,
      code: ERROR_CODES.FORBIDDEN,
    });

    // Bob can edit his own comment
    const bobEditsOwnComment = await runAuthAndMiddleware(
      fixture.tokens.bob,
      requireCommentEditPermission("commentId"),
      { commentId: fixture.alpha.bobCommentId },
    );
    expect(bobEditsOwnComment).toMatchObject({
      allowed: true,
      projectContext: { projectId: fixture.alpha.projectId, role: "MEMBER" },
    });

    // Bob can delete his own comment
    const bobDeletesOwnComment = await runAuthAndMiddleware(
      fixture.tokens.bob,
      requireCommentDeletePermission("commentId"),
      { commentId: fixture.alpha.bobCommentId },
    );
    expect(bobDeletesOwnComment).toMatchObject({
      allowed: true,
      projectContext: { projectId: fixture.alpha.projectId, role: "MEMBER" },
    });

    // Bob cannot delete Alice's comment
    const bobDeletesAliceComment = await runAuthAndMiddleware(
      fixture.tokens.bob,
      requireCommentDeletePermission("commentId"),
      { commentId: fixture.alpha.aliceCommentId },
    );
    expect(bobDeletesAliceComment).toMatchObject({
      allowed: false,
      statusCode: 403,
      code: ERROR_CODES.FORBIDDEN,
    });

    // Alice (OWNER) can delete Bob's comment
    const aliceDeletesBobComment = await runAuthAndMiddleware(
      fixture.tokens.alice,
      requireCommentDeletePermission("commentId"),
      { commentId: fixture.alpha.bobCommentId },
    );
    expect(aliceDeletesBobComment).toMatchObject({
      allowed: true,
      projectContext: { projectId: fixture.alpha.projectId, role: "OWNER" },
    });

    // Alice (OWNER) cannot edit Bob's comment
    const aliceEditsBobComment = await runAuthAndMiddleware(
      fixture.tokens.alice,
      requireCommentEditPermission("commentId"),
      { commentId: fixture.alpha.bobCommentId },
    );
    expect(aliceEditsBobComment).toMatchObject({
      allowed: false,
      statusCode: 403,
      code: ERROR_CODES.FORBIDDEN,
    });
  });
});
