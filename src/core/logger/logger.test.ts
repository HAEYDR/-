import test from 'node:test';
import assert from 'node:assert/strict';
import { StructuredLogger, sanitizeContext } from './logger';

test('sanitizeContext redacts sensitive fields recursively', () => {
  const sanitized = sanitizeContext({
    email: 'owner@gym.iq',
    password: 'super-secret-password',
    nested: {
      apiKey: 'abc-123',
      authorization: 'Bearer xyz',
      safeFlag: true,
    },
  });

  assert.deepEqual(sanitized, {
    email: 'owner@gym.iq',
    password: '[REDACTED]',
    nested: {
      apiKey: '[REDACTED]',
      authorization: '[REDACTED]',
      safeFlag: true,
    },
  });
});

test('StructuredLogger respects minLevel and maxEntries ring buffer', () => {
  const observed: string[] = [];
  const logger = new StructuredLogger({
    minLevel: 'warn',
    maxEntries: 2,
    sink: (entry) => observed.push(entry.message),
  });

  logger.info('app', 'ignored info');
  logger.warn('app', 'first warning');
  logger.error('app', 'second error');
  logger.error('app', 'third error');

  assert.deepEqual(observed, ['first warning', 'second error', 'third error']);
  const stored = logger.getEntries();
  assert.equal(stored.length, 2);
  assert.equal(stored[0].message, 'second error');
  assert.equal(stored[1].message, 'third error');
});
