import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OfflineDraftRecoveryBar } from '../src/features/offline-sync/OfflineDraftRecoveryBar.tsx';

test('pending offline changes show a count and offer manual sync only once online', () => {
  const render = (count, online, syncing = false) => renderToStaticMarkup(React.createElement(OfflineDraftRecoveryBar, {
    count, online, syncing, t: hk => hk, onSync() {},
  }));
  assert.equal(render(0, true), '');
  assert.match(render(2, false), /有 2 項離線修改未同步/);
  assert.match(render(2, false), /<button[^>]+disabled/);
  assert.doesNotMatch(render(2, true), /disabled/);
  assert.match(render(2, true), /立即同步/);
  assert.match(render(2, true, true), /同步中/);
});

test('an actual push event refreshes notification counters without broadcasting payload data', async () => {
  const handlers = new Map();
  const messages = [];
  const notices = [];
  const sw = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
  runInNewContext(sw, { self: {
    addEventListener: (name, handle) => handlers.set(name, handle),
    clients: { matchAll: async () => [0, 1].map(() => ({ postMessage: data => messages.push(JSON.stringify(data)) })) },
    registration: { showNotification: async (title, options) => notices.push({ title, options }) },
  } });
  let completion;
  handlers.get('push')({
    data: { json: () => ({ title: 'New work order', body: 'Synthetic private notice', caseId: 'test-case' }) },
    waitUntil: promise => { completion = promise; },
  });
  await completion;
  assert.deepEqual(messages, ['{"type":"notifications:invalidate"}', '{"type":"notifications:invalidate"}']);
  assert.equal(notices[0].options.data.caseId, 'test-case');
  assert.equal(notices[0].title, 'New work order');
});
