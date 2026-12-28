import { createEnv } from '@t3-oss/env-nextjs';
import { z } from 'zod';

// Auth vars must be set for production builds; dev and tests may run without them.
const requiredInProduction = <T extends z.ZodType>(schema: T) =>
  process.env.NODE_ENV === 'production' ? schema : schema.optional();

export const env = createEnv({
  /**
   * Specify your server-side environment variables schema here. This way you can ensure the app
   * isn't built with invalid env vars.
   */
  server: {
    DATABASE_URL: z.url(),
    // Direct (non-pooled) URL used only by prisma migrate; falls back to DATABASE_URL.
    DIRECT_DATABASE_URL: z.url().optional(),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    NOTION_API_KEY: z.string().min(1).optional(),
    ANTHROPIC_API_KEY: z.string().min(1).optional(),
    BETTER_AUTH_SECRET: requiredInProduction(z.string().min(32)),
    BETTER_AUTH_URL: requiredInProduction(z.url()),
    AUTH_GOOGLE_ID: requiredInProduction(z.string().min(1)),
    AUTH_GOOGLE_SECRET: requiredInProduction(z.string().min(1)),
    AUTH_ALLOWED_EMAIL: requiredInProduction(z.email()),
  },

  /**
   * Specify your client-side environment variables schema here. This makes it so that your
   * client-side env vars get stripped out.
   */
  client: {
    // NEXT_PUBLIC_CLIENTVAR: z.string(),
  },

  /**
   * You can't destruct `process.env` as a regular object in the Next.js edge runtimes (e.g.
   * middlewares) or client-side so we need to destruct manually.
   */
  runtimeEnv: {
    DATABASE_URL: process.env.DATABASE_URL,
    DIRECT_DATABASE_URL: process.env.DIRECT_DATABASE_URL,
    NODE_ENV: process.env.NODE_ENV,
    NOTION_API_KEY: process.env.NOTION_API_KEY,
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    AUTH_GOOGLE_ID: process.env.AUTH_GOOGLE_ID,
    AUTH_GOOGLE_SECRET: process.env.AUTH_GOOGLE_SECRET,
    AUTH_ALLOWED_EMAIL: process.env.AUTH_ALLOWED_EMAIL,
  },
  /**
   * Run `build` or `dev` with `SKIP_ENV_VALIDATION` to skip env validation. This is especially
   * useful for Docker builds.
   */
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
  /**
   * Makes it so that empty strings are treated as undefined. `SOME_VAR: z.string()` and
   * `SOME_VAR=''` will throw an error.
   */
  emptyStringAsUndefined: true,
});
