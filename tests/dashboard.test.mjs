import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../worker.js";

const origin = "https://contributor.arsr.shop";
function call(path, init = {}) {
  return worker.fetch(
    new Request(origin + "/api/v1/contributors/" + path, init),
    { TUNNEL_ORIGIN: origin },
  );
}
test("one Worker serves both experiences and keeps checkout scripts off private pages", async () => {
  const { routes } = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
  assert.deepEqual(
    routes.map((route) => route.pattern),
    ["contributor.arsr.shop/*"],
  );
  const env = { ASSETS: { fetch: async () => new Response("app") } };
  for (const path of [
    "/contributor/login",
    "/contributor/dashboard",
    "/contributor/transactions/id",
  ]) {
    const page = await worker.fetch(new Request(origin + path), env);
    assert.equal(page.headers.get("cache-control"), "no-store");
    assert.match(
      page.headers.get("content-security-policy"),
      /default-src 'self'/,
    );
  }
  for (const path of [
    "/dummyuser",
    "/contributor",
    "/contributor/appreciate",
    "/orders/id",
  ]) {
    const page = await worker.fetch(new Request(origin + path), env);
    assert.equal(page.headers.has("x-robots-tag"), false);
  }
});
test("dashboard refuses to relay session requests from previews", async () => {
  const request = new Request(
    "https://preview.example/api/v1/contributors/session",
  );
  assert.equal(
    (await worker.fetch(request, { TUNNEL_ORIGIN: origin })).status,
    404,
  );
});
test("rejects unknown, unsafe and cross-origin requests before fetching", async () => {
  assert.equal((await call("me/admin")).status, 404);
  assert.equal((await call("me/password")).status, 405);
  assert.equal((await call("me?contributorId=1")).status, 400);
  assert.equal((await call("me/transactions?limit=1&limit=2")).status, 400);
  assert.equal((await call("login", { method: "POST" })).status, 403);
  assert.equal(
    (
      await call("logout", {
        method: "POST",
        headers: { Origin: "https://other.example" },
      })
    ).status,
    403,
  );
});
test("forwards session, csrf and multipart but excludes unrelated cookies and internal secrets", async (context) => {
  const relay = context.mock.method(globalThis, "fetch", async () =>
    Response.json(
      { success: true },
      {
        headers: {
          "Set-Cookie":
            "SESSION=rotated; Path=/; Secure; HttpOnly; SameSite=Lax",
        },
      },
    ),
  );
  const response = await call("me/profile", {
    method: "PATCH",
    body: "fixture",
    headers: {
      Origin: origin,
      "Content-Type": "multipart/form-data; boundary=fixture",
      Cookie: "other=test; SESSION=old",
      "X-CSRF-TOKEN": "token",
      "X-Internal-API-Key": "invalid",
    },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.match(response.headers.get("set-cookie"), /^SESSION=rotated/);
  const [, options] = relay.mock.calls[0].arguments;
  assert.equal(options.headers.get("cookie"), "SESSION=old");
  assert.equal(options.headers.get("x-csrf-token"), "token");
  assert.equal(options.headers.get("x-internal-api-key"), null);
  assert.match(options.headers.get("content-type"), /boundary=fixture/);
});
test("retains opaque cursors and rejects HTML fallback", async (context) => {
  const relay = context.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response("<html>", { headers: { "Content-Type": "text/html" } }),
  );
  assert.equal(
    (await call("me/transactions?limit=20&cursor=a%2Bb")).status,
    502,
  );
  assert.equal(
    relay.mock.calls[0].arguments[0],
    origin + "/api/v1/contributors/me/transactions?limit=20&cursor=a%2Bb",
  );
});
