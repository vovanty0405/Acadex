import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  REDIS_URL: z.string().min(1, 'REDIS_URL is required'),
  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 chars'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 chars'),
  JWT_ACCESS_EXPIRES_SECONDS: z.coerce.number().int().positive().default(3600),
  JWT_REFRESH_EXPIRES_SECONDS: z.coerce.number().int().positive().default(604800),
  GEMINI_API_KEY: z.string().default(''),
  GEMINI_CHAT_MODEL: z.string().default('gemini-3.5-flash-lite'),
  GEMINI_EMBEDDING_MODEL: z.string().default('gemini-embedding-001'),
  GEMINI_EMBEDDING_FALLBACK_MODEL: z.string().default('gemini-embedding-2'),
  EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(768),
  UPLOAD_DIR: z.string().min(1).default('./storage/uploads'),
  MAX_UPLOAD_FILE_SIZE_MB: z.coerce.number().int().positive().max(200).default(50),
  INGESTION_CONCURRENCY: z.coerce.number().int().positive().max(20).default(2),
  INGESTION_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
  INGESTION_RATE_LIMIT_DURATION_MS: z.coerce.number().int().positive().default(60000),
  EMBEDDING_BATCH_SIZE: z.coerce.number().int().positive().max(100).default(16),
  EMBEDDING_MIN_DELAY_MS: z.coerce.number().int().min(0).default(1200),
  EMBEDDING_MAX_RETRIES: z.coerce.number().int().min(0).max(10).default(5),
  RERANKER_PROVIDER: z.enum(['jina', 'cohere', 'none']).default('jina'),
  JINA_API_KEY: z.string().default(''),
  JINA_RERANK_MODEL: z.string().default('jina-reranker-v2-base-multilingual'),
  COHERE_API_KEY: z.string().default(''),
  COHERE_RERANK_MODEL: z.string().default('rerank-multilingual-v3.0'),
  RERANKER_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(5000),
  HYBRID_RRF_K: z.coerce.number().int().min(1).max(200).default(60),
  HYBRID_CANDIDATE_LIMIT: z.coerce.number().int().min(5).max(100).default(30),
  HYBRID_RERANK_CANDIDATES: z.coerce.number().int().min(5).max(50).default(20),
  SEMANTIC_CACHE_TTL_SECONDS: z.coerce.number().int().min(10).max(86400).default(3600),
  SEMANTIC_CACHE_THRESHOLD: z.coerce.number().min(0.5).max(1).default(0.95),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type EnvConfig = z.infer<typeof envSchema>;

function loadEnv(): EnvConfig {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${formatted}`);
  }
  return parsed.data;
}

export const env: EnvConfig = loadEnv();
