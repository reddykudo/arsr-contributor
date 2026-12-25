// Only a configured service binding can invoke this named entrypoint.
import { WorkerEntrypoint } from 'cloudflare:workers'
export { default } from './worker.js'

export class OperatorOrigin extends WorkerEntrypoint {
  fetch(request) {
    const url = new URL(request.url)
    if (url.origin !== this.env.TUNNEL_ORIGIN ||
        !/^\/api\/v1\/operator\/(transactions|payment-investigations\/[a-f0-9-]{36}|pricing|items(\/[a-f0-9-]{36})?|commissions|categories|payment-accounts|contributors(\/[a-f0-9-]{36}(\/status|\/password-reset|\/payment-accounts\/[a-f0-9-]{36})?)?)$/.test(url.pathname)) {
      return new Response(null, {status:404})
    }
    return fetch(request, {redirect:'manual', cache:'no-store'})
  }
}
