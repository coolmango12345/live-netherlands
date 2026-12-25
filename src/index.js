// Runs the map's data service; everything else is served from public/.
import {live} from './live/index.js';
export {LiveMap} from './live/index.js';

export default {
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/') return Response.redirect(new URL('/lazyroute/', url).href, 302);
    return url.pathname.startsWith('/lazyroute/data/') ? live(request, env, ctx) : env.ASSETS.fetch(request);
  },
};
