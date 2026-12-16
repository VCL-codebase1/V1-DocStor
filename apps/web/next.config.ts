import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@v1-docstor/contracts'],
};

export default nextConfig;
