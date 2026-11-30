import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
