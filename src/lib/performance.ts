import { secureFetchWithRedirectValidation } from './ssrfProtection';

export function median(samples: number[]) {
  const ordered = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(ordered.length / 2);
  return Math.round((ordered[mid] + ordered[Math.floor((ordered.length - 1) / 2)]) / 2);
}

export async function sampleTimes(url: string, finalUrl: string, first: number) {
  const samples = [first];
  for (let i = 0; i < 2; i++) {
    try {
      const result = await secureFetchWithRedirectValidation(url, { timeoutMs: 4000 });
      await result.response.body?.cancel();
      if (result.response.status !== 200 ||
          !/^(text\/html|application\/xhtml\+xml)\b/i.test(result.response.headers.get('content-type') || '')) break;
      // Some sites alternate landing pages. Never pool timings across final URLs.
      if (result.finalUrl === finalUrl) samples.push(result.responseTimeMs);
    } catch {
      break;
    }
  }
  return samples;
}

type Lab = { lighthouseResult?: { categories?: { performance?: { score?: number } },
  audits?: Record<string, { numericValue?: number }> } };
type Field = { record?: { metrics?: Record<string, { percentiles?: { p75?: string | number } }> } };

export function labSummary(data: Lab) {
  const score = data.lighthouseResult?.categories?.performance?.score;
  const lcp = data.lighthouseResult?.audits?.['largest-contentful-paint']?.numericValue;
  if (typeof score !== 'number') return 'PageSpeed mobile lab data unavailable.';
  return 'PageSpeed mobile lab score ' + Math.round(score * 100) + '/100' +
    (typeof lcp === 'number' ? ' | LCP ' + Math.round(lcp) + ' ms' : '');
}

export function fieldSummary(data: Field) {
  const metrics = data.record?.metrics;
  const values = [
    ['largest_contentful_paint', 'LCP', ' ms'],
    ['interaction_to_next_paint', 'INP', ' ms'],
    ['cumulative_layout_shift', 'CLS', ''],
  ].flatMap(([key, label, unit]) => {
    const value = metrics?.[key]?.percentiles?.p75;
    return value != null && Number.isFinite(Number(value)) ? [label + ' ' + value + unit] : [];
  });
  return values.length ? 'CrUX mobile visitors (75th percentile) | ' + values.join(' | ') : 'CrUX page data unavailable.';
}

export async function googleMetrics(url: string) {
  const target = new URL(url);
  target.search = '';
  const params = new URLSearchParams({ url: target.href, strategy: 'mobile', category: 'performance',
    fields: 'lighthouseResult/categories/performance/score,lighthouseResult/audits' });
  if (process.env.PAGESPEED_API_KEY) params.set('key', process.env.PAGESPEED_API_KEY);
  const options = { signal: AbortSignal.timeout(25000), cache: 'no-store' as const, redirect: 'error' as const };
  const lab = fetch('https://www.googleapis.com/pagespeedonline/v5/runPagespeed?' + params, options)
    .then(async r => r.ok ? labSummary(await r.json()) : 'PageSpeed unavailable (HTTP ' + r.status + ').')
    .catch(() => 'PageSpeed unavailable or timed out.');
  const key = process.env.CRUX_API_KEY;
  const field = key ? fetch('https://chromeuxreport.googleapis.com/v1/records:queryRecord?key=' + encodeURIComponent(key), {
    ...options, method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: target.href, formFactor: 'PHONE' }),
  }).then(async r => r.ok ? fieldSummary(await r.json()) : 'CrUX page data unavailable (HTTP ' + r.status + ').')
    .catch(() => 'CrUX unavailable or timed out.') : 'CrUX unavailable. No server key configured.';
  return Promise.all([lab, field]);
}
