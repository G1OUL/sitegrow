import type { AuditCheckItem, AuditRecommendation } from '@/types';

export const profiles = {
  store: 'Online store',
  software: 'Software / SaaS',
  service: 'Service business',
  general: 'General / content',
};
export type Profile = keyof typeof profiles;

export function isProfile(value: unknown): value is Profile {
  return typeof value === 'string' && Object.hasOwn(profiles, value);
}

const buy = /\b(buy|pre[- ]?order|add to (bag|cart|basket)|check ?out|shop now)\b/i;
const shop = /^(?:shop|store|shopping bag|cart|view cart|products?|browse collection)\b/i;
const trial = /\b(sign ?up|start (a |your )?(free )?trial|try (it |for )?free|get started|request (a )?demo|book (a )?demo|create (an )?account)\b/i;
const plans = /\b(pricing|plans|compare plans|features|documentation|docs|integrations)\b/i;
const service = /\b(call (now|us)|(?:get|request) (?:a |an )?(?:free )?(?:quote|estimate)|book (?:now|an? appointment)|free (?:consultation|estimate)|schedule (?:a )?(?:call|appointment)|enquire now)\b/i;
const explore = /^(learn more|read more|explore|discover|view details|see more|more information|find out more|download|search|subscribe|contact us)\b/i;

export function pageGoals(labels: string[], phone: boolean, contact: boolean, override?: Profile) {
  const matches = (pattern: RegExp) => labels.filter(label => pattern.test(label));
  const purchases = matches(buy);
  const shopping = matches(shop);
  const signup = matches(trial);
  const pricing = matches(plans);
  const bookings = matches(service);
  const detected: Profile = purchases.length || shopping.some(t => /\b(cart|bag|shop all)\b/i.test(t)) || shopping.filter(t => /^shop\b/i.test(t)).length >= 2
    ? 'store' : (signup.length && pricing.length) || signup.some(t => /trial|demo/i.test(t))
    ? 'software' : bookings.length || (phone && contact) ? 'service' : 'general';
  const profile = override ?? detected;
  const checks: AuditCheckItem[] = [];
  const recommendations: AuditRecommendation[] = [];
  const add = (id: string, name: string, hits: string[], fix: string, optional = false) => {
    const examples = Array.from(new Set(hits)).slice(0, 3).map(s => s.slice(0, 52)).join(', ');
    const evidence = hits.length ? hits.length + ' found: ' + examples : 'No matching control in the returned HTML.';
    checks.push({
      id: 'chk_' + id, category: 'conversion', name, type: 'measured',
      status: hits.length ? 'passed' : optional ? 'warning' : 'failed',
      value: evidence, details: hits.length ? evidence : fix,
    });
    if (!hits.length) recommendations.push({
      id: 'rec_' + id, title: 'Review ' + name.toLowerCase(), category: 'conversion',
      severity: optional ? 'low' : 'high', status: 'open', impactScore: optional ? 4 : 12,
      whatIsIt: evidence, whyItMatters: 'Visitors need a clear next step on this page.',
      howToFix: fix, evidence: name + ' - ' + evidence,
    });
  };

  if (profile === 'store') {
    add('purchase', 'Purchase actions', purchases, 'Check that shoppers can reach a product or checkout using Buy, Add to cart or Shop now.');
    add('browse', 'Product discovery', [...shopping, ...matches(explore)], 'Link to a category, product details or the store so shoppers can compare options.', true);
  } else if (profile === 'software') {
    add('signup', 'Signup, trial or demo', signup, 'Link to a signup, trial or demo and explain what happens after the click.');
    add('plans', 'Plans and product information', pricing, 'Show pricing, features or documentation so visitors can evaluate the product.', true);
  } else if (profile === 'service') {
    add('click_to_call', 'Tap-to-call links', phone ? ['Phone link'] : [], 'If you accept calls, link your published business number with tel:.', true);
    add('contact_points', 'Direct written contact', contact ? ['Email link or possible enquiry form'] : [], 'Provide an email link or a short enquiry form and test delivery.', true);
    add('booking', 'Booking and enquiry actions', [...bookings, ...matches(/^contact us\b/i)], 'Link to a booking or enquiry flow with a descriptive label such as Request a quote.');
  } else {
    add('next', 'Navigation and next steps', labels, 'Link to related content or the next step with descriptive text.', true);
  }
  const actions = labels.filter(label => [buy, shop, trial, service, explore].some(pattern => pattern.test(label)))
    .sort((a, b) => Number(buy.test(b) || trial.test(b) || service.test(b)) -
      Number(buy.test(a) || trial.test(a) || service.test(a)));
  return { profile, checks, recommendations, actions };
}
