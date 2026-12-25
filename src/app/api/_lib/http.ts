import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
} from "@/lib/supabase/server";

const MAX_BODY_CHARS = 64 * 1024;
const MAX_ID_LENGTH = 64;

export interface IdRouteContext {
  params: Promise<{ id: string }>;
}

export function jsonError(message: string, status: number): NextResponse {
  return NextResponse.json({ error: message }, { status });
}

/**
 * A configured database that fails must say so. Falling back to memory would
 * hand out links that only exist on one short-lived server instance.
 */
export function databaseUnavailable(error: unknown): NextResponse {
  console.error("[api] database request failed", error);
  return jsonError("Service is temporarily unavailable. Please try again.", 503);
}

export function isValidId(id: string): boolean {
  return id.length > 0 && id.length <= MAX_ID_LENGTH;
}

/** Returns null for malformed, oversized or non-object JSON. */
export async function readJsonBody(
  request: Request
): Promise<Record<string, unknown> | null> {
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_CHARS) return null;
    const body: unknown = JSON.parse(text);
    return body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export interface ApiDatabase {
  client: SupabaseClient;
  /** The service role bypasses row level security, so routes must check ownership. */
  bypassesRls: boolean;
}

/** Null means Supabase isn't configured and the in-memory store should be used. */
export async function getApiDatabase(): Promise<ApiDatabase | null> {
  const service = getSupabaseServiceClient();
  if (service) return { client: service, bypassesRls: true };
  const scoped = await getSupabaseServerClient();
  return scoped ? { client: scoped, bypassesRls: false } : null;
}

export async function getSignedInUserId(): Promise<string | null> {
  const client = await getSupabaseServerClient();
  if (!client) return null;
  const { data } = await client.auth.getUser();
  return data.user?.id ?? null;
}
