import type { NextConfig } from 'next';
import path from 'node:path';
import './src/env';

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(__dirname),
  },
  // keeps the dev badge off the sidebar's theme toggle
  devIndicators: { position: 'bottom-right' },
  transpilePackages: ['@t3-oss/env-nextjs', '@t3-oss/env-core'],
  serverExternalPackages: ['@ai-sdk/anthropic'],
  experimental: {
    serverActions: {
      bodySizeLimit: '10mb',
    },
  },
};

export default nextConfig;
