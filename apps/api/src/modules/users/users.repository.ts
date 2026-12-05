import type { UserPublic, UserSummary } from "@apm/contracts";
import { eq, ilike, or } from "drizzle-orm";
import { getDb } from "../../db/client.js";
import { users } from "../../db/schema.js";
import { toUserPublic } from "../../auth/index.js";

export function toUserSummary(row: {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
}): UserSummary {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    avatarUrl: row.avatarUrl,
  };
}

export async function searchUsersByQuery(query: string, limit = 20): Promise<UserSummary[]> {
  const pattern = `%${query}%`;
  const rows = await getDb()
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      avatarUrl: users.avatarUrl,
    })
    .from(users)
    .where(or(ilike(users.name, pattern), ilike(users.email, pattern)))
    .limit(limit);

  return rows.map(toUserSummary);
}

export async function updateUserProfile(
  userId: string,
  patch: { name?: string; avatarUrl?: string | null },
): Promise<UserPublic | null> {
  const [updated] = await getDb()
    .update(users)
    .set({
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.avatarUrl !== undefined ? { avatarUrl: patch.avatarUrl } : {}),
    })
    .where(eq(users.id, userId))
    .returning();

  return updated ? toUserPublic(updated) : null;
}
