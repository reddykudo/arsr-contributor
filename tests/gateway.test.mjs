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
    "/images/contributors/" + "-".repeat(36) + ".webp"]) {
    assert.equal((await visit(path)).status, 404);
  }
});

test("Worker relays only matching profile image content", async context => {
  const path = "/images/contributors/" + crypto.randomUUID() + ".webp";
  const relay = context.mock.method(globalThis, "fetch", async () =>
    new Response("picture", {headers:{"Content-Type":"image/webp"}}));
  const response = await worker.fetch(new Request(origin + path), {TUNNEL_ORIGIN:origin});
  assert.equal(await response.text(), "picture");
  assert.equal(relay.mock.calls[0].arguments[0], origin + path);
});

const tunnel = {TUNNEL_ORIGIN: origin};
test("same-zone route forwards only public paths and never targets another host", async context => {
  const relay = context.mock.method(globalThis, "fetch", async () => Response.json({success:true}));
  const order = "/api/v1/orders/" + crypto.randomUUID();
  for (const path of ["/api/v1/public/contributors/dummyuser", "/api/v1/appreciation-items", order]) {
    assert.equal((await worker.fetch(new Request(origin + path), tunnel)).status, 200);
    assert.equal(relay.mock.calls.at(-1).arguments[0], origin + path);
  }
  for (const path of ["/api/v1/orders/price-preview", "/api/v1/orders", order + "/retry", "/api/v1/payments/verify"]) {
    const request = new Request(origin + path, {method:"POST", headers:{
      Origin:origin, "Content-Type":"application/json", "Idempotency-Key":"test", Cookie:"private"
    }});
    assert.equal((await worker.fetch(request,tunnel)).status,200);
    const [url,init] = relay.mock.calls.at(-1).arguments;
    assert.equal(url,origin + path);
    assert.equal(init.headers.has("Cookie"),false);
    assert.equal(init.headers.has("Idempotency-Key"),path === "/api/v1/orders" || path.endsWith("/retry"));
  }
  assert.equal((await worker.fetch(new Request("https://preview.example/api/v1/appreciation-items"),tunnel)).status,503);
  assert.equal((await worker.fetch(new Request(origin + "/api/v1/orders",{method:"POST"}),tunnel)).status,403);
  assert.equal(relay.mock.calls.length,7);
});

test("webhook keeps exact bytes, strips credentials and propagates Payment rejection", async context => {
  const url = origin + "/api/v1/webhooks/razorpay";
  const body = '{ "payment": 42 }\n';
  const send = () => worker.fetch(new Request(url,{method:"POST",body,headers:{
    "X-Razorpay-Signature":"signature","X-Razorpay-Event-Id":"id","X-Internal-API-Key":"private"
  }}),tunnel);
  let status = 200;
  const relay = context.mock.method(globalThis,"fetch",async () => new Response(null,{status}));
  assert.equal((await worker.fetch(new Request(url,{method:"POST"}),tunnel)).status,400);
  assert.equal(relay.mock.calls.length,0);
  assert.equal((await send()).status,200);
  const [target,init] = relay.mock.calls[0].arguments;
  assert.equal(target,url);
  assert.equal(await new Response(init.body).text(),body);
  assert.equal(init.headers.get("X-Razorpay-Signature"),"signature");
  assert.equal(init.headers.get("X-Razorpay-Event-Id"),"id");
  assert.equal(init.headers.has("X-Internal-API-Key"),false);
  status = 401;
  assert.equal((await send()).status,401);
});

test("public worker cannot reach operator origin even with spoofed headers", async () => {
  for (const path of ["transactions","payment-investigations/"+crypto.randomUUID(),"pricing","items","items/"+crypto.randomUUID(),"commissions","categories","payment-accounts","contributors/" + crypto.randomUUID() + "/payment-accounts/" + crypto.randomUUID()]) {
    const response = await worker.fetch(new Request("https://contributor.arsr.shop/api/v1/operator/" + path, {
      headers: {"X-Manager-Key":"untrusted"}
    }), {TUNNEL_ORIGIN:"https://contributor.arsr.shop"})
    assert.equal(response.status,404)
  }
})

test("Meta challenge stays out of upstream URLs and signed bytes are preserved", async context => {
  const {relayPublicRequest} = await import("../functions/[[path]].js");
  const path = "/api/v1/webhooks/whatsapp";
  const query = "?hub.mode=subscribe&hub.verify_token=" + "a".repeat(64) + "&hub.challenge=0123";
  const forward = (suffix, init) => relayPublicRequest(new Request(origin + path + suffix, init), origin, true);
  const relay = context.mock.method(globalThis,"fetch",async (url, init) => {
    assert.equal(url, origin + path);
    assert.equal(init.headers.has("Cookie"),false);
    if (init.method === "GET") {
      assert.equal(init.headers.get("X-WhatsApp-Verify"),"a".repeat(64));
      return new Response("0123");
    }
    assert.equal(init.headers.get("X-Hub-Signature-256"), "sha256=" + "b".repeat(64));
    assert.equal(await new Response(init.body).text(),' { "entry": [] } ');
    return Response.json({success:true});
  });
  assert.equal((await call(path + query)).status,404);
  assert.equal((await forward(query + "&hub.challenge=1")).status,400);
  assert.equal(await (await forward(query)).text(),"0123");
  assert.equal((await forward("",{method:"POST"})).status,403);
  const headers = {"X-Hub-Signature-256":"sha256=" + "b".repeat(64),"Content-Type":"application/json",Cookie:"fixture"};
  assert.equal((await forward("",{method:"POST",headers,body:' { "entry": [] } '})).status,200);
  assert.equal(relay.mock.calls.length,2);
});

test("Meta verification accepts matching aliases and rejects ambiguous queries before forwarding", async context => {
  const {relayPublicRequest} = await import("../functions/[[path]].js");
  const url = origin + "/api/v1/webhooks/whatsapp";
  const token = "c".repeat(64);
  const query = "?hub.mode=subscribe&hub.challenge=1411795345&hub.verify_token=" + token;
  const aliases = "&hub_mode=subscribe&hub_challenge=1411795345&hub_verify_token=" + token;
  const get = suffix => relayPublicRequest(new Request(url + suffix), origin, true);
  const relay = context.mock.method(globalThis, "fetch", async (target, init) => {
    assert.equal(target, url);
    assert.equal(init.headers.get("X-WhatsApp-Verify"), token);
    assert.equal(init.headers.get("X-WhatsApp-Challenge"), "1411795345");
    return new Response("1411795345");
  });
  const response = await get(query + aliases);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "1411795345");
  for (const suffix of ["&hub_mode=other", "&hub_challenge=1", "&hub_verify_token=" + "d".repeat(64),
      aliases + "&hub_mode=subscribe", aliases + "&unexpected=1", "&hub.mode=subscribe"]) {
    assert.equal((await get(query + suffix)).status, 400);
  }
  assert.equal((await get("?" + aliases.slice(1))).status, 400);
  assert.equal(relay.mock.calls.length, 1);
});
