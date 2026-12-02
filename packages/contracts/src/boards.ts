import { z } from "zod";
import { ProjectRoleSchema, TaskPrioritySchema } from "./auth.js";
import { BoardSummarySchema, ProjectMemberSchema, UserSummarySchema } from "./projects.js";

export const BoardColumnSchema = z.object({
  id: z.string().uuid(),
  boardId: z.string().uuid(),
  projectId: z.string().uuid(),
  title: z.string().min(1).max(120),
  position: z.number().int(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type BoardColumn = z.infer<typeof BoardColumnSchema>;

export const TaskCardSchema = z.object({
  id: z.string().uuid(),
  projectId: z.string().uuid(),
  columnId: z.string().uuid(),
  title: z.string().min(1).max(200),
  description: z.string().nullable(),
  priority: TaskPrioritySchema,
  dueDate: z.string().datetime().nullable(),
  position: z.number().int(),
  createdBy: z.string().uuid().nullable(),
  assignees: z.array(UserSummarySchema),
  commentCount: z.number().int().nonnegative(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type TaskCard = z.infer<typeof TaskCardSchema>;

export const BoardColumnWithTasksSchema = BoardColumnSchema.extend({
  tasks: z.array(TaskCardSchema),
});
export type BoardColumnWithTasks = z.infer<typeof BoardColumnWithTasksSchema>;

export const BoardDetailSchema = z.object({
  board: BoardSummarySchema,
  role: ProjectRoleSchema,
  columns: z.array(BoardColumnWithTasksSchema),
  members: z.array(ProjectMemberSchema),
});
export type BoardDetail = z.infer<typeof BoardDetailSchema>;

export const CreateBoardRequestSchema = z.object({
  name: z.string().trim().min(1, "Board name is required").max(120),
});
export type CreateBoardRequest = z.infer<typeof CreateBoardRequestSchema>;

export const UpdateBoardRequestSchema = z.object({
  name: z.string().trim().min(1, "Board name is required").max(120),
});
export type UpdateBoardRequest = z.infer<typeof UpdateBoardRequestSchema>;

export const CreateColumnRequestSchema = z.object({
  title: z.string().trim().min(1, "Column title is required").max(120),
});
export type CreateColumnRequest = z.infer<typeof CreateColumnRequestSchema>;

export const UpdateColumnRequestSchema = z
  .object({
    title: z.string().trim().min(1, "Column title is required").max(120).optional(),
    position: z.number().int().min(0).optional(),
  })
  .refine((data) => data.title !== undefined || data.position !== undefined, {
    message: "At least one field must be provided",
  });
export type UpdateColumnRequest = z.infer<typeof UpdateColumnRequestSchema>;
