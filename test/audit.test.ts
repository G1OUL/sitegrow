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
  assert.equal(changedChecks(second, first)[0].to, 'warning');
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

import { median, fieldSummary, labSummary } from '../src/lib/performance';
import { reportPdf } from '../src/lib/reportPdf';

test('a store with a short brand title has shopping checks, no service advice', () => {
  const a = page('<title>Shop</title><a href="/p" aria-label="Learn more, Phone">View</a>' +
    '<a href="/buy" aria-label="Buy, Phone">Buy</a><a href="/shop">Shop phones</a><button disabled>Buy</button>');
  assert.equal(a.profile, 'store');
  assert.equal(a.metrics.ctaButtonCount, 3);
  assert.equal(a.pillars.conversion.score, 100);
  assert.ok(!JSON.stringify(a.recommendations).includes('Get Quote'));
  assert.ok(!a.checks.some(c => c.id === 'chk_click_to_call'));
});

test('software, services and informational pages use distinct goals', () => {
  const html = '<a href="/plans">Pricing</a><button>Start free trial</button>';
  const a = page(html);
  assert.equal(a.profile, 'software');
  assert.equal(a.pillars.conversion.score, 100);
  assert.equal(page('<a href="/book">Book an appointment</a>').profile, 'service');
  assert.equal(page('<a href="/post">Learn more</a>').profile, 'general');
  const manual = parseHtmlAndAnalyze(html, a.url, 200, {}, 'service');
  assert.equal(manual.profileSource, 'manual');
  assert.deepEqual(pageHistory([manual, a], manual), [manual]);
});

test('decorative and low-information alt attributes receive separate treatment', () => {
  const alt = (value: string) => page('<img alt="' + value + '">').checks.find(c => c.id === 'chk_img_alt');
  assert.equal(alt('')?.status, 'passed');
  assert.equal(alt('photo.png')?.status, 'warning');
  assert.equal(alt('Blue hiking shoe')?.status, 'passed');
});

test('response median is robust to a slow first request', () => {
  assert.equal(median([3722, 110, 115]), 115);
  assert.equal(median([40, 50]), 45);
  assert.equal(median([900]), 900);
});

test('Google metrics distinguish missing data, lab score and field percentiles', () => {
  assert.match(labSummary({}), /unavailable/);
  assert.match(labSummary({ lighthouseResult: { categories: { performance: { score: 0.81 } } } }), /81\/100/);
  assert.match(fieldSummary({ record: { metrics: { cumulative_layout_shift: { percentiles: { p75: '0.00' } } } } }), /CLS 0.00/);
  assert.match(fieldSummary({}), /unavailable/);
});

test('export creates an actual PDF from a live-format report', async () => {
  const buffer = await new Promise<Buffer>(resolve => reportPdf(page('<button>Buy</button>')).getBuffer(resolve));
  assert.equal(buffer.subarray(0, 5).toString(), '%PDF-');
});

test('hosting pages surface plan selection separately from domain sales', () => {
  const html = '<meta name="description" content="Managed web hosting and domains">' +
    '<a href="/domains">Buy a domain</a><a href="/pricing">Pricing</a><button>Get started</button>' +
    ['Premium', 'Unlimited', 'Pro'].map(tier =>
      '<a href="/cart" aria-label="Choose plan, 48 months ' + tier + ' plan">Choose plan</a>').join('') +
    '<button disabled>Choose plan</button><div hidden><a href="/cart">Select a plan</a></div>';
  const a = page(html);
  assert.equal(a.profile, 'hosting');
  assert.match(a.profileExplanation!, /High confidence/);
  assert.match(String(a.checks.find(c => c.id === 'chk_plan_selection')?.value), /^3 found:.*Premium.*Unlimited.*Pro/);
  assert.equal(a.actionExamples?.[0], 'Choose plan, 48 months Premium plan');
  assert.ok(!a.checks.some(c => c.id === 'chk_purchase'));
  const manual = parseHtmlAndAnalyze(html, a.url, 200, {}, 'software');
  assert.equal(manual.profile, 'software');
  assert.equal(manual.profileExplanation, 'Website type selected manually.');
});

test('hybrid sites require independent signals and get relevant recommendations', () => {
  const domain = '<a href="/domains">Buy a domain</a>';
  assert.equal(page(domain.repeat(10)).profile, 'general');
  assert.equal(page(domain + '<button>Start free trial</button><button>Pricing</button>').profile, 'software');
  const a = page('<h1>Cloud servers</h1><a href="#plans">View plans</a>');
  assert.equal(a.profile, 'hosting');
  assert.ok(a.recommendations.some(r => r.id === 'rec_plan_selection'));
  assert.equal(page('<h1>Cloud servers</h1><button>Select your plan</button>').profile, 'hosting');
  assert.equal(page('<button>Choose a plan</button><button>Pricing</button>').profile, 'software');
});

test('image positions count all images and distinguish missing and generic descriptions', () => {
  const a = page('<img alt=""><img alt="image"><img><img alt="product.png">');
  assert.match(a.recommendations.find(r => r.id === 'rec_alt_review')!.evidence!, /order: 2, 4/);
  assert.match(a.recommendations.find(r => r.id === 'rec_img_alt')!.evidence!, /order: 3/);
  assert.ok(a.limitations.some(line => line.includes('Only one comparable response')));
});
