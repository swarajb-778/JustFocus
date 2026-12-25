import { readJson } from "@/lib/storage";

export const LOCAL_PROFILE_STORAGE_KEY = "justfocus_profile_v1";

export interface LocalProfileDraft {
  firstName: string;
  lastName: string;
  email: string;
  timezone: string;
}

export function detectBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function readLocalProfile(): LocalProfileDraft {
  const saved = readJson<Partial<LocalProfileDraft>>(LOCAL_PROFILE_STORAGE_KEY);
  return {
    firstName: saved?.firstName ?? "",
    lastName: saved?.lastName ?? "",
    email: saved?.email ?? "",
    timezone: saved?.timezone || detectBrowserTimezone(),
  };
}

export function writeLocalProfile(profile: LocalProfileDraft): void {
  try {
    window.localStorage.setItem(
      LOCAL_PROFILE_STORAGE_KEY,
      JSON.stringify(profile)
    );
  } catch {
    // Storage full or blocked: signed-in users still have the cloud copy
  }
}
