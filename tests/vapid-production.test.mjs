import test from 'node:test';
import assert from 'node:assert/strict';
import { getVapidConfig } from '../lib/v1/web-push-crypto.ts';

test('production push cannot silently use the shared development private key', () => {
  const keys = ['NODE_ENV', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'ALLOW_DEV_VAPID_FALLBACK'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    process.env.NODE_ENV = 'production';
    for (const key of keys.slice(1)) delete process.env[key];
    assert.throws(() => getVapidConfig(), /Production VAPID configuration requires/);
    process.env.VAPID_PUBLIC_KEY = 'configured-public';
    assert.throws(() => getVapidConfig(), /Production VAPID configuration requires/);
    process.env.VAPID_PRIVATE_KEY = 'configured-private';
    assert.equal(getVapidConfig().publicKey, 'configured-public');
    process.env.NODE_ENV = 'development';
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    assert.ok(getVapidConfig().privateKey);
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});
