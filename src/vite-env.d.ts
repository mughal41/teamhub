/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "true" enables role chips / role switching (see src/lib/appConfig.ts) */
  readonly VITE_DEMO_MODE?: string;
}

declare module "*.webp" {
  const src: string;
  export default src;
}
declare module "*.jpg" {
  const src: string;
  export default src;
}
declare module "*.png" {
  const src: string;
  export default src;
}
