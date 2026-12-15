import test from 'node:test';
import assert from 'node:assert/strict';
import { Response } from 'undici';
import { parseHtmlAndAnalyze } from '../src/lib/auditEngine';
import { pageHistory, changedChecks } from '../src/lib/history';
import { getStoredAudits, saveAudit, updateRecommendationStatus, resetAudits } from '../src/lib/storage';
import { validateAndResolveUrl, readResponseTextWithLimit } from '../src/lib/ssrfProtection';

const page = (html = '') => parseHtmlAndAnalyze(html, 'https://example.org/', 200);

test('reads markup and entities without counting scripts, templates or search forms', () => {
  const audit = page(`
    <title>Fish &amp; Chips</title><meta content="It's fresh" name=Description>
    <script>const ignored = '<a href="tel:111">Call now</a><h1>Hidden</h1>'</script>
    <template><img src="unused.png"></template>
    <form><input type=search></form><h1>Today <i>only</i></h1>
    <img alt="" src="decoration.png"><img src="menu.png">
    <meta name=viewport content="initial-scale=1"><p>width=device-width</p>
  `);
  assert.equal(audit.previousScore, undefined);
  assert.equal(audit.industryAverage, undefined);
  const m = audit.metrics;
  assert.equal(m.titleTag, 'Fish & Chips');
  assert.equal(m.metaDescription, "It's fresh");
  assert.equal(m.hasViewport, false);
  assert.equal(m.h1Text, 'Today only');
  assert.equal(m.h1Count, 1);
  assert.equal(m.imagesCount, 2);
  assert.equal(m.imagesMissingAltCount, 1);
  assert.equal(m.hasContactForm || m.hasClickToCall, false);
  assert.equal(m.ctaButtonCount, 0);
});

test('detects enquiry fields and accessible button names', () => {
  const { metrics } = page('<form><textarea></textarea><button aria-label="Get a quote"></button></form><a href=tel:+123>Phone</a>');
  assert.ok(metrics.hasClickToCall && metrics.hasContactForm);
  assert.equal(metrics.ctaButtonCount, 1);
});

test('history excludes later scans, legacy scores, other paths and demos', () => {
  const first = page('<a href=tel:+123>Call</a>');
  const second = page();
  const audits = [page(), second, { ...page(), url: first.url + 'blog' },
    { ...page(), auditVersion: undefined }, { ...page(), isDemo: true }, first];
  assert.deepEqual(pageHistory(audits, first), [first]);
  assert.deepEqual(pageHistory(audits, second), [first, second]);
  assert.ok(second.overallScore < first.overallScore);
  assert.equal(changedChecks(second, first)[0].to, 'failed');
});

test('task edits never alter measurements and reset preserves unrelated storage', () => {
  const data = new Map([['other', 'keep']]);
  Object.assign(globalThis, { window: {} });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: data.get.bind(data), setItem: data.set.bind(data), removeItem: data.delete.bind(data),
  } });
  const audit = page();
  assert.ok(saveAudit(audit));
  for (const status of ['in_progress', 'resolved', 'open'] as const) {
    const result = updateRecommendationStatus(audit.id, audit.recommendations[0].id, status);
    assert.equal(result?.overallScore, audit.overallScore);
    assert.deepEqual(result?.pillars, audit.pillars);
    assert.equal(getStoredAudits()[0].recommendations[0].status, status);
  }
  resetAudits();
  assert.deepEqual(Array.from(data.keys()), ['other']);
});

test('rejects invalid destinations and strips fragments', async () => {
  for (const url of ['ftp://example.org', 'https://user:pass@example.org', 'http://[::ffff:7f00:1]', 'http://localhost']) {
    assert.equal((await validateAndResolveUrl(url)).isValid, false);
  }
  assert.equal((await validateAndResolveUrl('https://1.1.1.1/#about')).sanitizedUrl, 'https://1.1.1.1/');
});

test('limits streamed document bytes', async () => {
  await assert.rejects(readResponseTextWithLimit(new Response('12345'), 4), /limit/);
  assert.equal(await readResponseTextWithLimit(new Response('1234'), 4), '1234');
});
