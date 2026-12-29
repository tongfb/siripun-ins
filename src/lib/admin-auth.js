// Cloudflare Access (Zero Trust) JWT cryptographic verification for Admin endpoints.
// Strictly Fail-Closed: rejects requests if JWT is missing, invalid, expired, or misconfigured.

let cachedJwks = { domain: null, fetchedAt: 0, keys: [] };
const JWKS_TTL_MS = 10 * 60 * 1000;

function base64UrlToUint8Array(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

function decodeJsonSegment(seg) {
  const bytes = base64UrlToUint8Array(seg);
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function fetchJwks(teamDomain, forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedJwks.domain === teamDomain && (now - cachedJwks.fetchedAt) < JWKS_TTL_MS && cachedJwks.keys.length) {
    return cachedJwks.keys;
  }
  const url = `https://${teamDomain}/cdn-cgi/access/certs`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`jwks-fetch-failed:${res.status}`);
  const data = await res.json();
  const keys = Array.isArray(data?.keys) ? data.keys : [];
  cachedJwks = { domain: teamDomain, fetchedAt: now, keys };
  return keys;
}

export async function verifyAdminRequest(request, env) {
  if (env.ENVIRONMENT === 'local' && !env.ACCESS_AUD) {
    return { ok: true, email: 'local-dev@siripun.com', localBypass: true };
  }

  const teamDomain = String(env.ACCESS_TEAM_DOMAIN || '').trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
  const allowedAuds = String(env.ACCESS_AUD || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!teamDomain || allowedAuds.length === 0) {
    return { ok: false, status: 503, error: 'admin-access-not-configured' };
  }

  // Cloudflare Access sends JWT via Cf-Access-Jwt-Assertion header (or CF_Authorization cookie)
  let token = request.headers.get('cf-access-jwt-assertion') || '';
  if (!token) {
    const cookie = request.headers.get('cookie') || '';
    const m = cookie.match(/(?:^|;\s*)CF_Authorization=([^;]+)/);
    if (m) token = decodeURIComponent(m[1]);
  }
  if (!token) {
    return { ok: false, status: 401, error: 'missing-access-jwt' };
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    return { ok: false, status: 401, error: 'malformed-jwt' };
  }

  let header;
  let payload;
  try {
    header = decodeJsonSegment(parts[0]);
    payload = decodeJsonSegment(parts[1]);
  } catch {
    return { ok: false, status: 401, error: 'invalid-jwt-encoding' };
  }

  if (header?.alg !== 'RS256' || !header?.kid) {
    return { ok: false, status: 401, error: 'unsupported-jwt-alg' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload?.exp !== 'number' || payload.exp < nowSec - 30) {
    return { ok: false, status: 401, error: 'jwt-expired' };
  }
  if (typeof payload?.nbf === 'number' && payload.nbf > nowSec + 30) {
    return { ok: false, status: 401, error: 'jwt-not-yet-valid' };
  }

  const expectedIss = `https://${teamDomain}`;
  if (payload?.iss !== expectedIss) {
    return { ok: false, status: 401, error: 'jwt-issuer-mismatch' };
  }

  const tokenAuds = Array.isArray(payload?.aud) ? payload.aud : [payload?.aud].filter(Boolean);
  if (!tokenAuds.some((a) => allowedAuds.includes(a))) {
    return { ok: false, status: 403, error: 'jwt-audience-mismatch' };
  }

  try {
    let keys = await fetchJwks(teamDomain, false);
    let jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) {
      keys = await fetchJwks(teamDomain, true);
      jwk = keys.find((k) => k.kid === header.kid);
    }
    if (!jwk) {
      return { ok: false, status: 401, error: 'jwt-kid-not-found' };
    }

    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const signedData = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const sigBytes = base64UrlToUint8Array(parts[2]);
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, sigBytes, signedData);
    if (!valid) {
      return { ok: false, status: 401, error: 'jwt-signature-invalid' };
    }

    const email = String(payload.email || request.headers.get('cf-access-authenticated-user-email') || 'owner').toLowerCase();
    return { ok: true, email };
  } catch (err) {
    console.error(JSON.stringify({ event: 'admin_jwt_verify_error', message: String(err?.message || err) }));
    return { ok: false, status: 401, error: 'jwt-verification-failed' };
  }
}
