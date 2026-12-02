/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["@prisma/client", "prisma", "jsdom"],
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
