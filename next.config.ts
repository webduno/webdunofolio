import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["three"],
  async redirects() {
    return [
      { source: "/v1/index.html", destination: "/v1", permanent: false },
      {
        source: "/v1/games/:category/:id/dist/:path*",
        destination: "/v1/games/:category/:id",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
