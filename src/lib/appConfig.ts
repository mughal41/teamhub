/**
 * Demo shortcuts (role chips on login, "Switch Role" in the profile menu, unknown
 * emails signing in as the selected role) let anyone become Finance and defeat
 * maker-checker and self-approval rules. They are OFF unless explicitly enabled:
 *
 *   .env.local →  VITE_DEMO_MODE=true
 *
 * Note: this is a frontend-only app. Real protection of salary data needs server-side
 * authentication and authorization; this flag only removes the built-in shortcuts.
 */
export const DEMO_MODE: boolean =
  String(import.meta.env?.VITE_DEMO_MODE ?? "").trim().toLowerCase() === "true";
