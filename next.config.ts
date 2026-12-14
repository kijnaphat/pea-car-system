import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const isDevelopment = process.env.NODE_ENV === "development";

const contentSecurityPolicy = [
  "default-src 'self'",
  // Next.js injects framework styles and bootstrap scripts. In production we still
  // block every third-party script origin and permit connections only to Supabase.
  `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // Iconify retrieves the SVG data from its trusted API at runtime.
  "img-src 'self' data: blob: https://*.supabase.co https://api.iconify.design https://api.simplesvg.com https://api.unisvg.com",
  "font-src 'self' data:",
  `connect-src 'self' https://*.supabase.co https://api.iconify.design https://api.simplesvg.com https://api.unisvg.com${isDevelopment ? " http: https: ws: wss:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  transpilePackages: ['three'],
  turbopack: {
    root: projectRoot,
  },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
          {
            key: "Permissions-Policy",
            // Camera remains available for the QR workflow; unrelated browser
            // capabilities are disabled by default.
            value: "camera=(self), geolocation=(), microphone=(), payment=(), usb=()",
          },
        ],
      },
      {
        // This policy belongs only to the opt-in module worker, not app pages.
        source: "/fizz-ask-worker.js",
        headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://huggingface.co https://*.hf.co https://*.huggingface.co https://raw.githubusercontent.com; object-src 'none'" }],
      },
      {
        source: "/fleet-images/:path*",
        headers: [
          // Every filename contains its content hash. Never overwrite those URLs.
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
    ];
  },
};

export default nextConfig;
