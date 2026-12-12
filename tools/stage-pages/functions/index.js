/** STAGE ONLY. The stage address opens the app (it lives at /spelling/app/, as in production). */
export const onRequest = () => new Response(null, { status: 302, headers: { Location: '/spelling/app/' } });
