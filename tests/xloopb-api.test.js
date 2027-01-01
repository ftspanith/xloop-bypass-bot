'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveThroughXloopB, collectXloopBCandidates } = require('../resolver/xloopb-api');

test('XLOOP B adapter stays inactive until a client API key is configured', async () => {
  const result = await resolveThroughXloopB('https://gdflix.example/file/123', {
    env: { XLOOP_B_API_URL: 'https://xloopb-api-6s2p.onrender.com' },
  });
  assert.equal(result, null);
});

test('candidate extraction reads mirror URLs without treating the source URL as a download', () => {
  const candidates = collectXloopBCandidates({
    orginal_url: 'https://source.example/post/123',
    servers: {
      'Cloud R2': 'https://cdn.example/file.mkv',
      'Instant': { download_url: 'https://instant.example/file.mkv' },
    },
  });
  assert.deepEqual(candidates.map(item => item.url), [
    'https://cdn.example/file.mkv',
    'https://instant.example/file.mkv',
  ]);
});

test('XLOOP B result is only returned after direct-file verification succeeds', async () => {
  let requestedUrl = '';
  const result = await resolveThroughXloopB('https://gdflix.example/file/123', {
    allowInTest: true,
    env: {
      XLOOP_B_API_URL: 'https://xloopb-api-6s2p.onrender.com',
      XLOOP_B_API_KEY: 'test-client-key',
    },
    fetchImpl: async (url, init) => {
      requestedUrl = String(url);
      assert.equal(init.headers['X-API-Key'], 'test-client-key');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          status_code: 200,
          data: {
            provider: 'gdflix',
            file_name: 'Sample.Movie.2026.1080p.mkv',
            file_size: '1.4 GB',
            servers: { 'Cloud R2': 'https://cdn.example/file.mkv' },
          },
        }),
      };
    },
    verifyDownloadImpl: async url => ({
      resolvedUrl: url,
      host: 'cdn.example',
      filename: 'Sample.Movie.2026.1080p.mkv',
      contentLength: 1500000000,
      speedMbps: 20,
      verified: true,
    }),
  });

  assert.match(requestedUrl, /^https:\/\/xloopb-api-6s2p\.onrender\.com\/api\/resolve\?/);
  assert.equal(result.status, 'SUCCESS');
  assert.equal(result.provider, 'gdflix');
  assert.equal(result.verified, true);
  assert.equal(result.via, 'XLOOP B API');
  assert.equal(result.filename, 'Sample.Movie.2026.1080p.mkv');
});

test('XLOOP_BOT_API_KEY is accepted as the configured bot-side alias', async () => {
  let requestKey = '';
  const result = await resolveThroughXloopB('https://gdflix.example/file/123', {
    allowInTest: true,
    env: {
      XLOOP_B_API_URL: 'https://xloopb-api-6s2p.onrender.com',
      XLOOP_BOT_API_KEY: 'same-client-key',
    },
    fetchImpl: async (_url, init) => {
      requestKey = init.headers['X-API-Key'];
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          status_code: 200,
          data: { servers: { 'Cloud R2': 'https://cdn.example/file.mkv' } },
        }),
      };
    },
    verifyDownloadImpl: async url => ({
      resolvedUrl: url, host: 'cdn.example', verified: true,
    }),
  });
  assert.equal(requestKey, 'same-client-key');
  assert.equal(result.status, 'SUCCESS');
});

test('XLOOP B provider verification is handed off with provider-specific instructions', async () => {
  let verifyCalled = false;
  const result = await resolveThroughXloopB('https://gplinks.co/abc123', {
    allowInTest: true,
    env: {
      XLOOP_B_API_URL: 'https://xloopb-api-6s2p.onrender.com',
      XLOOP_B_API_KEY: 'test-client-key',
    },
    fetchImpl: async () => ({
      ok: false,
      status: 202,
      json: async () => ({
        success: false,
        status_code: 202,
        message: 'Provider verification must be completed by the user.',
        data: {
          provider: 'gplinks',
          interaction_required: true,
          verification_type: 'gplinks_generate_link',
          instructions: 'Complete GPLinks Generate Link yourself, then submit the resulting URL with /verify URL.',
        },
      }),
    }),
    verifyDownloadImpl: async () => { verifyCalled = true; throw new Error('must not run'); },
  });

  assert.equal(result.status, 'INTERACTION_REQUIRED');
  assert.equal(result.code, 'PROVIDER_INTERACTION_REQUIRED');
  assert.equal(result.sourceProvider, 'gplinks');
  assert.match(result.interactionMessage, /Generate Link/);
  assert.equal(verifyCalled, false);
});

test('invalid XLOOP B client key produces a visible configuration error', async () => {
  const result = await resolveThroughXloopB('https://gdflix.example/file/123', {
    allowInTest: true,
    env: {
      XLOOP_B_API_URL: 'https://xloopb-api-6s2p.onrender.com',
      XLOOP_B_API_KEY: 'wrong-key',
    },
    fetchImpl: async () => ({
      ok: false,
      status: 401,
      json: async () => ({ detail: 'Invalid API key' }),
    }),
  });
  assert.equal(result.status, 'FAILED');
  assert.equal(result.code, 'XLOOP_B_API_AUTH_ERROR');
});
