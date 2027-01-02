'use strict';

// Xloop -> BY-FLASH bridge for audited file-host and shortener adapters that do not
// invoke automated CAPTCHA/Turnstile solving. Original BY-FLASH files are not changed.

const PROVIDERS = Object.freeze([
  { id: 'gdflix', name: 'GDFlix', path: '/api/gdflix', labels: ['gdflix', 'gdlink'] },
  { id: 'dotflix', name: 'Dotflix', path: '/api/dotflix', labels: ['dotflix', 'dtflix'] },
  { id: 'driveseed', name: 'DriveSeed', path: '/api/driveseed', labels: ['driveseed'] },
  { id: 'hubcdn', name: 'HubCDN', path: '/api/hubcdn', labels: ['hubcdn'] },
  { id: 'hubcloud', name: 'HubCloud', path: '/api/hubcloud', labels: ['hubcloud', 'gpdl'] },
  { id: 'hubdrive', name: 'HubDrive', path: '/api/hubdrive', labels: ['hubdrive'] },
  { id: 'linkshub', name: 'LinksHub', path: '/api/linkshub', labels: ['linkshub'] },
  { id: 'gofile', name: 'GoFile', path: '/api/gofile', labels: ['gofile'] },
  { id: 'multicloudlinks', name: 'MultiCloudLinks', path: '/api/multicloudlinks', labels: ['multicloudlinks'] },
  { id: 'fileditch', name: 'FileDitch', path: '/api/fileditch', labels: ['fileditch', 'freakingfileditch'] },
  { id: 'mediafire', name: 'MediaFire', path: '/api/mediafire', labels: ['mediafire'] },
  { id: 'streamtape', name: 'Streamtape', path: '/api/streamtape', labels: ['streamtape', 'streamta', 'strtape', 'strcloud', 'tapecontent'] },
  { id: 'dupload', name: 'Dupload', path: '/api/dupload', labels: ['dupload'] },
  { id: 'drivenext', name: 'DriveNext', path: '/api/drivenext', labels: ['drivenext'] },
  { id: 'nexdrive', name: 'NexDrive', path: '/api/nexdrive', labels: ['nexdrive'] },
  { id: 'buzzheavier', name: 'BuzzHeavier / FuckingFast', path: '/api/buzzheavier', labels: ['buzzheavier', 'fuckingfast'] },
  { id: 'nulldrop', name: 'NullDrop', path: '/api/nulldrop', labels: ['nulldrop', 'null-drop'] },
  { id: 'messycloud', name: 'MessyCloud / CyberLoom', path: '/api/messycloud', labels: ['messycloud', 'cyberloom'] },
  { id: 'pixeldrain', name: 'Pixeldrain', path: '/api/pixeldrain', labels: ['pixeldrain'] },
  { id: 'gdrive', name: 'Google Drive', path: '/api/gdrive', exactHosts: ['drive.google.com'] },
  { id: 'extralink', name: 'ExtraLink', path: '/api/extralink', labels: ['extralink'] },
  { id: 'transferit', name: 'Transfer.it', path: '/api/transferit', exactHosts: ['transfer.it'] },
  { id: 'teraboxlinks', name: 'TeraBoxLinks', path: '/api/shortener/teraboxlinks', domains: ['teraboxlinks.com', 'teraboxlink.com', 'teraboxlinks.in', 'teraboxlink.in', 'teraboxlinks.org', 'teraboxlink.org'] },
  { id: 'vipshort', name: 'VIPShort', path: '/api/shortener/vipshort', domains: ['vipshort.in', 'vipshort.co', 'vipshort.net', 'vipshort.me', 'vipshort.com'] },
  { id: 'lnbz', name: 'LNBZ', path: '/api/shortener/lnbz', domains: ['lnbz.la', 'shrink.pe', 'shrinkbixby.com'] },
  { id: 'linkshortx', name: 'LinkShortX', path: '/api/shortener/linkshortx', domains: ['linkshortx.in'] },
  { id: 'earnlinks', name: 'EarnLinks', path: '/api/shortener/earnlinks', domains: ['earnlinks.in', 'earnlinks.com', 'liteurl.in'] },
  { id: 'earnads', name: 'EarnAds', path: '/api/shortener/earnads', domains: ['earnads.net', 'mukhyamantriyojanadoot.com'] },
  { id: 'linkvertise', name: 'Linkvertise', path: '/api/shortener/linkvertise', domains: ['linkvertise.com', 'linkvertise.net', 'link-center.net', 'link-to.net', 'link-target.net', 'link-hub.net', 'direct-link.net', 'file-link.net', 'up-to-down.net'] },
  { id: 'instantlinks', name: 'InstantLinks', path: '/api/shortener/instantlinks', domains: ['instantlinks.co', 'instantlinks.net', 'instantlinks.in'] },
  { id: 'asprin', name: 'Asprin', path: '/api/asprin', domains: ['links.asprin.dev', 'asprin.dev'] },
  { id: 'makelinks', name: 'MakeLinks', path: '/api/shortener/makelinks', domains: ['makelinks.in', 'makelinks.com', 'makelinks.net'] },
  { id: 'urlking', name: 'URLKing', path: '/api/shortener/urlking', domains: ['urlking.in', 'urlking.com', 'urlking.net'] },
  { id: 'youlinks', name: 'YouLinks', path: '/api/shortener/youlinks', domains: ['youlinks.in', 'youlinks.net', 'youlinks.com'] },
  { id: 'earn2short', name: 'Earn2Short', path: '/api/shortener/earn2short', domains: ['earn2short.com', 'earn2short.in', 'earn2short.org', 'earn2short.net'] },
  { id: 'surajitlinks', name: 'SurajitLinks', path: '/api/shortener/surajitlinks', domains: ['surajitlinks.in'] },
  { id: 'cpmshort', name: 'CPMShort', path: '/api/shortener/cpmshort', domains: ['cpmshort.com'] },
  { id: 'safelinku', name: 'SafeLinkU', path: '/api/shortener/safelinku', domains: ['sfl.gl', 'safelinku.com', 'khaddavi.net', 'app.khaddavi.net', 'safefileku.com'] },
]);

function parseHttpUrl(input) {
  try {
    const parsed = new URL(String(input || '').trim());
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return null;
    return parsed;
  } catch {
    return null;
  }
}

function classifyByFlashUrl(input) {
  const parsed = parseHttpUrl(input);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  const labels = host.split('.');
  for (const provider of PROVIDERS) {
    if (provider.exactHosts && provider.exactHosts.includes(host)) return provider;
    if (provider.domains && provider.domains.some(domain => host === domain || host.endsWith('.' + domain))) return provider;
    if (provider.labels && labels.some(label =>
      provider.labels.some(fragment => label === fragment || label.startsWith(fragment + '-'))
    )) return provider;
  }
  return null;
}

function getByFlashSupportedSites() {
  const fileHosts = PROVIDERS.filter(provider => provider.path.startsWith('/api/') && !provider.path.startsWith('/api/shortener/'));
  const shorteners = PROVIDERS.filter(provider => provider.path.startsWith('/api/shortener/'));
  return [
    {
      name: 'BY-FLASH File Hosts',
      category: 'Download source',
      domains: fileHosts.map(provider => provider.id),
      options: ['BY-FLASH scraper engine', 'Xloop direct-file verification', 'Multiple mirrors where supplied'],
    },
    {
      name: 'BY-FLASH Shortlinks',
      category: 'Shortlink resolver',
      domains: shorteners.map(provider => provider.id),
      options: ['BY-FLASH shortener adapters without automated challenge solving', 'Xloop direct-file verification'],
    },
  ];
}

function parseSizeBytes(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return Math.round(value);
  const match = String(value || '').trim().match(/^([\d.]+)\s*(bytes?|b|kb|kib|mb|mib|gb|gib|tb|tib)$/i);
  if (!match) return 0;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const unit = match[2].toLowerCase();
  const power = unit.startsWith('k') ? 1 : unit.startsWith('m') ? 2 : unit.startsWith('g') ? 3 : unit.startsWith('t') ? 4 : 0;
  const base = unit.endsWith('ib') ? 1024 : unit.length > 1 ? 1000 : 1;
  return Math.round(amount * Math.pow(base, power));
}

function collectCandidates(data) {
  const files = Array.isArray(data?.files) && data.files.length ? data.files : [data || {}];
  const candidates = [];
  const seen = new Set();

  for (const file of files) {
    const servers = file?.servers && typeof file.servers === 'object' ? file.servers : {};
    const links = Array.isArray(file?.links) ? file.links : [];
    const entries = [
      ...Object.entries(servers).map(([label, url]) => ({ label, url })),
      ...links.map(link => ({ label: link?.name || link?.label || 'Mirror', url: link?.url || link?.download_url })),
      { label: 'Direct download', url: file?.bypassed_url || file?.destination_url || file?.download_url || file?.url },
    ];

    for (const entry of entries) {
      const parsed = parseHttpUrl(entry.url);
      if (!parsed || parsed.protocol !== 'https:' || seen.has(parsed.href)) continue;
      seen.add(parsed.href);
      candidates.push({
        url: parsed.href,
        label: String(entry.label || 'Mirror').slice(0, 100),
        filename: String(file?.file_name || file?.filename || data?.file_name || data?.filename || '').slice(0, 240),
        size: file?.file_size || file?.size || data?.file_size || data?.size || '',
      });
      if (candidates.length >= 4) return candidates;
    }
  }

  return candidates;
}
function makeFailure(code, message, provider) {
  return {
    status: code === 'PROVIDER_INTERACTION_REQUIRED' ? 'INTERACTION_REQUIRED' : 'FAILED',
    code: String(code || 'BYFLASH_RESOLVER_ERROR'),
    message: String(message || 'BY-FLASH could not resolve this file host.').slice(0, 500),
    ...(provider ? { provider: provider.name, sourceProvider: provider.id } : {}),
  };
}

function reportProgress(callback, event) {
  if (typeof callback !== 'function') return;
  try { callback(event); } catch {}
}

async function resolveByFlashSafeUrl(input, options = {}) {
  const provider = classifyByFlashUrl(input);
  if (!provider) return null;

  const parsed = parseHttpUrl(input);
  const baseUrl = String(options.baseUrl || process.env.XLOOP_BYFLASH_API_URL || '').trim().replace(/\/+$/, '');
  if (!baseUrl) {
    return makeFailure('BYFLASH_API_NOT_CONFIGURED', 'BY-FLASH API is not configured on this Xloop worker.', provider);
  }

  let base;
  try {
    base = new URL(baseUrl);
    if (base.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(base.hostname)) {
      return makeFailure('BYFLASH_INVALID_BASE_URL', 'BY-FLASH API must use HTTPS.', provider);
    }
  } catch {
    return makeFailure('BYFLASH_INVALID_BASE_URL', 'BY-FLASH API URL is invalid.', provider);
  }

  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    return makeFailure('BYFLASH_FETCH_UNAVAILABLE', 'This Node runtime does not provide fetch().', provider);
  }

  const controller = new AbortController();
  const externalSignal = options.signal;
  const abort = () => controller.abort(externalSignal?.reason);
  if (externalSignal?.aborted) abort();
  else externalSignal?.addEventListener('abort', abort, { once: true });
  const timeoutMs = Math.max(5000, Math.min(75000, Number(options.timeoutMs) || 45000));
  const timer = setTimeout(() => controller.abort(new Error('BY-FLASH API timeout')), timeoutMs);
  const started = Date.now();

  try {
    reportProgress(options.onProgress, {
      pct: 24,
      label: 'BY-FLASH',
      status: 'Sending this supported file host to BY-FLASH...',
      quoteKey: 'connecting',
    });

    const requestUrl = new URL(provider.path, base.origin);
    requestUrl.searchParams.set('url', parsed.href);
    const headers = { accept: 'application/json' };
    const apiKey = String(options.apiKey || process.env.XLOOP_BYFLASH_API_KEY || '').trim();
    if (apiKey) headers['X-API-Key'] = apiKey;

    const response = await fetchImpl(requestUrl.href, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });

    let payload;
    try { payload = await response.json(); }
    catch { return makeFailure('BYFLASH_INVALID_RESPONSE', 'BY-FLASH returned a non-JSON response.', provider); }

    if (response.status === 202 || payload?.status_code === 202) {
      return makeFailure('PROVIDER_INTERACTION_REQUIRED', payload?.message || 'This provider requires an on-site verification step.', provider);
    }
    if (!response.ok || payload?.success !== true || !payload?.data) {
      return makeFailure(
        payload?.code || 'BYFLASH_UPSTREAM_ERROR',
        payload?.message || 'BY-FLASH could not extract a usable download link.',
        provider
      );
    }

    const candidates = collectCandidates(payload.data);
    if (!candidates.length) {
      return makeFailure('NO_WORKING_DOWNLOAD_LINK', 'BY-FLASH returned no HTTPS download candidates.', provider);
    }

    const verify = options.verifyDownloadImpl;
    if (typeof verify !== 'function') {
      return makeFailure('BYFLASH_VERIFIER_REQUIRED', 'Xloop direct-file verification is not configured.', provider);
    }

    reportProgress(options.onProgress, {
      pct: 64,
      label: 'Verifying Mirrors',
      status: 'Checking BY-FLASH download mirrors for real file responses...',
      quoteKey: 'verifying',
    });

    const mirrors = [];
    for (const candidate of candidates) {
      if (controller.signal.aborted) {
        return makeFailure('REQUEST_ABORTED', 'The BY-FLASH request was cancelled.', provider);
      }
      try {
        const verified = await verify(candidate.url, {
          signal: controller.signal,
          onProgress: options.onProgress,
        });
        if (!verified || verified.verified !== true || !verified.resolvedUrl) continue;
        mirrors.push({
          resolvedUrl: verified.resolvedUrl,
          optionLabel: candidate.label,
          server: candidate.label,
          host: verified.host || new URL(verified.resolvedUrl).hostname,
          contentLength: Number(verified.contentLength) || parseSizeBytes(candidate.size),
          sizeLabel: String(candidate.size || ''),
          speedMbps: Number(verified.speedMbps) || 0,
          contentType: String(verified.contentType || ''),
          filename: candidate.filename || verified.filename || '',
        });
      } catch {
        // A mirror that fails direct-file verification is omitted, not trusted.
      }
      if (mirrors.length >= 4) break;
    }

    if (!mirrors.length) {
      return makeFailure('NO_WORKING_DOWNLOAD_LINK', 'BY-FLASH mirrors did not pass Xloop direct-file verification.', provider);
    }

    const first = mirrors[0];
    const elapsed = ((Date.now() - started) / 1000).toFixed(2) + 's';
    reportProgress(options.onProgress, {
      pct: 94,
      label: 'Ready',
      status: 'BY-FLASH mirrors verified. Preparing Xloop download buttons...',
      quoteKey: 'success',
    });

    return {
      status: 'SUCCESS',
      code: 'OK',
      provider: provider.name,
      sourceProvider: provider.id,
      resolvedUrl: first.resolvedUrl,
      verified: true,
      option: 'byflash',
      optionLabel: first.optionLabel,
      via: 'BY-FLASH',
      host: first.host,
      filename: first.filename || '',
      contentLength: first.contentLength,
      contentType: first.contentType,
      speedMbps: first.speedMbps,
      sizeLabel: first.sizeLabel,
      mirrors,
      candidatesChecked: candidates.length,
      durationMs: Date.now() - started,
      executionTime: String(payload?.data?.execution_time || elapsed),
    };
  } catch (error) {
    if (externalSignal?.aborted || controller.signal.aborted) {
      return makeFailure('REQUEST_ABORTED', 'The BY-FLASH request was cancelled or timed out.', provider);
    }
    return makeFailure('BYFLASH_API_UNAVAILABLE', error?.message || 'BY-FLASH API could not be reached.', provider);
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', abort);
  }
}

module.exports = {
  PROVIDERS,
  classifyByFlashUrl,
  getByFlashSupportedSites,
  resolveByFlashSafeUrl,
};
