/**
 * Test HTTP client — lightweight wrapper around fetch with assertions.
 */

const BASE = process.env.TEST_BASE_URL || 'http://localhost:3001';

export class TestError extends Error {
  constructor(
    message: string,
    public readonly context: Record<string, unknown> = {}
  ) {
    super(message);
    this.name = 'TestError';
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  body?: unknown;
  headers?: Record<string, string>;
  expectStatus?: number | number[];
  timeoutMs?: number;
}

export async function request<T = unknown>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const {
    method = 'GET',
    body,
    headers = {},
    expectStatus = [200, 201, 202, 204],
    timeoutMs = 30_000,
  } = options;

  const expected = Array.isArray(expectStatus) ? expectStatus : [expectStatus];
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const text = await res.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }

    if (!expected.includes(res.status)) {
      throw new TestError(
        `${method} ${path} → ${res.status} (expected ${expected.join('/')})`,
        { body: parsed }
      );
    }

    return parsed as T;
  } catch (err) {
    if (err instanceof TestError) throw err;
    if ((err as Error).name === 'AbortError') {
      throw new TestError(`${method} ${path} timed out after ${timeoutMs}ms`);
    }
    throw new TestError(`${method} ${path} failed: ${(err as Error).message}`);
  } finally {
    clearTimeout(timeoutId);
  }
}

export function assert(condition: unknown, message: string, context: Record<string, unknown> = {}): asserts condition {
  if (!condition) throw new TestError(`Assertion failed: ${message}`, context);
}

export function assertEqual<T>(actual: T, expected: T, label: string): void {
  if (actual !== expected) {
    throw new TestError(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

export function assertContains(haystack: string, needle: string, label: string): void {
  if (typeof haystack !== 'string' || !haystack.includes(needle)) {
    throw new TestError(`${label}: expected to contain "${needle}"`, { haystack });
  }
}

export function assertShape(
  obj: unknown,
  shape: Record<string, 'string' | 'number' | 'boolean' | 'array' | 'object'>,
  label: string
): void {
  if (!obj || typeof obj !== 'object') {
    throw new TestError(`${label}: expected object`, { received: obj });
  }
  const o = obj as Record<string, unknown>;

  for (const [key, expectedType] of Object.entries(shape)) {
    const actual = o[key];
    if (actual === undefined || actual === null) {
      throw new TestError(`${label}: missing key "${key}"`, { received: o });
    }
    if (expectedType === 'array' && !Array.isArray(actual)) {
      throw new TestError(`${label}: "${key}" expected array, got ${typeof actual}`);
    }
    if (expectedType !== 'array' && typeof actual !== expectedType) {
      throw new TestError(`${label}: "${key}" expected ${expectedType}, got ${typeof actual}`);
    }
  }
}

export async function waitFor<T>(
  fn: () => Promise<T | null>,
  options: { timeoutMs?: number; intervalMs?: number; label?: string } = {}
): Promise<T> {
  const { timeoutMs = 30_000, intervalMs = 500, label = 'condition' } = options;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const result = await fn();
    if (result !== null && result !== undefined) return result;
    await new Promise(r => setTimeout(r, intervalMs));
  }

  throw new TestError(`Timed out waiting for ${label} (${timeoutMs}ms)`);
}
