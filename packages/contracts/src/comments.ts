import { z } from "zod";
import { UserSummarySchema } from "./projects.js";

export const CommentSchema = z.object({
  id: z.string().uuid(),
  taskId: z.string().uuid(),
  authorId: z.string().uuid().nullable(),
  author: UserSummarySchema.nullable(),
  body: z.string().min(1).max(4000),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Comment = z.infer<typeof CommentSchema>;

export const CreateCommentRequestSchema = z.object({
  body: z.string().trim().min(1, "Comment cannot be empty").max(4000),
});
export type CreateCommentRequest = z.infer<typeof CreateCommentRequestSchema>;

export const UpdateCommentRequestSchema = z.object({
  body: z.string().trim().min(1, "Comment cannot be empty").max(4000),
});
export type UpdateCommentRequest = z.infer<typeof UpdateCommentRequestSchema>;
