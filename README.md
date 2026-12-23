# ARSR Contributor

Public profiles and appreciation at https://contributor.arsr.shop. No portal, login or bank management.

- src/main.tsx routes / to username entry, /:username and /:username/appreciate to the same profile form, /c/:username to legacy profiles and /orders/:orderId to status and receipt. Usernames are 7–20 lowercase ASCII letters or digits. Orders use UUIDv4.
- src/features/appreciation contains PublicProfile, publicApi, Appreciation, Checkout and their styles. Reloading a known order reads its authoritative status. Ambiguous creation retries reuse the same key in memory. After a reload without an order ID the existing pending marker blocks a second submission. Never clear it to force a new charge. Storage is tab and origin specific.
- tests/public.spec.js mocks HTTP and hosted checkout in Chromium. tests/gateway.test.mjs checks the Pages Function. The test build enables sandbox checkout in test-results-build separately from dist.
- Local Vite listens on http://127.0.0.1:5174 and proxies public APIs to Contributor 8081, Order 8082 and Payment 8083 on loopback. Optionally export CONTRIBUTOR_IMAGE_DIR pointing to published WebP files before starting Vite.
- VITE_WEBSITE_URL links to http://127.0.0.1:5173 in development and https://www.arsr.shop in production. VITE_SANDBOX_CHECKOUT defaults to false. Enable true at build time only against a verified sandbox. Only backend-supplied rzp_test_ keys are accepted. No live payments.

## Cloudflare Worker gateway

Production uses the arsr-contributor Worker on the zone route contributor.arsr.shop/* with a proxied tunnel CNAME. Build from this directory with Node 24 and npm run build. Deploy with npx wrangler deploy only during the planned cutover. Use a Worker Route, not a Worker Custom Domain. Confirm the tunnel ingress and NGINX both accept contributor.arsr.shop. The route must be enabled before exposing the origin. Avoid overlapping routes. Restore the previous Custom Domain and Worker deployment if rollback is needed after removing the tunnel DNS record.

Wrangler supplies TUNNEL_ORIGIN. The global_fetch_private_origin flag sends same-zone fetches through DNS to the tunnel without invoking this Worker again. Worker previews on other hosts fail closed. Keep /api/* and /images/* uncached. Test /dummyuser and its image, /api/v1/appreciation-items and private endpoint rejection. The only webhook is POST /api/v1/webhooks/razorpay. The Worker forwards the original bytes and Razorpay headers to Payment for verification. No provider credentials belong here.

Keep checkout disabled until sandbox credentials, image delivery and API responses have been verified. Test checkout, dismissal, retry and receipt refresh under deployed security headers before cutover.

## Development and checks

Use Node.js 24 with npm. Run these commands from this repository root.

```sh
npm ci
npx playwright install chromium --only-shell
npm run typecheck
npm run lint
npm run test
npm run build
npm run dev
```

The checked-in .env.development and .env.production contain only browser-safe settings. See .env.example and .env.production.example. Override locally with .env.development.local. Never put secrets into VITE_ variables. Production output is dist. Vite preview is a local check only.

## Optional Pages previews

For isolated Pages previews use the existing Pages Function with PUBLIC_API_ORIGIN set to a separate sandbox HTTPS gateway. Leave it unset for disconnected previews. Production routing above uses Workers exclusively.
