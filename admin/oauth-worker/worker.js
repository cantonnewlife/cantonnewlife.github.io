/**
 * Lightweight GitHub OAuth Proxy for Sveltia CMS on GitHub Pages
 * Deploy free on Cloudflare Workers (https://workers.cloudflare.com/)
 *
 * Required Environment Secrets in Cloudflare Worker Settings:
 *   - GITHUB_CLIENT_ID     (from your GitHub OAuth App)
 *   - GITHUB_CLIENT_SECRET (from your GitHub OAuth App)
 *   - ALLOWED_ORIGIN       (defaults to "https://cantonnewlife.github.io")
 *
 * GitHub OAuth App Callback URL:
 *   https://<your-worker-name>.<your-subdomain>.workers.dev/callback
 */

function renderAuthPopup(status, content, allowedOrigin) {
  const safeOrigin = allowedOrigin || 'https://cantonnewlife.github.io';
  const message = `authorization:github:${status}:${JSON.stringify(content)}`;
  return new Response(
    `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Signing in…</title></head>
<body>
<script>
  (function () {
    function receiveMessage(e) {
      if (${JSON.stringify(safeOrigin)} !== '*' && e.origin !== ${JSON.stringify(safeOrigin)}) return;
      window.opener.postMessage(${JSON.stringify(message)}, e.origin);
      window.removeEventListener('message', receiveMessage, false);
    }
    window.addEventListener('message', receiveMessage, false);
    window.opener.postMessage('authorizing:github', ${JSON.stringify(safeOrigin)});
  })();
</script>
</body>
</html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/auth') {
      const scope = url.searchParams.get('scope') || 'repo,user';
      const state = crypto.randomUUID();
      const authUrl = new URL('https://github.com/login/oauth/authorize');
      authUrl.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
      authUrl.searchParams.set('redirect_uri', `${url.origin}/callback`);
      authUrl.searchParams.set('scope', scope);
      authUrl.searchParams.set('state', state);
      return Response.redirect(authUrl.toString(), 302);
    }

    if (url.pathname === '/callback') {
      const code = url.searchParams.get('code');
      if (!code) {
        return renderAuthPopup('error', { message: 'Missing OAuth code.' }, env.ALLOWED_ORIGIN);
      }

      const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          client_id: env.GITHUB_CLIENT_ID,
          client_secret: env.GITHUB_CLIENT_SECRET,
          code,
        }),
      });

      const tokenData = await tokenRes.json();
      if (!tokenRes.ok || tokenData.error || !tokenData.access_token) {
        return renderAuthPopup(
          'error',
          { message: tokenData.error_description || 'GitHub OAuth failed.' },
          env.ALLOWED_ORIGIN
        );
      }

      return renderAuthPopup(
        'success',
        { token: tokenData.access_token, provider: 'github' },
        env.ALLOWED_ORIGIN
      );
    }

    return new Response('Church CMS GitHub OAuth Worker is running.', { status: 200 });
  },
};
