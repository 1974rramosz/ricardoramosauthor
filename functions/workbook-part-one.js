// Gate for /workbook-part-one: the page is only served to people who signed up on /workbook.
// Access comes from a signed token, either in the link of the delivery email (?t=...) or in the
// wb_access cookie that /subscribe sets right after a workbook sign-up. Anyone else is sent to /workbook.
// (/workbook-part-one.html is redirected here by Pages, so the static file is never reachable directly.)

const COOKIE = 'wb_access';
const ONE_YEAR = 60 * 60 * 24 * 365;

const b64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (str) => Uint8Array.from(atob(str.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

// Signing key: WORKBOOK_SECRET if set, otherwise the Brevo key (already a secret in this project).
// Rotating whichever one is used invalidates links already sent.
async function hmacKey(env) {
  const secret = env.WORKBOOK_SECRET || env.BREVO_API_KEY;
  if (!secret) throw new Error('No secret available to sign workbook links');
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

const message = (nonce) => new TextEncoder().encode(`workbook-part-one:v1:${nonce}`);

// A new access token: random id + signature. One per sign-up.
export async function workbookToken(env) {
  const nonce = b64url(crypto.getRandomValues(new Uint8Array(12)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(env), message(nonce));
  return `${nonce}.${b64url(sig)}`;
}

export async function verifyWorkbookToken(env, token) {
  try {
    const [nonce, sig, extra] = String(token).split('.');
    if (!nonce || !sig || extra !== undefined || nonce.length > 32) return false;
    return await crypto.subtle.verify('HMAC', await hmacKey(env), fromB64url(sig), message(nonce));
  } catch {
    return false;
  }
}

export const accessCookie = (token) =>
  `${COOKIE}=${token}; Path=/; Max-Age=${ONE_YEAR}; Secure; HttpOnly; SameSite=Lax`;

function readCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const fromLink = url.searchParams.get('t');
  const fromCookie = readCookie(request, COOKIE);

  let token = null;
  if (fromLink && await verifyWorkbookToken(env, fromLink)) token = fromLink;
  else if (fromCookie && await verifyWorkbookToken(env, fromCookie)) token = fromCookie;

  if (!token) {
    return new Response(null, { status: 302, headers: { Location: '/workbook', 'Cache-Control': 'no-store' } });
  }

  const asset = await env.ASSETS.fetch(new URL('/workbook-part-one', url));
  const res = new Response(asset.body, asset);
  res.headers.set('Cache-Control', 'private, no-store');
  res.headers.set('X-Robots-Tag', 'noindex');
  res.headers.set('Referrer-Policy', 'no-referrer');
  if (token !== fromCookie) res.headers.append('Set-Cookie', accessCookie(token));
  return res;
}
