// Only a configured service binding can invoke this named entrypoint.
import { WorkerEntrypoint } from 'cloudflare:workers'
export { default } from './worker.js'

export class OperatorOrigin extends WorkerEntrypoint {
  fetch(request) {
    const url = new URL(request.url)
    if (url.origin !== this.env.TUNNEL_ORIGIN ||
        !/^\/api\/v1\/operator\/(categories|contributors(\/[a-f0-9-]{36}(\/status|\/password-reset)?)?)$/.test(url.pathname)) {
      return new Response(null, {status:404})
    }
    return fetch(request, {redirect:'manual', cache:'no-store'})
  }
}
