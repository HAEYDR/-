import test from 'node:test';
import assert from 'node:assert/strict';
import { clearSessionArtifacts, SESSION_STORAGE_PREFIX, STORAGE_KEYS } from './storage';

test('clearSessionArtifacts clears sessionStorage and session localStorage keys without wiping UI preferences', () => {
  let sessionCleared = false;
  const localMap = new Map<string, string>([
    [STORAGE_KEYS.locale, 'ar'],
    [STORAGE_KEYS.theme, 'dark'],
    [`${SESSION_STORAGE_PREFIX}draft_gym`, '{"name":"Test"}'],
    [`${SESSION_STORAGE_PREFIX}last_role`, 'gym_owner'],
  ]);

  const fakeSession = {
    clear: () => {
      sessionCleared = true;
    },
  };

  const fakeLocal = {
    get length() {
      return localMap.size;
    },
    key: (index: number) => Array.from(localMap.keys())[index] ?? null,
    removeItem: (key: string) => {
      localMap.delete(key);
    },
  };

  clearSessionArtifacts({ sessionStorage: fakeSession, localStorage: fakeLocal });

  assert.equal(sessionCleared, true);
  assert.equal(localMap.get(STORAGE_KEYS.locale), 'ar');
  assert.equal(localMap.get(STORAGE_KEYS.theme), 'dark');
  assert.equal(localMap.has(`${SESSION_STORAGE_PREFIX}draft_gym`), false);
  assert.equal(localMap.has(`${SESSION_STORAGE_PREFIX}last_role`), false);
});
