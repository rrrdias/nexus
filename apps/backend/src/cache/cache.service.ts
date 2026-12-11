import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import Redis from 'ioredis';

interface MemoryCacheEntry {
  value: string;
  expiresAt: number | null;
}

@Injectable()
export class CacheService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CacheService.name);
  private redisClient: Redis | null = null;
  private readonly memoryCache = new Map<string, MemoryCacheEntry>();
  private readonly maxMemoryItems = 500;
  private isRedisAvailable = false;

  onModuleInit() {
    const host = process.env.REDIS_HOST || 'localhost';
    const port = parseInt(process.env.REDIS_PORT || '6379', 10);
    const password = process.env.REDIS_PASSWORD || undefined;

    try {
      this.redisClient = new Redis({
        host,
        port,
        password,
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        connectTimeout: 2000,
        retryStrategy: (times) => {
          if (times > 3) {
            return null; // Stop retrying if Redis is down
          }
          return Math.min(times * 500, 2000);
        },
      });

      this.redisClient.on('connect', () => {
        this.isRedisAvailable = true;
        this.logger.log(`Conectado ao Redis em ${host}:${port} com sucesso.`);
      });

      this.redisClient.on('error', (err) => {
        if (this.isRedisAvailable) {
          this.logger.warn(
            `Perda de conexão com Redis (${err.message}). Utilizando fallback em memória.`,
          );
        }
        this.isRedisAvailable = false;
      });

      // Tentativa inicial não bloqueante de conexão
      this.redisClient.connect().catch((err) => {
        this.isRedisAvailable = false;
        this.logger.log(
          `Redis não disponível (${err.message}). Operando em modo de cache local em memória.`,
        );
      });
    } catch (err: any) {
      this.isRedisAvailable = false;
      this.logger.log(
        `Inicializando CacheService com fallback em memória: ${err.message}`,
      );
    }
  }

  async onModuleDestroy() {
    if (this.redisClient) {
      try {
        await this.redisClient.quit();
      } catch {
        // Ignora erros no shutdown
      }
    }
  }

  isRedisActive(): boolean {
    return this.isRedisAvailable && this.redisClient?.status === 'ready';
  }

  async get<T>(key: string): Promise<T | null> {
    if (this.isRedisActive() && this.redisClient) {
      try {
        const raw = await this.redisClient.get(key);
        if (!raw) return null;
        return JSON.parse(raw) as T;
      } catch (err: any) {
        this.logger.warn(
          `Erro ao ler chave "${key}" do Redis: ${err.message}. Verificando cache local.`,
        );
      }
    }

    // Fallback em memória
    const entry = this.memoryCache.get(key);
    if (!entry) return null;

    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.memoryCache.delete(key);
      return null;
    }

    // Atualiza a posição no LRU em caso de hit
    this.memoryCache.delete(key);
    this.memoryCache.set(key, entry);

    try {
      return JSON.parse(entry.value) as T;
    } catch {
      return null;
    }
  }

  async set(key: string, value: any, ttlSeconds?: number): Promise<void> {
    const stringified = JSON.stringify(value);

    if (this.isRedisActive() && this.redisClient) {
      try {
        if (ttlSeconds && ttlSeconds > 0) {
          await this.redisClient.set(key, stringified, 'EX', ttlSeconds);
        } else {
          await this.redisClient.set(key, stringified);
        }
        return;
      } catch (err: any) {
        this.logger.warn(
          `Erro ao gravar chave "${key}" no Redis: ${err.message}. Gravando no cache local.`,
        );
      }
    }

    // Fallback em memória com controle de limite estrito LRU
    const expiresAt =
      ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null;

    if (this.memoryCache.has(key)) {
      this.memoryCache.delete(key);
    } else if (this.memoryCache.size >= this.maxMemoryItems) {
      // 1. Limpa entradas expiradas primeiro
      const now = Date.now();
      for (const [k, v] of this.memoryCache.entries()) {
        if (v.expiresAt && now > v.expiresAt) {
          this.memoryCache.delete(k);
        }
      }

      // 2. Despeja o item menos recentemente usado se ainda no limite
      while (this.memoryCache.size >= this.maxMemoryItems) {
        const oldestKey = this.memoryCache.keys().next().value;
        if (oldestKey) {
          this.memoryCache.delete(oldestKey);
        } else {
          break;
        }
      }
    }

    this.memoryCache.set(key, { value: stringified, expiresAt });
  }

  async del(keyOrKeys: string | string[]): Promise<void> {
    const keys = Array.isArray(keyOrKeys) ? keyOrKeys : [keyOrKeys];
    if (keys.length === 0) return;

    if (this.isRedisActive() && this.redisClient) {
      try {
        await this.redisClient.del(...keys);
      } catch (err: any) {
        this.logger.warn(`Erro ao deletar chaves do Redis: ${err.message}`);
      }
    }

    keys.forEach((k) => this.memoryCache.delete(k));
  }

  async delByPattern(pattern: string): Promise<void> {
    if (this.isRedisActive() && this.redisClient) {
      try {
        let cursor = '0';
        do {
          const [nextCursor, keys] = await this.redisClient.scan(
            cursor,
            'MATCH',
            pattern,
            'COUNT',
            200,
          );
          cursor = nextCursor;
          if (keys.length > 0) {
            await this.redisClient.del(...keys);
          }
        } while (cursor !== '0');
      } catch (err: any) {
        this.logger.warn(
          `Erro ao deletar padrão "${pattern}" no Redis: ${err.message}`,
        );
      }
    }

    // Fallback em memória usando Regex
    const regexPattern = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
    for (const key of this.memoryCache.keys()) {
      if (regexPattern.test(key)) {
        this.memoryCache.delete(key);
      }
    }
  }

  async acquireLock(lockKey: string, ttlSeconds: number): Promise<boolean> {
    if (this.isRedisActive() && this.redisClient) {
      try {
        const result = await this.redisClient.set(
          lockKey,
          '1',
          'EX',
          ttlSeconds,
          'NX',
        );
        return result === 'OK';
      } catch (err: any) {
        this.logger.warn(
          `Erro ao adquirir lock "${lockKey}" no Redis: ${err.message}`,
        );
      }
    }

    const existing = this.memoryCache.get(lockKey);
    const now = Date.now();
    if (existing && (!existing.expiresAt || existing.expiresAt > now)) {
      return false;
    }

    this.memoryCache.set(lockKey, {
      value: '1',
      expiresAt: ttlSeconds > 0 ? now + ttlSeconds * 1000 : null,
    });
    return true;
  }

  async releaseLock(lockKey: string): Promise<void> {
    await this.del(lockKey);
  }

  async wrap<T>(
    key: string,
    fn: () => Promise<T>,
    ttlSeconds = 300,
  ): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null && cached !== undefined) {
      return cached;
    }

    const fresh = await fn();
    if (fresh !== undefined) {
      await this.set(key, fresh, ttlSeconds);
    }

    return fresh;
  }

  getMemoryCacheSize(): number {
    return this.memoryCache.size;
  }
}
