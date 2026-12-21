import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isBackendApiConfigured,
  isFirebasePublicConfigComplete,
  parsePublicEnv,
} from './env';

test('parsePublicEnv defaults safely when environment is empty', () => {
  const env = parsePublicEnv({});
  assert.equal(env.appEnv, 'development');
  assert.equal(env.apiBaseUrl, null);
  assert.equal(isBackendApiConfigured(env), false);
  assert.equal(isFirebasePublicConfigComplete(env), false);
});

test('parsePublicEnv detects configured Firebase and API endpoints', () => {
  const env = parsePublicEnv({
    VITE_APP_ENV: 'production',
    VITE_API_BASE_URL: 'https://api.gymiraq.iq',
    VITE_FIREBASE_API_KEY: 'public-web-key',
    VITE_FIREBASE_AUTH_DOMAIN: 'gym-iraq.firebaseapp.com',
    VITE_FIREBASE_PROJECT_ID: 'gym-iraq',
    VITE_FIREBASE_APP_ID: '1:123:web:abc',
  });

  assert.equal(env.appEnv, 'production');
  assert.equal(isBackendApiConfigured(env), true);
  assert.equal(isFirebasePublicConfigComplete(env), true);
});
