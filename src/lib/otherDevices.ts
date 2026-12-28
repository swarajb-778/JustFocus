/** Resolves to `false` if there was no connection. */
type Question = () => Promise<boolean>;

let question: Question | null = null;

/** The cloud sync answers while somebody is signed in. */
export function setOtherDevices(next: Question | null): void {
  question = next;
}

/**
 * For decisions that this device should not make alone, e.g. after it slept. What another
 * one did in the meantime is in place here by the time this resolves. Without an account
 * there is nobody to ask, and the answer is `null`.
 */
export function askOtherDevices(): Promise<boolean> | null {
  return question?.() ?? null;
}
