import {onRequest} from "./functions/[[path]].js";

export default {
  fetch(request, env) {
    const {pathname} = new URL(request.url);
    if (/^\/(api|internal|actuator|images)(\/|$)/.test(pathname)) {
      return onRequest({request, env});
    }
    return env.ASSETS.fetch(request);
  }
};
