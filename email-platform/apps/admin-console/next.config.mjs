import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Monorepo root, so `output: 'standalone'` traces the workspace packages into the container image.
const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  outputFileTracingRoot: repoRoot,
  // Workspace packages are shipped as TypeScript source; Next compiles them in-app.
  transpilePackages: [
    '@email-platform/ui',
    '@email-platform/contracts',
    '@email-platform/domain-core',
    '@email-platform/authn',
    '@email-platform/crypto',
    '@email-platform/observability',
    '@email-platform/config',
    '@email-platform/identity-directory',
    '@email-platform/admin-control-plane',
    '@email-platform/security-access',
    '@email-platform/inbound-security',
    '@email-platform/compliance-archival',
    '@email-platform/deliverability',
    '@email-platform/reputation',
  ],
  eslint: { ignoreDuringBuilds: true },
  typescript: { ignoreBuildErrors: false },
  experimental: { instrumentationHook: true },
};

export default nextConfig;
