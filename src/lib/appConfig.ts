/**
 * Demo shortcuts (role chips on login, "Switch Role" in the profile menu, browser-stored
 * demo fixtures) are OFF unless VITE_DEMO_MODE=true is explicitly passed at build/dev time
 * (for example, the static GitHub Pages showcase workflow).
 */
export const DEMO_MODE: boolean =
  String(import.meta.env?.VITE_DEMO_MODE ?? "").trim().toLowerCase() === "true";

export const API_MODE: boolean = !DEMO_MODE;
