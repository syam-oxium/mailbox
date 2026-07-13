import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Monorepo root, so `output: 'standalone'` traces the workspace packages into the container image.
const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Self-contained server bundle for the Docker image (`node server.js`, no pnpm install at runtime).
  output: 'standalone',
  outputFileTracingRoot: repoRoot,
  // Overridable build dir so a second local dev server (or a dev server next to a build) doesn't
  // corrupt the default .next of the one already running. E.g. NEXT_DIST_DIR=.next-alt next dev.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  transpilePackages: [
    '@email-platform/ui',
    '@email-platform/contracts',
    '@email-platform/domain-core',
    '@email-platform/authn',
    '@email-platform/crypto',
    '@email-platform/observability',
    '@email-platform/identity-directory',
    '@email-platform/mailbox',
    '@email-platform/shared-mailbox',
    '@email-platform/calendar',
    '@email-platform/chat',
    '@email-platform/huddle',
    '@email-platform/contacts',
    '@email-platform/tasks',
    '@email-platform/external-mailbox',
    '@email-platform/documents',
    '@email-platform/doc-authoring',
    '@email-platform/e-stamping',
  ],
  eslint: { ignoreDuringBuilds: true },
  typescript: { ignoreBuildErrors: false },
  // Attachment uploads travel through a Server Action; raise the default 1 MB body cap to the UI limit.
  experimental: { serverActions: { bodySizeLimit: '30mb' }, instrumentationHook: true },
  // Baseline hardening; the attachment route sets its own stricter per-response CSP + disposition.
  async headers() {
    return [{ source: '/:path*', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }] }];
  },
};

export default nextConfig;
