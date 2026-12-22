import {test} from "node:test";
import assert from "node:assert/strict";
import {onRequest} from "../functions/[[path]].js";

const origin = "https://contributor.arsr.shop";
function call(path, init = {}) {
  return onRequest({request:new Request(origin + path,init),env:{PUBLIC_API_ORIGIN:"https://gateway.example"}});
}
test("deny private, webhook, method and foreign-origin access", async () => {
  for (const path of ["/internal/v1/orders","/api/v1/contributors/me","/api/v1/webhooks/razorpay","/api/v1/orders/123"]) {
    assert.equal((await call(path)).status,404);
  }
  assert.equal((await call("/api/v1/orders")).status,405);
  assert.equal((await call("/api/v1/orders",{method:"POST",headers:{Origin:"https://other.example"}})).status,403);
});
test("relay only the public contract and reject HTML redirects", async context => {
  let redirect = false;
  const relay = context.mock.method(globalThis,"fetch",async () => redirect ? Response.redirect(origin) :
    Response.json({success:true},{status:201,headers:{"Set-Cookie":"session=test","X-Request-ID":"correlation"}}));
  const response = await call("/api/v1/orders",{method:"POST",body:"{}",headers:{
    Origin:origin, Cookie:"session=fixture","X-Internal-API-Key":"fixture","Content-Type":"application/json","Idempotency-Key":"key"
  }});
  const [url, init] = relay.mock.calls[0].arguments;
  assert.equal(url,"https://gateway.example/api/v1/orders");
  assert.deepEqual(Object.fromEntries(init.headers),{accept:"application/json","content-type":"application/json","idempotency-key":"key"});
  assert.equal(response.status,201);
  assert.equal(response.headers.get("X-Request-ID"),"correlation");
  assert.equal(response.headers.has("Set-Cookie"),false);
  redirect = true;
  assert.equal((await call("/api/v1/appreciation-items")).status,502);
});

import worker from "../worker.js";

test("Worker keeps API failures and private routes out of SPA fallback", async () => {
  const env = {ASSETS:{fetch:() => new Response("SPA")}};
  const visit = path => worker.fetch(new Request(origin + path), env);
  assert.equal(await (await visit("/testcontributor")).text(), "SPA");
  const unavailable = await visit("/api/v1/appreciation-items");
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json()).success, false);
  for (const path of ["/internal/v1/orders", "/actuator/health", "/api/v1/contributors/me",
    "/api/v1/webhooks/razorpay", "/images/contributors/" + "-".repeat(36) + ".webp"]) {
    assert.equal((await visit(path)).status, 404);
  }
});

test("Worker relays only matching profile image content", async context => {
  const path = "/images/contributors/" + crypto.randomUUID() + ".webp";
  const relay = context.mock.method(globalThis, "fetch", async () =>
    new Response("picture", {headers:{"Content-Type":"image/webp"}}));
  const response = await worker.fetch(new Request(origin + path), {PUBLIC_API_ORIGIN:"https://gateway.example"});
  assert.equal(await response.text(), "picture");
  assert.equal(relay.mock.calls[0].arguments[0], "https://gateway.example" + path);
});
