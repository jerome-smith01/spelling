/**
 * STAGE ONLY. Sends the stage app's /api/* calls to the staging API Worker, so the app, its cookie and the
 * API share one address (https://stage.spelling-tutor.pages.dev), just as production shares goodplusfast.com.
 * Deployed only by .github/workflows/deploy-stage.yml, which runs `wrangler pages deploy` from this folder;
 * the production deploy (deploy.yml) runs from the repository root and never includes it.
 */
const UPSTREAM = 'https://spelling-tutor-api-staging.good-plus-fast.workers.dev';

export async function onRequest({ request }) {
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  headers.delete('host');
  const init = { method: request.method, headers, redirect: 'manual' };
  if (request.method !== 'GET' && request.method !== 'HEAD') init.body = await request.arrayBuffer();
  const res = await fetch(`${UPSTREAM}${url.pathname}${url.search}`, init);
  const out = new Response(res.body, res);
  out.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return out;
}
