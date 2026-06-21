// next.config.js - JavaScript version of Next.js configuration
/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@floyage/types'],
  // Keep the hot-reload compiler isolated from `next build`. Running both
  // against `.next` can leave the dev runtime pointing at production chunks.
  distDir:
    process.env.NEXT_DIST_DIR ||
    (process.env.NODE_ENV === 'development' ? '.next-dev' : '.next'),
};
module.exports = nextConfig;
