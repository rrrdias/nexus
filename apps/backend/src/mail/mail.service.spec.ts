import { MailService } from './mail.service';

describe('MailService (Security: originUrl validation & TLS)', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('should ignore malicious non-allowlisted originUrl and fallback to configured appUrl', () => {
    process.env.APP_URL = 'http://localhost:3002';
    process.env.CORS_ALLOWED_ORIGINS = 'https://nexus.aee.edu.br';
    const service = new MailService();

    const url = (service as any).resolvePublicBaseUrl(
      'https://evil.attacker.com',
    );
    expect(url).toBe('http://localhost:3002/nexus');
  });

  it('should accept an originUrl explicitly included in allowed CORS origins when APP_URL is localhost', () => {
    process.env.APP_URL = 'http://localhost:3002';
    process.env.CORS_ALLOWED_ORIGINS = 'https://nexus.aee.edu.br';
    const service = new MailService();

    const url = (service as any).resolvePublicBaseUrl(
      'https://nexus.aee.edu.br/some-path?foo=bar',
    );
    expect(url).toBe('https://nexus.aee.edu.br/nexus');
  });

  it('should ignore javascript: or invalid URL schemes in originUrl', () => {
    process.env.APP_URL = 'http://localhost:3002';
    process.env.CORS_ALLOWED_ORIGINS = 'https://nexus.aee.edu.br';
    const service = new MailService();

    const url = (service as any).resolvePublicBaseUrl('javascript:alert(1)');
    expect(url).toBe('http://localhost:3002/nexus');
  });
});
