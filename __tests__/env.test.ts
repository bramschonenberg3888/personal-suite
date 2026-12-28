import { describe, it, expect } from 'vitest';
import { z } from 'zod';

/**
 * Since the env.ts file executes validation at import time and uses process.env,
 * we test the Zod schemas directly to validate the schema logic without
 * triggering side effects from the actual env module.
 */
describe('Environment Variable Validation Schemas', () => {
  describe('DATABASE_URL schema', () => {
    const schema = z.url();

    it('should accept valid PostgreSQL URL', () => {
      const url = 'postgresql://user:password@localhost:5432/database';
      expect(schema.parse(url)).toBe(url);
    });

    it('should accept valid MySQL URL', () => {
      const url = 'mysql://user:password@localhost:3306/database';
      expect(schema.parse(url)).toBe(url);
    });

    it('should accept valid SQLite URL', () => {
      const url = 'file:./dev.db';
      expect(schema.parse(url)).toBe(url);
    });

    it('should accept URL with query parameters', () => {
      const url = 'postgresql://user:password@localhost:5432/db?schema=public&sslmode=require';
      expect(schema.parse(url)).toBe(url);
    });

    it('should reject invalid URL format', () => {
      expect(() => schema.parse('not-a-url')).toThrow();
    });

    it('should reject empty string', () => {
      expect(() => schema.parse('')).toThrow();
    });

    it('should reject non-string values', () => {
      expect(() => schema.parse(123)).toThrow();
      expect(() => schema.parse(null)).toThrow();
      expect(() => schema.parse(undefined)).toThrow();
    });
  });

  describe('DIRECT_DATABASE_URL schema', () => {
    const schema = z.url().optional();

    it('should accept a valid URL', () => {
      const url = 'postgresql://user:password@db.example.com:5432/database?sslmode=require';
      expect(schema.parse(url)).toBe(url);
    });

    it('should be optional', () => {
      expect(schema.parse(undefined)).toBeUndefined();
    });

    it('should reject an invalid URL', () => {
      expect(() => schema.parse('not-a-url')).toThrow();
    });
  });

  describe('NODE_ENV schema', () => {
    const schema = z.enum(['development', 'test', 'production']).default('development');

    it("should accept 'development'", () => {
      expect(schema.parse('development')).toBe('development');
    });

    it("should accept 'test'", () => {
      expect(schema.parse('test')).toBe('test');
    });

    it("should accept 'production'", () => {
      expect(schema.parse('production')).toBe('production');
    });

    it("should default to 'development' when undefined", () => {
      expect(schema.parse(undefined)).toBe('development');
    });

    it('should reject invalid environment values', () => {
      expect(() => schema.parse('staging')).toThrow();
      expect(() => schema.parse('dev')).toThrow();
      expect(() => schema.parse('prod')).toThrow();
      expect(() => schema.parse('')).toThrow();
    });

    it('should be case-sensitive', () => {
      expect(() => schema.parse('Development')).toThrow();
      expect(() => schema.parse('PRODUCTION')).toThrow();
      expect(() => schema.parse('TEST')).toThrow();
    });
  });

  describe('emptyStringAsUndefined behavior', () => {
    /**
     * This tests the concept of treating empty strings as undefined,
     * which is what the env.ts configuration does.
     */
    const createSchemaWithEmptyAsUndefined = () => {
      return z.preprocess((val) => (val === '' ? undefined : val), z.url().optional());
    };

    it('should treat empty string as undefined', () => {
      const schema = createSchemaWithEmptyAsUndefined();
      expect(schema.parse('')).toBeUndefined();
    });

    it('should still accept valid URLs', () => {
      const schema = createSchemaWithEmptyAsUndefined();
      expect(schema.parse('https://example.com')).toBe('https://example.com');
    });

    it('should still accept undefined', () => {
      const schema = createSchemaWithEmptyAsUndefined();
      expect(schema.parse(undefined)).toBeUndefined();
    });
  });

  describe('complete server schema validation', () => {
    const serverSchema = z.object({
      DATABASE_URL: z.url(),
      NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    });

    it('should accept complete valid configuration', () => {
      const config = {
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        NODE_ENV: 'production' as const,
      };

      const result = serverSchema.parse(config);
      expect(result).toEqual(config);
    });

    it('should accept minimal valid configuration', () => {
      const config = {
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
      };

      const result = serverSchema.parse(config);
      expect(result.DATABASE_URL).toBe(config.DATABASE_URL);
      expect(result.NODE_ENV).toBe('development'); // default
    });

    it('should reject missing DATABASE_URL', () => {
      const config = {
        NODE_ENV: 'production',
      };

      expect(() => serverSchema.parse(config)).toThrow();
    });

    it('should reject invalid DATABASE_URL', () => {
      const config = {
        DATABASE_URL: 'not-a-valid-url',
      };

      expect(() => serverSchema.parse(config)).toThrow();
    });

    it('should reject invalid NODE_ENV', () => {
      const config = {
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
        NODE_ENV: 'invalid',
      };

      expect(() => serverSchema.parse(config)).toThrow();
    });
  });

  describe('client schema validation', () => {
    // The client schema is currently empty, but we test the structure
    const clientSchema = z.object({
      // NEXT_PUBLIC_CLIENTVAR: z.string(),
    });

    it('should accept empty object for empty client schema', () => {
      expect(clientSchema.parse({})).toEqual({});
    });
  });

  describe('SKIP_ENV_VALIDATION behavior', () => {
    it('should correctly evaluate truthy values', () => {
      // Testing the !!process.env.SKIP_ENV_VALIDATION logic
      const undefinedVal: string | undefined = undefined;
      const emptyStr = '';
      const trueStr = 'true';
      const oneStr = '1';
      const falseStr = 'false'; // Note: "false" string is truthy!
      const zeroStr = '0'; // Note: "0" string is truthy!

      expect(!!undefinedVal).toBe(false);
      expect(!!emptyStr).toBe(false);
      expect(!!trueStr).toBe(true);
      expect(!!oneStr).toBe(true);
      expect(!!falseStr).toBe(true);
      expect(!!zeroStr).toBe(true);
    });
  });

  describe('validation error messages', () => {
    it('should provide meaningful error for invalid DATABASE_URL', () => {
      const schema = z.url();
      try {
        schema.parse('invalid');
        expect.fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(z.ZodError);
        if (error instanceof z.ZodError) {
          // Zod's URL error message (case-insensitive)
          expect(error.issues[0].message.toLowerCase()).toContain('invalid url');
        }
      }
    });

    it('should provide meaningful error for invalid NODE_ENV', () => {
      const schema = z.enum(['development', 'test', 'production']);
      try {
        schema.parse('invalid');
        expect.fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(z.ZodError);
        if (error instanceof z.ZodError) {
          // Zod's enum error message mentions "Invalid" and the expected values
          expect(error.issues[0].message.toLowerCase()).toContain('invalid');
        }
      }
    });
  });
});
