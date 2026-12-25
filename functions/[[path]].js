function methodFor(path) {
  if (/^\/images\/contributors\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.webp$/.test(path)) return "GET";
  if (/^\/api\/v1\/public\/contributors\/[a-z0-9]{7,20}$/.test(path)) return "GET";
  if (path === "/api/v1/appreciation-items") return "GET";
  if (["/api/v1/orders", "/api/v1/orders/price-preview", "/api/v1/payments/verify"].includes(path)) return "POST";
  const order = /^\/api\/v1\/orders\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}(\/retry)?$/i.exec(path);
  if (order) return order[1] ? "POST" : "GET";
}

// Pages previews require a separate, explicitly configured HTTPS gateway.
export function onRequest({request, env}) {
  return relayPublicRequest(request, env.PUBLIC_API_ORIGIN, false);
}

export async function relayPublicRequest(request, target, tunnelRoute) {
  const {origin, pathname, search} = new URL(request.url);
  const requestId = crypto.randomUUID();
  const headers = {"Cache-Control":"no-store", "X-Content-Type-Options":"nosniff", "X-Request-ID":requestId};
  function error(status, code) {
    return Response.json({success:false, code, message:"Request unavailable.", data:null, errors:[],
      requestId, timestamp:new Date().toISOString()}, {status, headers});
  }
  const whatsapp = tunnelRoute && pathname === "/api/v1/webhooks/whatsapp";
  const verify = whatsapp && request.method === "GET";
  const razorpay = tunnelRoute && pathname === "/api/v1/webhooks/razorpay";
  const webhook = razorpay || whatsapp;
  const method = verify ? "GET" : webhook ? "POST" : methodFor(pathname);
  if (!method || (search && !verify)) return error(404, "NOT_FOUND");
  if (request.method !== method) return error(405, "METHOD_NOT_ALLOWED");
  if (!webhook && method === "POST" && request.headers.get("Origin") !== origin) return error(403, "FORBIDDEN");
  const image = pathname.startsWith("/images/");
  const outgoing = new Headers({Accept:image ? "image/webp" : "application/json"});
  if (verify) {
    const params = new URLSearchParams(search);
    // Meta can include underscore aliases alongside the three dotted fields.
    for (const field of ["mode", "challenge", "verify_token"]) {
      const canonical = params.getAll("hub." + field);
      const alias = "hub_" + field;
      const aliases = params.getAll(alias);
      if (canonical.length !== 1 || aliases.length > 1 ||
          (aliases.length === 1 && aliases[0] !== canonical[0])) return error(400, "INVALID_REQUEST");
      params.delete(alias);
    }
    const token = params.get("hub.verify_token") || "";
    const challenge = params.get("hub.challenge") || "";
    if (params.size !== 3 || params.get("hub.mode") !== "subscribe" ||
        !/^[a-f0-9]{64}$/.test(token) || !/^[0-9]{1,64}$/.test(challenge)) return error(400, "INVALID_REQUEST");
    outgoing.set("X-WhatsApp-Verify", token);
    outgoing.set("X-WhatsApp-Challenge", challenge);
  } else if (whatsapp) {
    const signature = request.headers.get("X-Hub-Signature-256") || "";
    if (!/^sha256=[a-f0-9]{64}$/.test(signature)) return error(403, "FORBIDDEN");
    if (!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type") || "")) return error(415, "INVALID_REQUEST");
    outgoing.set("X-Hub-Signature-256", signature);
    outgoing.set("Content-Type", "application/json");
  } else if (razorpay) {
    // Only Payment verifies the signature. Never parse or re-encode the body.
    const signature = request.headers.get("X-Razorpay-Signature");
    if (!signature || signature.includes(",")) return error(400, "INVALID_REQUEST");
    outgoing.set("X-Razorpay-Signature", signature);
    const event = request.headers.get("X-Razorpay-Event-Id");
    if (event) outgoing.set("X-Razorpay-Event-Id", event);
    outgoing.set("Content-Type", "application/json");
  } else if (method === "POST") {
    if (pathname === "/api/v1/orders" || pathname.endsWith("/retry")) {
      const key = request.headers.get("Idempotency-Key");
      if (key) outgoing.set("Idempotency-Key", key);
    }
    if (!pathname.endsWith("/retry")) {
      if (!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type") || "")) return error(415, "INVALID_REQUEST");
      outgoing.set("Content-Type", "application/json");
    }
  }
  try {
    const gateway = new URL(target);
    if (gateway.protocol !== "https:" || gateway.origin !== target || (gateway.origin === origin) !== tunnelRoute) {
      return error(503, "SERVICE_UNAVAILABLE");
    }
    const upstream = await fetch(gateway.origin + pathname, {
      method, headers: outgoing, body:request.body, redirect:"manual"
    });
    if (verify && upstream.status === 200) {
      const challenge = outgoing.get("X-WhatsApp-Challenge");
      if (await upstream.text() !== challenge) return error(502, "INVALID_UPSTREAM_RESPONSE");
      return new Response(challenge, {headers: {...headers, "Content-Type":"text/plain"}});
    }
    if (whatsapp && upstream.headers.get("Content-Type")?.split(";")[0] === "application/json"
        && (upstream.status < 300 || upstream.status >= 400)) {
      return new Response(upstream.body, {status:upstream.status, headers:{...headers, "Content-Type":"application/json"}});
    }
    if (whatsapp) return error(502, "INVALID_UPSTREAM_RESPONSE");
    if (razorpay) {
      if (upstream.status >= 300 && upstream.status < 400 ||
          upstream.headers.get("Content-Type")?.toLowerCase().startsWith("text/html")) {
        return error(502, "INVALID_UPSTREAM_RESPONSE");
      }
      return new Response(null, {status:upstream.status, headers});
    }
    if (image && upstream.status === 404) return error(404, "NOT_FOUND");
    const type = image ? "image/webp" : "application/json";
    if (upstream.status >= 300 && upstream.status < 400 ||
        upstream.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== type) {
      return error(502, "INVALID_UPSTREAM_RESPONSE");
    }
    headers["Content-Type"] = type;
    headers["X-Request-ID"] = upstream.headers.get("X-Request-ID") || requestId;
    return new Response(upstream.body, {status:upstream.status, headers});
  } catch {
    return error(503, "SERVICE_UNAVAILABLE");
  }
}
