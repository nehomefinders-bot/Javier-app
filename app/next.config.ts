import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Business logo uploads (Settings) go through a server action; logos are
    // capped at 2.5 MB, so allow a little more than that for the form body.
    serverActions: { bodySizeLimit: "3mb" },
  },
  // Keep the default Javier watermark logo in every serverless function that
  // may stamp a preview (upload complete, settings, regenerate).
  outputFileTracingIncludes: {
    "/*": ["./src/lib/watermark/assets/**"],
  },
  async rewrites() {
    return {
      // The static demo dashboard (copied from /src into public/) stays at
      // the homepage. The real app lives at /login, /admin and /portal.
      beforeFiles: [
        { source: "/", destination: "/index.html" },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  async redirects() {
    // Keep relative asset paths in the ad tracker working
    return [{ source: "/ad-tracker", destination: "/ad-tracker/index.html", permanent: false }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }],
      },
    ];
  },
};

export default nextConfig;
