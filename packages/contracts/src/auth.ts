import { z } from "zod";

export const ProjectRoleSchema = z.enum(["OWNER", "MEMBER"]);
export type ProjectRole = z.infer<typeof ProjectRoleSchema>;

export const TaskPrioritySchema = z.enum(["LOW", "MEDIUM", "HIGH"]);
export type TaskPriority = z.infer<typeof TaskPrioritySchema>;

export const NotificationTypeSchema = z.enum(["TASK_ASSIGNED", "COMMENT_ADDED", "MEMBER_ADDED"]);
export type NotificationType = z.infer<typeof NotificationTypeSchema>;

export const UserPublicSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(100),
  email: z.string().email(),
  avatarUrl: z.string().url().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type UserPublic = z.infer<typeof UserPublicSchema>;

export const RegisterRequestSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().trim().email("Valid email is required").max(255),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters"),
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const LoginRequestSchema = z.object({
  email: z.string().trim().email("Valid email is required").max(255),
  password: z.string().min(1, "Password is required").max(128),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const AuthSessionDataSchema = z.object({
  user: UserPublicSchema,
  csrfToken: z.string().min(1),
});
export type AuthSessionData = z.infer<typeof AuthSessionDataSchema>;

export const CsrfTokenResponseSchema = z.object({
  csrfToken: z.string().min(1),
});
export type CsrfTokenResponse = z.infer<typeof CsrfTokenResponseSchema>;
