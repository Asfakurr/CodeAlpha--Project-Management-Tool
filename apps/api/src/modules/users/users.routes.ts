import { UpdateMeRequestSchema } from "@apm/contracts";
import { Router } from "express";
import { authenticate } from "../../auth/index.js";
import { asyncHandler, validateBody } from "../../middleware/validate.js";
import { searchUsers, updateMe } from "./users.service.js";

export function createUsersRouter(): Router {
  const router = Router();
  router.use(authenticate);

  router.get(
    "/search",
    asyncHandler(async (req, res) => {
      const q = typeof req.query.q === "string" ? req.query.q : "";
      const users = await searchUsers(q);
      res.status(200).json({ data: { users } });
    }),
  );

  router.patch(
    "/me",
    validateBody(UpdateMeRequestSchema),
    asyncHandler(async (req, res) => {
      const user = await updateMe(req.user!.id, req.body);
      res.status(200).json({ data: { user } });
    }),
  );

  return router;
}
