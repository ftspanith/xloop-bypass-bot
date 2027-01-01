'use strict';

const { verifyGeneratedDownloadUrl } = require('./core/utils/download-link-resolver');

const DEFAULT_XLOOP_B_API_URL = 'https://xloopb-api-6s2p.onrender.com';
const MAX_CANDIDATES = 12;
const URL_FIELD_NAMES = new Set([
  'url', 'href', 'link', 'download_url', 'downloadurl', 'direct_url', 'directurl',
  'stream_url', 'streamurl', 'bypassed_url', 'bypassedurl', 'destination_url',
  'destinationurl', 'file_url', 'fileurl', 'server_url', 'serverurl', 'mirror_url',
  'mirrorurl',
]);

function normalizeApiBase(value) {
  const raw = String(value || DEFAULT_XLOOP_B_API_URL).trim();
  const parsed = new URL(raw);
  if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new TypeError('XLOOP_B_API_URL must be an HTTP(S) URL without embedded credentials.');
  }
  return parsed.toString().replace(/\/+$/, '');
}

function addCandidate(target, value, label) {
  if (typeof value !== 'string') return;
  const candidate = value.trim();
  if (!/^https?:\/\//i.test(candidate)) return;
  try {
    const parsed = new URL(candidate);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return;
    if (!target.some(item => item.url === parsed.href)) {
      target.push({ url: parsed.href, label: String(label || 'XLOOP B mirror').slice(0, 120) });
    }
  } catch (_) {}
}

function collectNestedCandidates(target, value, label, depth = 0) {
  if (depth > 5 || value == null) return;
  if (typeof value === 'string') {
    addCandidate(target, value, label);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectNestedCandidates(target, item, label, depth + 1);
    return;
  }
  if (typeof value !== 'object') return;
  for (const [key, nested] of Object.entries(value)) {
    const normalizedKey = key.toLowerCase();
    if (URL_FIELD_NAMES.has(normalizedKey)) {
      collectNestedCandidates(target, nested, key, depth + 1);
    } else if (normalizedKey === 'servers' || normalizedKey === 'mirrors' || normalizedKey === 'files') {
      collectNestedCandidates(target, nested, label || key, depth + 1);
    } else if (nested && typeof nested === 'object') {
      collectNestedCandidates(target, nested, label || key, depth + 1);
    }
  }
}

function collectXloopBCandidates(data) {
  const candidates = [];
  if (!data || typeof data !== 'object') return candidates;

  for (const key of ['bypassed_url', 'destination_url', 'direct_url', 'download_url', 'stream_url', 'file_url']) {
    addCandidate(candidates, data[key], key.replace(/_/g, ' '));
  }

  const servers = data.servers;
  if (servers && typeof servers === 'object') {
    for (const [label, value] of Object.entries(servers)) {
      collectNestedCandidates(candidates, value, label);
    }
  }
  collectNestedCandidates(candidates, data.files, 'Pack file');
  collectNestedCandidates(candidates, data.mirrors, 'Mirror');
  return candidates.slice(0, MAX_CANDIDATES);
}

function interactionRequired(data) {
  const details = data && typeof data === 'object' ? data : {};
  return Number(details.status_code) === 202
    || Boolean(details.data && (details.data.solve_url || details.data.session_id));
}

async function resolveThroughXloopB(input, options = {}) {
  const env = options.env || process.env;
  const apiUrlValue = env.XLOOP_B_API_URL || DEFAULT_XLOOP_B_API_URL;
  const apiKey = String(env.XLOOP_B_API_KEY || env.XLOOP_BOT_API_KEY || '').trim();
  if (!apiUrlValue) return null;
  // Keep unit tests deterministic: only mocked adapter tests may call the remote API.
  if ((process.env.NODE_ENV === 'test' || process.env.NODE_TEST_CONTEXT) && options.allowInTest !== true) return null;
  // Keep the existing resolver untouched until the bot host has the API key configured.
  if (!apiKey) return null;

  let endpoint;
  try {
    endpoint = new URL(`${normalizeApiBase(apiUrlValue)}/api/resolve`);
    endpoint.searchParams.set('url', input);
    endpoint.searchParams.set('wait_timeout', '0');
  } catch (error) {
    return { status: 'FAILED', code: 'XLOOP_B_API_CONFIG_INVALID', message: error.message };
  }

  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    return null;
  }

  const controller = new AbortController();
  const timeoutMs = Math.max(5000, Math.min(150000, Number(options.timeoutMs || env.XLOOP_B_API_TIMEOUT_MS) || 120000));
  const timeout = setTimeout(() => controller.abort(new Error('XLOOP B API request timed out')), timeoutMs);
  if (typeof timeout.unref === 'function') timeout.unref();
  const outerSignal = options.signal;
  const abortFromOuter = () => controller.abort(outerSignal.reason);
  if (outerSignal) {
    if (outerSignal.aborted) abortFromOuter();
    else outerSignal.addEventListener('abort', abortFromOuter, { once: true });
  }

  const emitProgress = payload => {
    try { if (typeof options.onProgress === 'function') options.onProgress(payload); } catch (_) {}
  };

  try {
    emitProgress({
      pct: 30,
      label: 'XLOOP B Engine',
      status: 'Sending the link to XLOOP B for provider detection and mirror extraction...',
      quoteKey: 'connecting',
    });

    const response = await fetchImpl(endpoint, {
      method: 'GET',
      headers: {
        accept: 'application/json',
        'X-API-Key': apiKey,
      },
      signal: controller.signal,
    });

    let payload = null;
    try { payload = await response.json(); } catch (_) {}
    if (response.status === 401 || response.status === 403) {
      return {
        status: 'FAILED',
        code: 'XLOOP_B_API_AUTH_ERROR',
        message: 'XLOOP B rejected the bot API key. Check XLOOP_B_API_KEY or XLOOP_BOT_API_KEY in the Render Telegram bot Environment settings.',
      };
    }

    if (interactionRequired(payload) || response.status === 202) {
      const details = payload?.data && typeof payload.data === 'object' ? payload.data : {};
      const sourceProvider = String(details.provider || payload?.provider || 'shortener').trim().toLowerCase().slice(0, 80);
      const interactionMessage = String(
        details.instructions
          || payload?.message
          || 'Complete the provider verification / Generate Link step yourself, then submit the generated URL with /verify URL.'
      ).trim().slice(0, 500);
      return {
        status: 'INTERACTION_REQUIRED',
        code: 'PROVIDER_INTERACTION_REQUIRED',
        sourceProvider,
        provider: sourceProvider,
        interactionMessage,
        message: interactionMessage,
      };
    }

    if (!response.ok || !payload || payload.success !== true) return null;

    const data = payload.data && typeof payload.data === 'object' ? payload.data : {};
    const candidates = collectXloopBCandidates(data);
    if (!candidates.length) return null;

    emitProgress({
      pct: 58,
      label: 'Verifying Mirrors',
      status: `XLOOP B returned ${candidates.length} candidate link(s); checking that a mirror serves a real file...`,
      quoteKey: 'verifying',
    });

    const verify = options.verifyDownloadImpl || verifyGeneratedDownloadUrl;
    for (const candidate of candidates) {
      if (controller.signal.aborted) {
        return { status: 'FAILED', code: 'REQUEST_ABORTED', message: 'Link checking was cancelled.' };
      }
      try {
        const verified = await verify(candidate.url, {
          signal: controller.signal,
          onProgress: options.onProgress,
        });
        if (!verified || verified.verified !== true || !/^https:\/\//i.test(String(verified.resolvedUrl || ''))) continue;

        const filename = String(verified.filename || data.file_name || '').trim();
        const sizeLabel = String(verified.sizeLabel || data.file_size || '').trim();
        const provider = String(data.provider || 'xloopb').slice(0, 80);
        return {
          ...verified,
          status: 'SUCCESS',
          sourceProvider: provider,
          provider,
          option: 'xloopb-api',
          optionLabel: candidate.label || 'XLOOP B verified mirror',
          via: 'XLOOP B API',
          filename,
          sizeLabel,
          verified: true,
          cached: data.cached === true,
          pagesVisited: Number(data.pagesVisited) || 0,
          candidatesChecked: candidates.length,
          mirrors: [{
            optionLabel: candidate.label || 'XLOOP B verified mirror',
            host: String(verified.host || ''),
            contentLength: Number(verified.contentLength) || 0,
            sizeLabel,
            speedMbps: Number(verified.speedMbps) || 0,
          }],
        };
      } catch (error) {
        if (controller.signal.aborted || error?.code === 'REQUEST_ABORTED') {
          return { status: 'FAILED', code: 'REQUEST_ABORTED', message: 'Link checking was cancelled.' };
        }
      }
    }

    return null;
  } catch (error) {
    if (outerSignal?.aborted || error?.name === 'AbortError' || controller.signal.aborted) {
      return { status: 'FAILED', code: 'REQUEST_TIMEOUT', message: 'XLOOP B took too long to respond. Please retry.' };
    }
    console.warn('[XLOOP B API] Remote resolver unavailable; keeping the existing resolver fallback:', error.message);
    return null;
  } finally {
    clearTimeout(timeout);
    if (outerSignal) outerSignal.removeEventListener('abort', abortFromOuter);
  }
}

module.exports = {
  resolveThroughXloopB,
  collectXloopBCandidates,
  normalizeApiBase,
};
