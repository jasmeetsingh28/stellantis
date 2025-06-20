/** @type {import('next').NextConfig} */
const nextConfig = {
  api: {
    bodyParser: true,
    externalResolver: true,
  },
  experimental: {
    serverActions: true, 
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: {
    unoptimized: true,
  },
};

module.exports = nextConfig;