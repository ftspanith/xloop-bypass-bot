'use strict';

require('./setup-env');

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  classifyByFlashUrl,
  resolveByFlashSafeUrl,
} = require('../resolver/byflash-api');

test('classifies BY-FLASH file-host routes using hostname labels', () => {
  assert.equal(classifyByFlashUrl('https://new12.gdflix.io/file/a').id, 'gdflix');
  assert.equal(classifyByFlashUrl('https://pixeldrain.com/u/abc').id, 'pixeldrain');
  assert.equal(classifyByFlashUrl('https://drive.google.com/file/d/abc').id, 'gdrive');
  assert.equal(classifyByFlashUrl('https://fuckingfast.net/abc').id, 'buzzheavier');
  assert.equal(classifyByFlashUrl('https://teraboxlinks.com/abc').id, 'teraboxlinks');
  assert.equal(classifyByFlashUrl('https://linkvertise.com/abc').id, 'linkvertise');
  assert.equal(classifyByFlashUrl('https://sfl.gl/abc').id, 'safelinku');
  assert.equal(classifyByFlashUrl('https://app.khaddavi.net/link/abc').id, 'safelinku');
  assert.equal(classifyByFlashUrl('https://go.liteurl.in/abc').id, 'earnlinks');
  assert.equal(classifyByFlashUrl('https://mukhyamantriyojanadoot.com/abc').id, 'earnads');
  assert.equal(classifyByFlashUrl('https://links.asprin.dev/v4/abc').path, '/api/asprin');
});

test('does not route challenge-dependent hosts through the non-challenge adapter', () => {
  for (const url of [
    'https://drivehub.example/file/abc',
    'https://gdshare.example/file/abc',
    'https://vcloud.example/file/abc',
    'https://vikingfile.example/abc',
    'https://tmbcloud.example/file/abc',
    'https://cuty.io/abc',
    'https://publicearn.example/abc',
    'https://shorturl.at/abc',
    'https://link4m.example/abc',
  ]) {
    assert.equal(classifyByFlashUrl(url), null, url);
  }
});

test('requires an explicitly configured BY-FLASH API URL', async () => {
  const result = await resolveByFlashSafeUrl('https://gofile.io/d/abc', {
    baseUrl: '',
  });
  assert.equal(result.status, 'FAILED');
  assert.equal(result.code, 'BYFLASH_API_NOT_CONFIGURED');
});

test('normalizes a BY-FLASH scraper response only after Xloop verifies its file URL', async () => {
  let requestedUrl = '';
  const result = await resolveByFlashSafeUrl('https://pixeldrain.com/u/abc', {
    baseUrl: 'https://byflash.example',
    fetchImpl: async url => {
      requestedUrl = String(url);
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            success: true,
            status_code: 200,
            data: {
              provider: 'pixeldrain',
              file_name: 'Sample.mkv',
              file_size: '1 GB',
              servers: {
                Primary: 'https://cdn.example/Sample.mkv',
                Backup: 'https://backup.example/Sample.mkv',
              },
            },
          };
        },
      };
    },
    verifyDownloadImpl: async url => ({
      verified: true,
      resolvedUrl: url,
      host: new URL(url).hostname,
      filename: 'Sample.mkv',
      contentLength: 1024 * 1024 * 1024,
      contentType: 'video/x-matroska',
      speedMbps: 25,
    }),
  });

  assert.match(requestedUrl, /^https:\/\/byflash\.example\/api\/pixeldrain\?url=/);
  assert.equal(result.status, 'SUCCESS');
  assert.equal(result.verified, true);
  assert.equal(result.resolvedUrl, 'https://cdn.example/Sample.mkv');
  assert.equal(result.filename, 'Sample.mkv');
  assert.equal(result.provider, 'Pixeldrain');
  assert.equal(result.mirrors.length, 2);
});

test('preserves multiple files and mirrors from BY-FLASH pack responses', async () => {
  const result = await resolveByFlashSafeUrl('https://gdflix.dev/file/pack', {
    baseUrl: 'https://byflash.example',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      async json() {
        return {
          success: true,
          status_code: 200,
          data: {
            files: [
              { file_name: 'Episode-1.mkv', servers: { Cloud: 'https://cdn.example/e1.mkv' } },
              { file_name: 'Episode-2.mkv', servers: { Cloud: 'https://cdn.example/e2.mkv' } },
            ],
          },
        };
      },
    }),
    verifyDownloadImpl: async url => ({
      verified: true,
      resolvedUrl: url,
      host: new URL(url).hostname,
      filename: url.split('/').pop(),
    }),
  });

  assert.equal(result.status, 'SUCCESS');
  assert.equal(result.mirrors.length, 2);
  assert.deepEqual(result.mirrors.map(mirror => mirror.filename), ['Episode-1.mkv', 'Episode-2.mkv']);
});

test('does not accept unverified BY-FLASH mirror URLs', async () => {
  const result = await resolveByFlashSafeUrl('https://gofile.io/d/abc', {
    baseUrl: 'https://byflash.example',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      async json() {
        return {
          success: true,
          status_code: 200,
          data: { servers: { Primary: 'https://cdn.example/file.bin' } },
        };
      },
    }),
    verifyDownloadImpl: async () => ({ verified: false, reason: 'not-a-file-response' }),
  });

  assert.equal(result.status, 'FAILED');
  assert.equal(result.code, 'NO_WORKING_DOWNLOAD_LINK');
});

test('surfaces an interactive provider response rather than treating it as a file', async () => {
  const result = await resolveByFlashSafeUrl('https://gofile.io/d/abc', {
    baseUrl: 'https://byflash.example',
    fetchImpl: async () => ({
      ok: false,
      status: 202,
      async json() {
        return { success: false, status_code: 202, message: 'Provider interaction required' };
      },
    }),
    verifyDownloadImpl: async () => {
      throw new Error('Must not be called');
    },
  });

  assert.equal(result.status, 'INTERACTION_REQUIRED');
  assert.equal(result.code, 'PROVIDER_INTERACTION_REQUIRED');
});
