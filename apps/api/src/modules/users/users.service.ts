import type { UpdateMeRequest, UserPublic, UserSummary } from "@apm/contracts";
import { AppError } from "../../lib/errors.js";
import { searchUsersByQuery, updateUserProfile } from "./users.repository.js";

export async function searchUsers(rawQuery: string): Promise<UserSummary[]> {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return [];
  }
  return searchUsersByQuery(trimmed);
}

export async function updateMe(userId: string, input: UpdateMeRequest): Promise<UserPublic> {
  const updated = await updateUserProfile(userId, input);
  if (!updated) {
    throw AppError.notFound("User not found");
  }
  return updated;
}
