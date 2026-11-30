import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets the e2e check build into its own folder (.next-e2e) so it can run
  // while `npm run dev` is using .next — sharing one folder breaks the dev
  // server (see CLAUDE.md "Never run npm run build while npm run dev is running").
  distDir: process.env.NEXT_DIST_DIR || ".next",
};

export default nextConfig;
