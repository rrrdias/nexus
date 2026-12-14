import * as crypto from 'crypto';

export interface OidcIdTokenClaims {
  sub: string;
  iss: string;
  aud: string | string[];
  exp: number;
  nbf?: number;
  iat?: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
  given_name?: string;
  family_name?: string;
  preferred_username?: string;
  picture?: string;
  sid?: string;
  groups?: unknown;
  [key: string]: unknown;
}

export interface OidcLogoutTokenClaims {
  iss: string;
  aud: string | string[];
  sub?: string;
  sid?: string;
  iat?: number;
  exp?: number;
  jti?: string;
  events: Record<string, unknown>;
  [key: string]: unknown;
}

export interface VerifyOidcIdTokenOptions {
  issuer: string;
  clientId: string;
  internalUrl?: string;
  clockSkewSeconds?: number;
}

interface OidcDiscoveryMetadata {
  issuer?: string;
  jwks_uri: string;
  userinfo_endpoint?: string;
}

interface JwkItem {
  kty?: string;
  use?: string;
  kid?: string;
  alg?: string;
  [key: string]: unknown;
}

interface CachedIssuerState {
  metadata: OidcDiscoveryMetadata;
  jwks: JwkItem[];
  fetchedAt: number;
}

const JWKS_CACHE_TTL_MS = 10 * 60 * 1000;
const DEFAULT_CLOCK_SKEW_SEC = 30;
const FETCH_TIMEOUT_MS = 10_000;

const issuerCache = new Map<string, CachedIssuerState>();

const ALG_CONFIG: Record<
  string,
  { hash: string; kty: 'RSA' | 'EC'; isEc: boolean }
> = {
  RS256: { hash: 'RSA-SHA256', kty: 'RSA', isEc: false },
  RS384: { hash: 'RSA-SHA384', kty: 'RSA', isEc: false },
  RS512: { hash: 'RSA-SHA512', kty: 'RSA', isEc: false },
  ES256: { hash: 'SHA256', kty: 'EC', isEc: true },
  ES384: { hash: 'SHA384', kty: 'EC', isEc: true },
  ES512: { hash: 'SHA512', kty: 'EC', isEc: true },
};

export function clearOidcJwksCache(issuer?: string): void {
  if (issuer) {
    issuerCache.delete(stripTrailingSlashes(issuer));
  } else {
    issuerCache.clear();
  }
}

export function stripTrailingSlashes(url: string): string {
  return (url || '').trim().replace(/\/+$/, '');
}

function resolveNetworkUrl(
  targetUrl: string,
  expectedIssuer: string,
  internalUrl?: string,
): string {
  const cleanInternal = stripTrailingSlashes(internalUrl || '');
  if (!cleanInternal) {
    return targetUrl;
  }
  try {
    const parsedTarget = new URL(targetUrl);
    const parsedIssuer = new URL(stripTrailingSlashes(expectedIssuer));
    const parsedInternal = new URL(cleanInternal);
    if (parsedTarget.origin === parsedIssuer.origin) {
      parsedTarget.protocol = parsedInternal.protocol;
      parsedTarget.host = parsedInternal.host;
      return parsedTarget.toString();
    }
  } catch {
    // Mantém targetUrl original se houver URL inválida
  }
  return targetUrl;
}

function decodeBase64UrlJson<T>(segment: string, label: string): T {
  try {
    const json = Buffer.from(segment, 'base64url').toString('utf8');
    return JSON.parse(json) as T;
  } catch {
    throw new Error(`Segmento ${label} do id_token inválido.`);
  }
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init?: RequestInit,
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(init?.headers || {}),
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ao consultar ${url}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

async function getIssuerMetadataAndJwks(
  expectedIssuer: string,
  internalUrl?: string,
  forceRefresh = false,
): Promise<CachedIssuerState> {
  const cleanIssuer = stripTrailingSlashes(expectedIssuer);
  const now = Date.now();
  const cached = issuerCache.get(cleanIssuer);

  if (!forceRefresh && cached && now - cached.fetchedAt < JWKS_CACHE_TTL_MS) {
    return cached;
  }

  const discoveryBase = stripTrailingSlashes(
    resolveNetworkUrl(cleanIssuer, cleanIssuer, internalUrl),
  );
  const discoveryUrl = `${discoveryBase}/.well-known/openid-configuration`;
  const metadata =
    await fetchJsonWithTimeout<OidcDiscoveryMetadata>(discoveryUrl);

  if (!metadata?.jwks_uri) {
    throw new Error('Metadata OIDC não retornou jwks_uri.');
  }

  const jwksFetchUrl = resolveNetworkUrl(
    metadata.jwks_uri,
    cleanIssuer,
    internalUrl,
  );
  const jwksPayload = await fetchJsonWithTimeout<{ keys?: JwkItem[] }>(
    jwksFetchUrl,
  );

  if (!Array.isArray(jwksPayload?.keys) || jwksPayload.keys.length === 0) {
    throw new Error('Endpoint JWKS OIDC não retornou chaves públicas.');
  }

  const state: CachedIssuerState = {
    metadata,
    jwks: jwksPayload.keys,
    fetchedAt: now,
  };
  issuerCache.set(cleanIssuer, state);
  return state;
}

function findMatchingJwk(
  keys: JwkItem[],
  kid: string | undefined,
  expectedKty: 'RSA' | 'EC',
): JwkItem | undefined {
  const signingKeys = keys.filter(
    (k) => (!k.use || k.use === 'sig') && k.kty === expectedKty,
  );
  if (kid) {
    return signingKeys.find((k) => k.kid === kid);
  }
  return signingKeys.length === 1 ? signingKeys[0] : undefined;
}

async function verifyJwtSignatureAndEnvelope<T extends {
  iss?: unknown;
  aud?: unknown;
  exp?: unknown;
  nbf?: unknown;
}>(
  token: string,
  options: VerifyOidcIdTokenOptions,
  label: string,
): Promise<T> {
  const cleanToken = (token || '').trim();
  const parts = cleanToken.split('.');
  if (parts.length !== 3 || parts.some((p) => !p)) {
    throw new Error(`Formato de ${label} OIDC inválido.`);
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson<{
    alg?: string;
    kid?: string;
    typ?: string;
  }>(headerB64, 'header');

  const alg = header.alg || '';
  const algSpec = ALG_CONFIG[alg];
  if (!algSpec) {
    throw new Error(
      `Algoritmo de assinatura OIDC não suportado: ${alg || 'vazio'}.`,
    );
  }

  const payload = decodeBase64UrlJson<T>(payloadB64, 'payload');

  const expectedIssuer = stripTrailingSlashes(options.issuer);
  const tokenIssuer = stripTrailingSlashes(String(payload.iss || ''));
  if (!expectedIssuer || !tokenIssuer || tokenIssuer !== expectedIssuer) {
    throw new Error(
      `Issuer (iss) do ${label} não confere com o provedor configurado.`,
    );
  }

  const expectedAud = (options.clientId || '').trim();
  const tokenAud = payload.aud;
  const audValid =
    typeof tokenAud === 'string'
      ? tokenAud === expectedAud
      : Array.isArray(tokenAud) && tokenAud.includes(expectedAud);
  if (!expectedAud || !audValid) {
    throw new Error(`Audience (aud) do ${label} não pertence ao Nexus.`);
  }

  const skew = options.clockSkewSeconds ?? DEFAULT_CLOCK_SKEW_SEC;
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || nowSec - skew > payload.exp) {
    throw new Error(`${label} OIDC expirado.`);
  }
  if (typeof payload.nbf === 'number' && nowSec + skew < payload.nbf) {
    throw new Error(`${label} OIDC ainda não está válido (nbf).`);
  }

  let state = await getIssuerMetadataAndJwks(
    expectedIssuer,
    options.internalUrl,
    false,
  );
  let jwk = findMatchingJwk(state.jwks, header.kid, algSpec.kty);

  if (!jwk) {
    state = await getIssuerMetadataAndJwks(
      expectedIssuer,
      options.internalUrl,
      true,
    );
    jwk = findMatchingJwk(state.jwks, header.kid, algSpec.kty);
  }

  if (!jwk) {
    throw new Error(
      'Chave pública correspondente (kid) não encontrada no JWKS.',
    );
  }

  const publicKey = crypto.createPublicKey({
    key: jwk as crypto.JsonWebKey,
    format: 'jwk',
  });
  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
  const signature = Buffer.from(signatureB64, 'base64url');

  const isSignatureValid = algSpec.isEc
    ? crypto.verify(
        algSpec.hash,
        signingInput,
        { key: publicKey, dsaEncoding: 'ieee-p1363' },
        signature,
      )
    : crypto.verify(algSpec.hash, signingInput, publicKey, signature);

  if (!isSignatureValid) {
    throw new Error(`Assinatura criptográfica do ${label} OIDC inválida.`);
  }

  return payload;
}

/**
 * Valida criptograficamente um id_token OIDC contra o endpoint JWKS do provedor,
 * conferindo algoritmo assimétrico, assinatura, issuer, audience e janela temporal.
 */
export async function verifyOidcIdToken(
  idToken: string,
  options: VerifyOidcIdTokenOptions,
): Promise<OidcIdTokenClaims> {
  const payload = await verifyJwtSignatureAndEnvelope<OidcIdTokenClaims>(
    idToken,
    options,
    'id_token',
  );

  if (typeof payload.sub !== 'string' || !payload.sub.trim()) {
    throw new Error('Subject (sub) ausente no id_token.');
  }

  return payload;
}

const BACKCHANNEL_LOGOUT_EVENT =
  'http://schemas.openid.net/event/backchannel-logout';

/**
 * Valida um logout_token OIDC Back-Channel Logout 1.0 contra o JWKS do provedor.
 */
export async function verifyOidcLogoutToken(
  logoutToken: string,
  options: VerifyOidcIdTokenOptions,
): Promise<OidcLogoutTokenClaims> {
  const payload = await verifyJwtSignatureAndEnvelope<OidcLogoutTokenClaims>(
    logoutToken,
    options,
    'logout_token',
  );

  if (payload.nonce !== undefined) {
    throw new Error('logout_token OIDC não pode conter claim nonce.');
  }

  const events = payload.events;
  if (
    !events ||
    typeof events !== 'object' ||
    Array.isArray(events) ||
    !events[BACKCHANNEL_LOGOUT_EVENT] ||
    typeof events[BACKCHANNEL_LOGOUT_EVENT] !== 'object'
  ) {
    throw new Error('Claim events inválida para backchannel-logout.');
  }

  const hasSub = typeof payload.sub === 'string' && Boolean(payload.sub.trim());
  const hasSid = typeof payload.sid === 'string' && Boolean(payload.sid.trim());
  if (!hasSub && !hasSid) {
    throw new Error('logout_token OIDC deve conter sub ou sid.');
  }

  return payload;
}

/**
 * Busca atributos complementares no endpoint UserInfo do provedor OIDC quando omitidos do id_token.
 */
export async function fetchOidcUserInfo(
  issuer: string,
  accessToken: string,
  internalUrl?: string,
): Promise<Partial<OidcIdTokenClaims>> {
  const cleanAccessToken = (accessToken || '').trim();
  if (!cleanAccessToken) return {};

  const cleanIssuer = stripTrailingSlashes(issuer);
  const state = await getIssuerMetadataAndJwks(cleanIssuer, internalUrl, false);
  if (!state.metadata.userinfo_endpoint) {
    return {};
  }

  const userInfoUrl = resolveNetworkUrl(
    state.metadata.userinfo_endpoint,
    cleanIssuer,
    internalUrl,
  );

  return fetchJsonWithTimeout<Partial<OidcIdTokenClaims>>(userInfoUrl, {
    headers: {
      Authorization: `Bearer ${cleanAccessToken}`,
    },
  });
}
