/** @type {import('next').NextConfig} */
const nextConfig = {
  output: process.env.STATIC_EXPORT === '1' ? 'export' : 'standalone',
  images: { unoptimized: process.env.STATIC_EXPORT === '1' },
};
module.exports = nextConfig;
