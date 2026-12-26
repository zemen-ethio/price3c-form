export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Proxy API requests to the backend origin (Render/VPS).
    if (url.pathname.startsWith('/api/')) {
      const backend = (env.BACKEND_ORIGIN || '').replace(/\/$/, '');
      if (!backend) {
        return new Response(JSON.stringify({ error: 'BACKEND_ORIGIN is not configured' }), {
          status: 502,
          headers: { 'content-type': 'application/json' },
        });
      }
      const target = new URL(url.pathname + url.search, backend);
      const headers = new Headers(request.headers);
      headers.set('x-forwarded-host', url.host);
      headers.set('x-forwarded-proto', url.protocol.replace(':', ''));
      return fetch(new Request(target.toString(), {
        method: request.method,
        headers,
        body: (request.method === 'GET' || request.method === 'HEAD') ? undefined : request.body,
        redirect: 'manual',
      }));
    }

    return env.ASSETS.fetch(request);
  },
};
