type Envelope<T> = {
  success: boolean;
  code: string;
  message: string;
  data: T;
  errors: { field?: string; message: string }[];
};
export type Csrf = { token: string; headerName: string };

export class ApiFailure extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly read = false,
  ) {
    super(message);
  }
}

let session = new AbortController();
export function clearRequests() {
  session.abort();
  session = new AbortController();
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const signal = AbortSignal.any([
    session.signal,
    init.signal ?? AbortSignal.timeout(20000),
  ]);
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      signal,
      cache: "no-store",
      credentials: "same-origin",
      headers: { Accept: "application/json", ...init.headers },
    });
  } catch {
    if (signal.reason?.name === "AbortError") throw signal.reason;
    throw new ApiFailure(
      "Could not reach the service. Check your connection and try again.",
      0,
    );
  }
  const body = (await response.json().catch(() => null)) as Envelope<T> | null;
  signal.throwIfAborted();
  if (!body || response.status >= 500)
    throw new ApiFailure(
      "The service is temporarily unavailable. Please try again.",
      response.status,
      !init.method,
    );
  if (!response.ok || !body.success)
    throw new ApiFailure(
      body?.message || "The request failed. Please try again.",
      response.status,
      !init.method,
    );
  return body.data;
}

export async function getCsrf(): Promise<Csrf> {
  return api<Csrf>("/api/v1/contributors/csrf");
}
export function csrfHeaderFor(token: Csrf) {
  return { [token.headerName]: token.token };
}
