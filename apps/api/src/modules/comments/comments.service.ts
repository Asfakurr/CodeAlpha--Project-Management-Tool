import type { Comment, CreateCommentRequest, UpdateCommentRequest } from "@apm/contracts";
import { AppError } from "../../lib/errors.js";
import {
  deleteCommentRow,
  insertComment,
  listTaskComments,
  updateCommentRow,
} from "./comments.repository.js";

export async function getTaskComments(taskId: string): Promise<Comment[]> {
  return listTaskComments(taskId);
}

export async function createComment(
  taskId: string,
  authorId: string,
  input: CreateCommentRequest,
): Promise<Comment> {
  return insertComment({
    taskId,
    authorId,
    body: input.body,
  });
}

export async function updateComment(
  commentId: string,
  input: UpdateCommentRequest,
): Promise<Comment> {
  const updated = await updateCommentRow(commentId, input.body);
  if (!updated) {
    throw AppError.notFound("Comment not found");
  }
  return updated;
}

export async function deleteComment(commentId: string): Promise<void> {
  const deleted = await deleteCommentRow(commentId);
  if (!deleted) {
    throw AppError.notFound("Comment not found");
  }
}
