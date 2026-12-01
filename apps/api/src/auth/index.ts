/**
 * Authentication & RBAC placeholder types (Wave 0 foundation).
 *
 * Wave 1 will implement password hashing (`crypto.scrypt`), HttpOnly cookie JWT +
 * rotating refresh token flows, Express auth middleware (`authenticate`,
 * `requireProjectMember`, `requireProjectRole`), and Socket.IO handshake auth here.
 */

export type ProjectRole = "OWNER" | "MEMBER";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}
