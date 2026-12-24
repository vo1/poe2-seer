'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { checkUpdate, isNewer } = require('../src/update');

const answer = (body, status = 200) => async () => ({ ok: status === 200, status, json: async () => body });

test('versions are compared as numbers', () => {
  assert.equal(isNewer('v0.1.10', '0.1.9'), true);
  assert.equal(isNewer('v1.0.0', '0.9.9'), true);
  assert.equal(isNewer('v0.1.2', '0.1.2'), false);
  assert.equal(isNewer('v0.1.2', '0.2.0'), false);
  assert.equal(isNewer('nightly', '0.1.2'), false);
});

test('a newer release gives its version and page', async () => {
  assert.deepEqual(await checkUpdate('0.1.2', answer({ tag_name: 'v0.1.3', html_url: 'https://example.com' })),
    { version: '0.1.3', url: 'https://github.com/vo1/poe2-seer/releases/tag/v0.1.3' });
  assert.equal(await checkUpdate('0.1.3', answer({ tag_name: 'v0.1.3' })), null);
});

test('a bad answer is an error, not "up to date"', async () => {
  await assert.rejects(checkUpdate('0.1.2', answer({}, 403)), /403/);
  await assert.rejects(checkUpdate('0.1.2', answer({ tag_name: '../evil' })), /unexpected/);
});
