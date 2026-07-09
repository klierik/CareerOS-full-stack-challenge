import { z } from "zod";

export interface AppConfig {
  databaseUrl: string;
  publicUrl: string;
  rateLimit: { capacity: number; windowMs: number };
  code: { alphabet?: string; length: number };
  maxUrlLength: number;
}

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PUBLIC_URL: z.string().min(1),
  RATE_LIMIT_CAPACITY: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  CODE_LENGTH: z.coerce.number().int().min(4).max(32).default(7),
  MAX_URL_LENGTH: z.coerce.number().int().positive().default(2048),
});

export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const parsed = schema.parse(env);
  return {
    databaseUrl: parsed.DATABASE_URL,
    publicUrl: parsed.PUBLIC_URL,
    rateLimit: { capacity: parsed.RATE_LIMIT_CAPACITY, windowMs: parsed.RATE_LIMIT_WINDOW_MS },
    code: { length: parsed.CODE_LENGTH },
    maxUrlLength: parsed.MAX_URL_LENGTH,
  };
}
