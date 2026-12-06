import type { Comment } from "@apm/contracts";
import { asc, eq } from "drizzle-orm";
import { getDb, type DbExecutor } from "../../db/client.js";
import { comments, users } from "../../db/schema.js";
import { toUserSummary } from "../users/users.repository.js";

export async function listTaskComments(
  taskId: string,
  executor: DbExecutor = getDb(),
): Promise<Comment[]> {
  const rows = await executor
    .select({
      comment: comments,
      author: {
        id: users.id,
        name: users.name,
        email: users.email,
        avatarUrl: users.avatarUrl,
      },
    })
    .from(comments)
    .leftJoin(users, eq(comments.authorId, users.id))
    .where(eq(comments.taskId, taskId))
    .orderBy(asc(comments.createdAt));

  return rows.map(({ comment, author }) => ({
    id: comment.id,
    taskId: comment.taskId,
    authorId: comment.authorId,
    author: author && author.id ? toUserSummary(author) : null,
    body: comment.body,
    createdAt: comment.createdAt.toISOString(),
    updatedAt: comment.updatedAt.toISOString(),
  }));
}

export async function findCommentById(commentId: string): Promise<Comment | null> {
  const [row] = await getDb()
    .select({
      comment: comments,
      author: {
        id: users.id,
        name: users.name,
        email: users.email,
        avatarUrl: users.avatarUrl,
      },
    })
    .from(comments)
    .leftJoin(users, eq(comments.authorId, users.id))
    .where(eq(comments.id, commentId))
    .limit(1);

  if (!row) {
    return null;
  }

  return {
    id: row.comment.id,
    taskId: row.comment.taskId,
    authorId: row.comment.authorId,
    author: row.author && row.author.id ? toUserSummary(row.author) : null,
    body: row.comment.body,
    createdAt: row.comment.createdAt.toISOString(),
    updatedAt: row.comment.updatedAt.toISOString(),
  };
}

export async function insertComment(input: {
  taskId: string;
  authorId: string;
  body: string;
}): Promise<Comment> {
  const [created] = await getDb().insert(comments).values(input).returning();
  if (!created) {
    throw new Error("Failed to insert comment");
  }
  const hydrated = await findCommentById(created.id);
  if (!hydrated) {
    throw new Error("Failed to reload inserted comment");
  }
  return hydrated;
}

export async function updateCommentRow(commentId: string, body: string): Promise<Comment | null> {
  const [updated] = await getDb()
    .update(comments)
    .set({ body })
    .where(eq(comments.id, commentId))
    .returning();
  if (!updated) {
    return null;
  }
  return findCommentById(updated.id);
}

export async function deleteCommentRow(commentId: string): Promise<boolean> {
  const deleted = await getDb()
    .delete(comments)
    .where(eq(comments.id, commentId))
    .returning({ id: comments.id });
  return deleted.length > 0;
}
