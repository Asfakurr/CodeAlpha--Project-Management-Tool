import {
  ERROR_CODES,
  LoginRequestSchema,
  RegisterRequestSchema,
  type AuthSessionData,
  type CsrfTokenResponse,
} from "@apm/contracts";
import { Router, type NextFunction, type Request, type Response } from "express";
import { AppError } from "../lib/errors.js";
import { verifyOriginAndCsrf } from "./csrf.js";
import { authenticate } from "./middleware.js";
import {
  findUserById,
  loginUser,
  logoutSession,
  refreshSession,
  registerUser,
} from "./service.js";
import {
  REFRESH_COOKIE_NAME,
  clearAuthCookies,
  generateCsrfToken,
  setAuthCookies,
  setCsrfCookie,
} from "./tokens.js";

function readRefreshCookie(req: Request): string | undefined {
  const cookies = (req.cookies ?? {}) as Record<string, unknown>;
  const token = cookies[REFRESH_COOKIE_NAME];
  return typeof token === "string" ? token : undefined;
}

/**
 * Constructs the Wave 1 authentication router (`/api/v1/auth`).
 */
export function createAuthRouter(): Router {
  const router = Router();

  router.get("/csrf", (_req: Request, res: Response) => {
    const csrfToken = generateCsrfToken();
    setCsrfCookie(res, csrfToken);
    const data: CsrfTokenResponse = { csrfToken };
    res.status(200).json({ data });
  });

  router.post(
    "/register",
    verifyOriginAndCsrf,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = RegisterRequestSchema.parse(req.body ?? {});
        const session = await registerUser(input);
        setAuthCookies(res, session);
        const data: AuthSessionData = {
          user: session.user,
          csrfToken: session.csrfToken,
        };
        res.status(201).json({ data });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/login",
    verifyOriginAndCsrf,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = LoginRequestSchema.parse(req.body ?? {});
        const session = await loginUser(input);
        setAuthCookies(res, session);
        const data: AuthSessionData = {
          user: session.user,
          csrfToken: session.csrfToken,
        };
        res.status(200).json({ data });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/refresh",
    verifyOriginAndCsrf,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const session = await refreshSession(readRefreshCookie(req));
        setAuthCookies(res, session);
        const data: AuthSessionData = {
          user: session.user,
          csrfToken: session.csrfToken,
        };
        res.status(200).json({ data });
      } catch (err) {
        clearAuthCookies(res);
        next(err);
      }
    },
  );

  router.post(
    "/logout",
    verifyOriginAndCsrf,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        await logoutSession(readRefreshCookie(req));
        clearAuthCookies(res);
        res.status(200).json({ data: { success: true } });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/me",
    authenticate,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.user) {
          throw new AppError({
            code: ERROR_CODES.UNAUTHENTICATED,
            statusCode: 401,
            message: "Authentication required",
          });
        }

        const user = await findUserById(req.user.id);
        if (!user) {
          throw new AppError({
            code: ERROR_CODES.UNAUTHENTICATED,
            statusCode: 401,
            message: "Authentication required",
          });
        }

        res.status(200).json({ data: { user } });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
