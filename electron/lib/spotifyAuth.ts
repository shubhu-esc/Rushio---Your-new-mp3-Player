import crypto from 'node:crypto';
import http from 'node:http';

/**
 * Optional Spotify sign-in (Authorization Code with PKCE). The user creates
 * their own free Spotify developer app and gives Valor only its Client ID: no
 * client secret is stored. The refresh token is kept encrypted by the caller
 * (Electron safeStorage / Windows DPAPI). Only used to read playlist track lists.
 */

export const REDIRECT_PORT = 43721;
export const REDIRECT_URI = `http://127.0.0.1:${REDIRECT_PORT}/callback`;
const SCOPES = 'playlist-read-private playlist-read-collaborative';

export const isClientId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{32}$/i.test(v);

const b64url = (buf: Buffer) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function pkcePair(verifier = b64url(crypto.randomBytes(64))): { verifier: string; challenge: string } {
  return { verifier, challenge: b64url(crypto.createHash('sha256').update(verifier).digest()) };
}

export function authorizeUrl(clientId: string, challenge: string, state: string): string {
  const q = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    code_challenge_method: 'S256',
    code_challenge: challenge,
    state,
    scope: SCOPES,
  });
  return `https://accounts.spotify.com/authorize?${q}`;
}

const PAGE = (title: string, body: string) =>
  `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font:16px Segoe UI,sans-serif;background:#0b1516;color:#e3f4ef;display:grid;place-items:center;height:100vh;margin:0"><div><h2>${title}</h2><p>${body}</p></div>`;

/**
 * Waits for Spotify to redirect the browser back to 127.0.0.1 with ?code=…&state=….
 * Listens on the loopback interface only, accepts exactly one matching request,
 * and gives up after `timeoutMs`.
 */
export function waitForCallback(state: string, timeoutMs: number, port = REDIRECT_PORT, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (err: Error | null, code?: string) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      server.close();
      if (err) reject(err);
      else resolve(code as string);
    };
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
      if (url.pathname !== '/callback') {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      const error = url.searchParams.get('error');
      const code = url.searchParams.get('code');
      if (url.searchParams.get('state') !== state) {
        res.end(PAGE('Sign-in not accepted', 'This response did not come from the sign-in Valor started. Try again from Valor.'));
        return; // keep waiting for the real one
      }
      if (error || !code) {
        res.end(PAGE('Spotify sign-in cancelled', 'You can close this tab and return to Valor.'));
        finish(new Error(error === 'access_denied' ? 'Spotify sign-in was cancelled.' : `Spotify sign-in failed: ${error ?? 'no code'}`));
        return;
      }
      res.end(PAGE('Valor is connected to Spotify', 'You can close this tab and return to Valor.'));
      finish(null, code);
    });
    const timer = setTimeout(() => finish(new Error('Spotify sign-in timed out. Try again.')), timeoutMs);
    signal?.addEventListener('abort', () => finish(new Error('Spotify sign-in was cancelled.')), { once: true });
    server.on('error', (err: NodeJS.ErrnoException) =>
      finish(new Error(err.code === 'EADDRINUSE' ? `Port ${port} is in use by another program, so Spotify sign-in cannot finish.` : err.message)),
    );
    server.listen(port, '127.0.0.1');
  });
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

async function tokenRequest(body: Record<string, string>): Promise<Tokens & { refreshTokenRotated: boolean }> {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
    signal: AbortSignal.timeout(20000),
  });
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new Error(`Spotify refused the sign-in (${json.error_description || json.error || `HTTP ${res.status}`}).`);
  }
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? body.refresh_token ?? '',
    refreshTokenRotated: Boolean(json.refresh_token),
    expiresAt: Date.now() + ((json.expires_in ?? 3600) - 60) * 1000,
  };
}

export const exchangeCode = (clientId: string, code: string, verifier: string) =>
  tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI, client_id: clientId, code_verifier: verifier });

export const refreshTokens = (clientId: string, refreshToken: string) =>
  tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId });

export class SpotifyApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function apiGet<T>(url: string, accessToken: string): Promise<T> {
  if (!url.startsWith('https://api.spotify.com/v1/')) throw new Error('Unexpected Spotify API address.');
  const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new SpotifyApiError(res.status, body.error?.message || `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}
