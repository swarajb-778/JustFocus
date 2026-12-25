import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { OWNER_TOKEN_HEADER } from "@/lib/ownerToken";

type OwnedResource = "room" | "preset";

const LOCAL_SECRET_KEY = "__justfocusLocalOwnerSecret";

function getSecret(): string {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return process.env.SUPABASE_SERVICE_ROLE_KEY;
  }
  // Local mode keeps rooms in memory, so a per-process secret lives just as long
  const store = globalThis as unknown as Record<string, string | undefined>;
  store[LOCAL_SECRET_KEY] ??= randomBytes(32).toString("hex");
  return store[LOCAL_SECRET_KEY];
}

/**
 * Proof of ownership handed only to the creator. It is derived from the ID, so
 * guests can create rooms and links without an account or an extra DB column.
 */
export function createOwnerToken(kind: OwnedResource, id: string): string {
  return createHmac("sha256", getSecret())
    .update(`justfocus:${kind}:${id}`)
    .digest("hex");
}

export function isOwner(
  request: Request,
  kind: OwnedResource,
  id: string
): boolean {
  const provided = Buffer.from(request.headers.get(OWNER_TOKEN_HEADER) ?? "");
  const expected = Buffer.from(createOwnerToken(kind, id));
  return (
    provided.length === expected.length && timingSafeEqual(provided, expected)
  );
}
