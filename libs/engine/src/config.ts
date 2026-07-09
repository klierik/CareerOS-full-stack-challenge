import { z } from "zod";

export interface AppConfig {
  databaseUrl: string;
  publicUrl: string;
  trustProxy: boolean;
  rateLimit: { capacity: number; windowMs: number; globalCapacity: number };
  code: { alphabet?: string; length: number };
  maxUrlLength: number;
}

/** Only the literal string "true" (any case) is truthy; everything else, including "false", is false. */
const booleanFlag = z
  .string()
  .optional()
  .transform((val) => (val ?? "").toLowerCase() === "true");

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PUBLIC_URL: z.string().min(1),
  TRUST_PROXY: booleanFlag,
  RATE_LIMIT_CAPACITY: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_GLOBAL_CAPACITY: z.coerce.number().int().positive().default(60),
  CODE_LENGTH: z.coerce.number().int().min(4).max(32).default(7),
  MAX_URL_LENGTH: z.coerce.number().int().positive().default(2048),
});

export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const parsed = schema.parse(env);
  return {
    databaseUrl: parsed.DATABASE_URL,
    publicUrl: parsed.PUBLIC_URL,
    trustProxy: parsed.TRUST_PROXY,
    rateLimit: {
      capacity: parsed.RATE_LIMIT_CAPACITY,
      windowMs: parsed.RATE_LIMIT_WINDOW_MS,
      globalCapacity: parsed.RATE_LIMIT_GLOBAL_CAPACITY,
    },
    code: { length: parsed.CODE_LENGTH },
    maxUrlLength: parsed.MAX_URL_LENGTH,
  };
}
