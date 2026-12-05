import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // The gym website is a static page in public/ (the web developer's side).
  // "/" serves it; the join flow and the staff dashboard are Next routes.
  // Phase 4 called the staff view "/demo"; old links still work.
  async redirects() {
    return [{ source: "/demo", destination: "/staff", permanent: true }];
  },
  async rewrites() {
    return { beforeFiles: [{ source: "/", destination: "/index.html" }], afterFiles: [], fallback: [] };
  },
};

export default nextConfig;
