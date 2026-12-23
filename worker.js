import {relayPublicRequest} from "./functions/[[path]].js";

export default {
  fetch(request, env) {
    const {pathname} = new URL(request.url);
    if (/^\/(api|internal|actuator|images)(\/|$)/.test(pathname)) {
      return relayPublicRequest(request, env.TUNNEL_ORIGIN, true);
    }
    return env.ASSETS.fetch(request);
  }
};
