/** @type {import('next').NextConfig} */
const config = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  transpilePackages: ["@audio-book-library/core"],
  poweredByHeader: false,
};
export default config;
