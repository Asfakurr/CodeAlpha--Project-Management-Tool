export { getAuthConfig, getCorsOrigins, type AuthConfig } from "./config.js";
export { createVerifyOriginAndCsrf, verifyOriginAndCsrf } from "./csrf.js";
export {
  authenticate,
  verifySocketAuth,
  type SocketHandshakeAuthInput,
} from "./middleware.js";
export { hashPassword, verifyPassword } from "./password.js";
export {
  assertCanDeleteComment,
  assertCanDeleteTask,
  assertCanEditComment,
  assertProjectRole,
  canDeleteComment,
  canDeleteTask,
  canEditComment,
  parseUuidParam,
  requireCommentDeletePermission,
  requireCommentEditPermission,
  requireProjectMember,
  requireProjectRole,
  requireTaskDeletePermission,
  resolveProjectIdForResource,
  type ProjectContext,
  type ResourceType,
} from "./rbac.js";
export { createAuthRouter } from "./routes.js";
export {
  findUserById,
  getUserById,
  loginUser,
  logoutSession,
  refreshSession,
  registerUser,
  toUserPublic,
  type AuthSessionResult,
} from "./service.js";
export {
  ACCESS_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  clearAuthCookies,
  generateCsrfToken,
  generateRefreshToken,
  getAccessCookieOptions,
  getCsrfCookieOptions,
  getRefreshCookieOptions,
  hashRefreshToken,
  setAuthCookies,
  setCsrfCookie,
  signAccessToken,
  verifyAccessToken,
  type AuthUser,
  type ProjectRole,
} from "./tokens.js";
