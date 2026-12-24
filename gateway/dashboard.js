const prefix = "/api/v1/contributors/";
const methods = new Map([
  ["session", ["GET"]],
  ["csrf", ["GET"]],
  ["login", ["POST"]],
  ["logout", ["POST"]],
  ["me", ["GET"]],
  ["me/profile", ["PATCH"]],
  ["me/password", ["PUT"]],
  ["me/payment-accounts", ["GET", "POST"]],
  ["me/dashboard", ["GET"]],
  ["me/transactions", ["GET"]],
]);
const detail =
  /^me\/transactions\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

function reject(status, code) {
  return Response.json(
    {
      success: false,
      code,
      message: "Request unavailable.",
      data: null,
      errors: [],
      requestId: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
    },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function relayDashboard(request, target) {
  const url = new URL(request.url);
  if (
    url.protocol !== "https:" ||
    url.origin !== target ||
    !url.pathname.startsWith(prefix)
  )
    return reject(404, "NOT_FOUND");
  const path = url.pathname.slice(prefix.length);
  const allowed = methods.get(path) ?? (detail.test(path) ? ["GET"] : null);
  if (!allowed) return reject(404, "NOT_FOUND");
  if (!allowed.includes(request.method))
    return reject(405, "METHOD_NOT_ALLOWED");
  for (const key of url.searchParams.keys()) {
    if (
      path !== "me/transactions" ||
      !["limit", "cursor"].includes(key) ||
      url.searchParams.getAll(key).length !== 1
    )
      return reject(400, "INVALID_REQUEST");
  }

  const headers = new Headers({ Accept: "application/json" });
  const origin = request.headers.get("Origin");
  if (
    (origin && origin !== url.origin) ||
    (request.method !== "GET" && origin !== url.origin)
  )
    return reject(403, "FORBIDDEN");
  const sessions = (request.headers.get("Cookie") || "")
    .split(";")
    .map((value) => value.trim())
    .filter((value) => value.startsWith("SESSION="));
  if (sessions.length > 1) return reject(400, "INVALID_REQUEST");
  if (sessions.length) headers.set("Cookie", sessions[0]);
  if (request.method !== "GET") {
    headers.set("Origin", origin);
    const token = request.headers.get("X-CSRF-TOKEN");
    if (token) headers.set("X-CSRF-TOKEN", token);
    const type = request.headers.get("Content-Type");
    if (type) headers.set("Content-Type", type);
  }

  try {
    // Same-zone fetch bypasses this Worker and reaches the existing tunnel.
    const response = await fetch(url.href, {
      method: request.method,
      headers,
      body: request.body,
      redirect: "manual",
      cache: "no-store",
    });
    if (
      (response.status >= 300 && response.status < 400) ||
      !/^application\/json(?:;|$)/i.test(
        response.headers.get("Content-Type") || "",
      )
    )
      return reject(502, "INVALID_UPSTREAM_RESPONSE");
    const result = new Headers({
      "Cache-Control": "no-store",
      "Content-Type": "application/json",
      "X-Content-Type-Options": "nosniff",
    });
    for (const key of ["X-Request-ID", "Retry-After"]) {
      const value = response.headers.get(key);
      if (value) result.set(key, value);
    }
    const cookies =
      response.headers.getSetCookie?.() ??
      response.headers.getAll("Set-Cookie");
    for (const cookie of cookies) {
      if (cookie.startsWith("SESSION=") && !/;\s*Domain=/i.test(cookie))
        result.append("Set-Cookie", cookie);
    }
    return new Response(response.body, {
      status: response.status,
      headers: result,
    });
  } catch {
    return reject(503, "SERVICE_UNAVAILABLE");
  }
}
