import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // LAN IPs change when the Mac or phone switches networks.
  allowedDevOrigins: ["*.*.*.*"],
};

export default nextConfig;
