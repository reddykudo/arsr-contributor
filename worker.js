import { relayPublicRequest } from "./functions/[[path]].js";

import { relayDashboard } from "./gateway/dashboard.js";

async function dashboardPage(request, env) {
  const asset = await env.ASSETS.fetch(request);
  const response = new Response(asset.body, asset);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Robots-Tag", "noindex");
  response.headers.set(
    "Content-Security-Policy",
    "default-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'; img-src 'self' blob:; object-src 'none'",
  );
  return response;
}

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/v1/contributors/")) {
      return relayDashboard(request, env.TUNNEL_ORIGIN);
    }
    if (/^\/contributor\/(login|dashboard|profile|bank|password|transactions(?:\/[^/]+)?)\/?$/.test(pathname)) {
      return dashboardPage(request, env);
    }
    if (/^\/(api|internal|actuator|images)(\/|$)/.test(pathname)) {
      return relayPublicRequest(request, env.TUNNEL_ORIGIN, true);
    }
    return env.ASSETS.fetch(request);
  },
};
