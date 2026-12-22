# ARSR Contributor

Public profiles and appreciation at https://contributor.arsr.shop. No portal, login or bank management.

- src/main.tsx routes / to username entry, /:username and /:username/appreciate to the same profile form, /c/:username to legacy profiles and /orders/:orderId to status and receipt. Usernames are 7–20 lowercase ASCII letters or digits. Orders use UUIDv4.
- src/features/appreciation contains PublicProfile, publicApi, Appreciation, Checkout and their styles. Reloading a known order reads its authoritative status. Ambiguous creation retries reuse the same key in memory. After a reload without an order ID the existing pending marker blocks a second submission. Never clear it to force a new charge. Storage is tab and origin specific.
- tests/public.spec.js mocks HTTP and hosted checkout in Chromium. tests/gateway.test.mjs checks the Pages Function. The test build enables sandbox checkout in test-results-build separately from dist.
- Local Vite listens on http://127.0.0.1:5174 and proxies public APIs to Contributor 8081, Order 8082 and Payment 8083 on loopback. Optionally export CONTRIBUTOR_IMAGE_DIR pointing to published WebP files before starting Vite.
- VITE_WEBSITE_URL links to http://127.0.0.1:5173 in development and https://www.arsr.shop in production. VITE_SANDBOX_CHECKOUT defaults to false. Enable true at build time only against a verified sandbox. Only backend-supplied rzp_test_ keys are accepted. No live payments.

## Pages gateway

Browser URLs stay relative. No VITE_API_BASE_URL or CORS exceptions are needed. public/_routes.json invokes functions/[[path]].js only for API and profile image paths. The existing gateway rejects foreign writes and owns private service bindings, so static hosting alone cannot forward these requests.

Set PUBLIC_API_ORIGIN as a **runtime** Pages variable to the confirmed existing HTTPS gateway origin without trailing slash. The previous deployment used https://ayw.arsr.shop. Confirm it still routes to the original Worker with functioning upstreams before enabling checkout. Leave preview environments disconnected unless backed by an isolated sandbox. Never point the variable back to this Pages domain. For local emulation, copy .dev.vars.example to .dev.vars only after verifying the upstream and run npx wrangler@4.175.0 pages dev dist after building.

The function allows only public profile and catalogue GET, price preview and create POST, order GET, retry POST, verify POST and published WebP GET. It checks write origins, strips cookies and user-supplied credentials, passes idempotency keys for creation and retry and preserves gateway correlation. Redirects, HTML fallback and missing upstream configuration fail closed. Webhooks stay on the original gateway.

The original committed gateway configuration lacks PAYMENT and its static assets must actually serve the WebP files. Restore these dependencies before cutover. Confirm successful test checkout, failure, dismissal, receipt refresh and image delivery under the deployed security headers. The provider script follows https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/. The local browser suite does not prove hosted provider or CSP compatibility.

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
