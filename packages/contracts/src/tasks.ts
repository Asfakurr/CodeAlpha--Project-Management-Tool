import { z } from "zod";
import { TaskPrioritySchema } from "./auth.js";

export const CreateTaskRequestSchema = z.object({
  title: z.string().trim().min(1, "Task title is required").max(200),
  description: z.string().trim().max(5000).nullable().optional(),
  priority: TaskPrioritySchema.default("MEDIUM"),
  dueDate: z.string().datetime({ offset: true }).nullable().optional(),
});
export type CreateTaskRequest = z.infer<typeof CreateTaskRequestSchema>;

export const UpdateTaskRequestSchema = z
  .object({
    title: z.string().trim().min(1, "Task title is required").max(200).optional(),
    description: z.string().trim().max(5000).nullable().optional(),
    priority: TaskPrioritySchema.optional(),
    dueDate: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.description !== undefined ||
      data.priority !== undefined ||
      data.dueDate !== undefined,
    {
      message: "At least one field must be provided",
    },
  );
export type UpdateTaskRequest = z.infer<typeof UpdateTaskRequestSchema>;

export const MoveTaskRequestSchema = z.object({
  targetColumnId: z.string().uuid(),
  position: z.number().int().min(0),
});
export type MoveTaskRequest = z.infer<typeof MoveTaskRequestSchema>;

export const SetTaskAssigneesRequestSchema = z.object({
  userIds: z.array(z.string().uuid()).max(50),
});
export type SetTaskAssigneesRequest = z.infer<typeof SetTaskAssigneesRequestSchema>;
