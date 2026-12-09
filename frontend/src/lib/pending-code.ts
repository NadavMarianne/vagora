// Codes that arrive in a link (decision 0032), like https://…/join/K7Q4M2XP.
// Someone who is already set up goes straight to the code (app/join/[code].tsx). Someone who
// isn't yet (logged out, or still making a profile) gets to it once they are: the code waits
// here, and the home page opens it when it appears after login (app/index.tsx).

let pending: string | null = null;

/** Keeps a link's code until the person is set up. */
export function savePendingCode(code: string) {
  pending = code;
}

/** The code waiting from a link, once: later calls get nothing. */
export function takePendingCode(): string | null {
  const code = pending;
  pending = null;
  return code;
}
