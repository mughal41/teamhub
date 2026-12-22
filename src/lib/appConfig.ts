/**
 * Demo shortcuts (role chips on login, "Switch Role" in the profile menu, browser-stored
 * demo fixtures) are strictly confined to development and disabled in production builds.
 */
export const DEMO_MODE: boolean =
  !import.meta.env?.PROD &&
  String(import.meta.env?.VITE_DEMO_MODE ?? "").trim().toLowerCase() === "true";

export const API_MODE: boolean = !DEMO_MODE;
