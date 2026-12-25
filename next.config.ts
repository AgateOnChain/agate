import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";

/*
 * What a page of this site may load and where it may send data: this server and nothing else.
 * No analytics, no fonts or images from other hosts, no frames. The privacy page states this,
 * and this policy is what makes the browser enforce it.
 *
 * Pages are prerendered, so scripts carry no per-request nonce and inline scripts stay allowed.
 * In development React needs eval to rebuild server error stacks in the browser.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(dev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  // Other sites are not told which page of Agate a link was followed from.
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Do not resolve the hosts of outgoing links before someone follows one.
  { key: "X-DNS-Prefetch-Control", value: "off" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  ...(dev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
];

/*
 * Search engines are asked not to list this copy unless AGATE_ALLOW_INDEXING is 1. A preview with
 * draft legal texts is for the people who were given its address. The header rides on every answer,
 * pages and files alike. Crawlers may still fetch the pages: that is how they get to see it.
 */
const allowIndexing = process.env.AGATE_ALLOW_INDEXING?.trim() === "1";
const indexingHeaders = allowIndexing ? [] : [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // The development server would write a file of its own into the repository.
  agentRules: false,
  // Links from before private lookups had the address in the path. They still open.
  async redirects() {
    return [
      { source: "/roots/:id([1-9A-HJ-NP-Za-km-z]{32,44})", destination: "/roots/open#:id", permanent: true },
      { source: "/tx/:sig([1-9A-HJ-NP-Za-km-z]{64,90})", destination: "/tx#:sig", permanent: true },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: [...securityHeaders, ...indexingHeaders] }];
  },
};

export default nextConfig;
