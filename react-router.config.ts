import type { Config } from "@react-router/dev/config";

export default {
  // Config options...
  // Server-side render by default, to enable SPA mode set this to `false`
  ssr: true,
  // Trust production origins behind reverse proxy (Caddy terminates TLS so
  // react-router-serve sees http:// while browser sends Origin: https://)
  allowedActionOrigins: ["falahasn.id", "*.falahasn.id"],
} satisfies Config;
