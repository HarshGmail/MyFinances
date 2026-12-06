const FALLBACK_ORIGINS = {
  'api.my-finances.site': 'https://myfinances-gk1g.onrender.com',
  'mcp.my-finances.site': 'https://mcp-server-myfinances.onrender.com',
};

const TUNNEL_DOWN = 530;

const GATEWAY_ERRORS = new Set([502, 503, 504]);

const IDEMPOTENT_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const ORIGIN_APP_HEADER = 'x-origin-app';

const HOSTS_SENDING_ORIGIN_APP_HEADER = new Set(['api.my-finances.site']);

const SERVED_BY_HEADER = 'x-served-by';

function cameFromGateway(request, response) {
  const hostname = new URL(request.url).hostname;
  return HOSTS_SENDING_ORIGIN_APP_HEADER.has(hostname) && !response.headers.has(ORIGIN_APP_HEADER);
}

function homeServerUnreachable(request, response) {
  if (response.status === TUNNEL_DOWN) return true;
  if (!GATEWAY_ERRORS.has(response.status)) return false;
  return IDEMPOTENT_METHODS.has(request.method) || cameFromGateway(request, response);
}

async function fromHomeServer(request, body) {
  try {
    const response = await fetch(new Request(request, { body }));
    return homeServerUnreachable(request, response) ? null : response;
  } catch {
    return null;
  }
}

function fromRender(request, body, origin) {
  const url = new URL(request.url);
  return fetch(new URL(url.pathname + url.search, origin), {
    method: request.method,
    headers: request.headers,
    body,
    redirect: 'manual',
  });
}

function markServedBy(response, server) {
  const marked = new Response(response.body, response);
  marked.headers.set(SERVED_BY_HEADER, server);
  return marked;
}

export default {
  async fetch(request) {
    const origin = FALLBACK_ORIGINS[new URL(request.url).hostname];
    if (!origin) return fetch(request);

    const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
    const body = hasBody ? await request.arrayBuffer() : undefined;

    const home = await fromHomeServer(request, body);
    if (home) return markServedBy(home, 'pingu');
    return markServedBy(await fromRender(request, body, origin), 'render');
  },
};
