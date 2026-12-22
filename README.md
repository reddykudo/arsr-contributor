# ARSR Contributor

Public profiles and appreciation at https://contributor.arsr.shop. No portal, login or bank management.

- src/main.tsx routes / to username entry, /:username and /:username/appreciate to the same profile form, /c/:username to legacy profiles and /orders/:orderId to status and receipt. Usernames are 7–20 lowercase ASCII letters or digits. Orders use UUIDv4.
- src/features/appreciation contains PublicProfile, publicApi, Appreciation, Checkout and their styles. Reloading a known order reads its authoritative status. Ambiguous creation retries reuse the same key in memory. After a reload without an order ID the existing pending marker blocks a second submission. Never clear it to force a new charge. Storage is tab and origin specific.
- tests/public.spec.js mocks HTTP and hosted checkout in Chromium. tests/gateway.test.mjs checks the Pages Function. The test build enables sandbox checkout in test-results-build separately from dist.
- Local Vite listens on http://127.0.0.1:5174 and proxies public APIs to Contributor 8081, Order 8082 and Payment 8083 on loopback. Optionally export CONTRIBUTOR_IMAGE_DIR pointing to published WebP files before starting Vite.
- VITE_WEBSITE_URL links to http://127.0.0.1:5173 in development and https://www.arsr.shop in production. VITE_SANDBOX_CHECKOUT defaults to false. Enable true at build time only against a verified sandbox. Only backend-supplied rzp_test_ keys are accepted. No live payments.

## Cloudflare Worker gateway

The current Workers build uses Node 24, npm run build and npx wrangler deploy from this directory. Bind contributor.arsr.shop to arsr-contributor. worker.js routes API and image paths through the same allowlist as Pages. The ASSETS binding handles profile and receipt refreshes. For a separate Pages deployment use the instructions below and the existing Pages Function.

Set the runtime variable PUBLIC_API_ORIGIN=https://ayw.arsr.shop only after validating the named tunnel and NGINX. Leave previews unset. Missing configuration returns JSON 503. No VPC binding or browser API key is required. The gateway strips credentials, checks write origins, forwards idempotency keys and rejects redirects and HTML. The signed webhook goes directly to ayw.arsr.shop/api/v1/webhooks/razorpay.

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

## Independent GitHub and Pages deployment

After approval, sign in to GitHub CLI and run the following once in this new Git root. Review staged paths before committing.

```sh
git add .
git diff --cached --stat
git commit -m "Initial public frontend"
gh repo create arsr-contributor --private --source=. --remote=origin --push
```

1. Open Cloudflare Workers & Pages → Create application → Pages → Import an existing Git repository. Authorize just arsr-contributor and select main.
2. Name the Pages project arsr-contributor. Use React (Vite) or custom settings, repository root, npm run build and dist. Use NODE_VERSION=24. For strict clean installation set SKIP_DEPENDENCY_INSTALL=true and use npm ci && npm run build instead.
3. Set the documented environment values, save and deploy. Verify the preview before assigning a domain. Keep the default Pages SPA fallback with no top-level 404.html or catch-all redirect. Test nested routes directly and after refresh.
4. Under Custom domains → Set up a custom domain, enter contributor.arsr.shop. Review conflicting routes and DNS before confirming. Verify HTTPS, static assets and headers. Roll back via the previous Pages deployment or restore the prior DNS mapping if migrating an existing hostname.

References [Git integration](https://developers.cloudflare.com/pages/get-started/git-integration/) and [custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/).
