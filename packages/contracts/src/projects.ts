import { z } from "zod";
import { ProjectRoleSchema } from "./auth.js";

export const UserSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(100),
  email: z.string().email(),
  avatarUrl: z.string().url().nullable(),
});
export type UserSummary = z.infer<typeof UserSummarySchema>;

export const UpdateMeRequestSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(100).optional(),
    avatarUrl: z
      .string()
      .trim()
      .url("Avatar URL must be a valid URL")
      .max(500)
      .nullable()
      .optional(),
  })
  .refine((data) => data.name !== undefined || data.avatarUrl !== undefined, {
    message: "At least one field must be provided",
  });
export type UpdateMeRequest = z.infer<typeof UpdateMeRequestSchema>;

export const ProjectSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(120),
  description: z.string().nullable(),
  ownerId: z.string().uuid(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Project = z.infer<typeof ProjectSchema>;

export const ProjectSummarySchema = ProjectSchema.extend({
  role: ProjectRoleSchema,
  defaultBoardId: z.string().uuid().nullable(),
  memberCount: z.number().int().nonnegative(),
});
export type ProjectSummary = z.infer<typeof ProjectSummarySchema>;

export const ProjectMemberSchema = z.object({
  userId: z.string().uuid(),
  role: ProjectRoleSchema,
  joinedAt: z.string().datetime(),
  user: UserSummarySchema,
});
export type ProjectMember = z.infer<typeof ProjectMemberSchema>;

export const BoardSummarySchema = z.object({
  id: z.string().uuid(),
  projectId: z.string().uuid(),
  name: z.string().min(1).max(120),
  position: z.number().int(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type BoardSummary = z.infer<typeof BoardSummarySchema>;

export const ProjectDetailSchema = z.object({
  project: ProjectSchema,
  role: ProjectRoleSchema,
  members: z.array(ProjectMemberSchema),
  boards: z.array(BoardSummarySchema),
});
export type ProjectDetail = z.infer<typeof ProjectDetailSchema>;

export const CreateProjectRequestSchema = z.object({
  name: z.string().trim().min(2, "Project name must be at least 2 characters").max(120),
  description: z.string().trim().max(2000).nullable().optional(),
});
export type CreateProjectRequest = z.infer<typeof CreateProjectRequestSchema>;

export const UpdateProjectRequestSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Project name must be at least 2 characters")
      .max(120)
      .optional(),
    description: z.string().trim().max(2000).nullable().optional(),
  })
  .refine((data) => data.name !== undefined || data.description !== undefined, {
    message: "At least one field must be provided",
  });
export type UpdateProjectRequest = z.infer<typeof UpdateProjectRequestSchema>;

export const AddProjectMemberRequestSchema = z.object({
  email: z.string().trim().email("Valid user email is required").max(255),
  role: ProjectRoleSchema.default("MEMBER"),
});
export type AddProjectMemberRequest = z.infer<typeof AddProjectMemberRequestSchema>;

export const UpdateProjectMemberRoleRequestSchema = z.object({
  role: ProjectRoleSchema,
});
export type UpdateProjectMemberRoleRequest = z.infer<typeof UpdateProjectMemberRoleRequestSchema>;
