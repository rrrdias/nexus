import * as crypto from 'crypto';
import { clearOidcJwksCache, verifyOidcIdToken } from './oidc-jwks.util';

function signRs256Jwt(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  privateKey: crypto.KeyObject,
): string {
  const headerB64 = Buffer.from(JSON.stringify(header)).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
  const signature = crypto
    .sign('RSA-SHA256', signingInput, privateKey)
    .toString('base64url');
  return `${headerB64}.${payloadB64}.${signature}`;
}

describe('oidc-jwks.util', () => {
  const originalFetch = global.fetch;
  const issuer = 'http://localhost:9000/application/o/nexus/';
  const clientId = 'nexus-client-id';

  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const jwk = {
    ...(publicKey.export({ format: 'jwk' }) as Record<string, unknown>),
    kid: 'test-key-1',
    use: 'sig',
    alg: 'RS256',
  };

  beforeEach(() => {
    clearOidcJwksCache();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  function mockOidcFetch(keys: Record<string, unknown>[] = [jwk]) {
    const fetchMock = jest.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.endsWith('/.well-known/openid-configuration')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            issuer,
            jwks_uri: 'http://localhost:9000/application/o/nexus/jwks/',
            userinfo_endpoint: 'http://localhost:9000/application/o/userinfo/',
          }),
        } as any;
      }
      if (url.endsWith('/jwks/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ keys }),
        } as any;
      }
      return { ok: false, status: 404, json: async () => ({}) } as any;
    });
    global.fetch = fetchMock as any;
    return fetchMock;
  }

  it('should verify valid RS256 token and cache discovery/JWKS across subsequent calls', async () => {
    const fetchMock = mockOidcFetch();
    const nowSec = Math.floor(Date.now() / 1000);
    const token = signRs256Jwt(
      { alg: 'RS256', kid: 'test-key-1', typ: 'JWT' },
      {
        iss: issuer,
        aud: clientId,
        sub: 'authentik-sub-123',
        email: 'usuario@aee.edu.br',
        name: 'Usuário Teste',
        exp: nowSec + 300,
        iat: nowSec,
      },
      privateKey,
    );

    const claims1 = await verifyOidcIdToken(token, { issuer, clientId });
    const claims2 = await verifyOidcIdToken(token, { issuer, clientId });

    expect(claims1.sub).toBe('authentik-sub-123');
    expect(claims2.email).toBe('usuario@aee.edu.br');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('should accept issuer regardless of trailing slash', async () => {
    mockOidcFetch();
    const nowSec = Math.floor(Date.now() / 1000);
    const token = signRs256Jwt(
      { alg: 'RS256', kid: 'test-key-1', typ: 'JWT' },
      {
        iss: 'http://localhost:9000/application/o/nexus',
        aud: [clientId, 'other-aud'],
        sub: 'sub-slash',
        email: 'slash@aee.edu.br',
        exp: nowSec + 300,
      },
      privateKey,
    );

    const claims = await verifyOidcIdToken(token, { issuer, clientId });
    expect(claims.sub).toBe('sub-slash');
  });

  it('should reject expired tokens, mismatched audience, and insecure algorithms (HS256 / none)', async () => {
    const fetchMock = mockOidcFetch();
    const nowSec = Math.floor(Date.now() / 1000);

    const expiredToken = signRs256Jwt(
      { alg: 'RS256', kid: 'test-key-1' },
      {
        iss: issuer,
        aud: clientId,
        sub: 'sub-exp',
        exp: nowSec - 120,
      },
      privateKey,
    );
    await expect(
      verifyOidcIdToken(expiredToken, { issuer, clientId }),
    ).rejects.toThrow('expirado');

    const wrongAudToken = signRs256Jwt(
      { alg: 'RS256', kid: 'test-key-1' },
      {
        iss: issuer,
        aud: 'wrong-client',
        sub: 'sub-aud',
        exp: nowSec + 300,
      },
      privateKey,
    );
    await expect(
      verifyOidcIdToken(wrongAudToken, { issuer, clientId }),
    ).rejects.toThrow('Audience');

    const noneHeader = Buffer.from(JSON.stringify({ alg: 'none' })).toString(
      'base64url',
    );
    const hsHeader = Buffer.from(JSON.stringify({ alg: 'HS256' })).toString(
      'base64url',
    );
    const body = Buffer.from(
      JSON.stringify({
        iss: issuer,
        aud: clientId,
        sub: 'x',
        exp: nowSec + 300,
      }),
    ).toString('base64url');

    await expect(
      verifyOidcIdToken(`${noneHeader}.${body}.sig`, { issuer, clientId }),
    ).rejects.toThrow('não suportado');
    await expect(
      verifyOidcIdToken(`${hsHeader}.${body}.sig`, { issuer, clientId }),
    ).rejects.toThrow('não suportado');

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('should reject invalid signature or missing kid', async () => {
    mockOidcFetch();
    const nowSec = Math.floor(Date.now() / 1000);
    const { privateKey: otherPrivateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
    });

    const forgedToken = signRs256Jwt(
      { alg: 'RS256', kid: 'test-key-1' },
      {
        iss: issuer,
        aud: clientId,
        sub: 'sub-forged',
        exp: nowSec + 300,
      },
      otherPrivateKey,
    );
    await expect(
      verifyOidcIdToken(forgedToken, { issuer, clientId }),
    ).rejects.toThrow('Assinatura criptográfica');

    const unknownKidToken = signRs256Jwt(
      { alg: 'RS256', kid: 'unknown-kid' },
      {
        iss: issuer,
        aud: clientId,
        sub: 'sub-kid',
        exp: nowSec + 300,
      },
      privateKey,
    );
    await expect(
      verifyOidcIdToken(unknownKidToken, { issuer, clientId }),
    ).rejects.toThrow('kid');
  });
});
