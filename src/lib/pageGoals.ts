import type { AuditCheckItem, AuditRecommendation } from '@/types';

export const profiles = {
  hosting: 'Hosting / cloud',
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

const selectPlan = /^(?:choose|select|pick|purchase|buy) (?:an? |your |this |the )?(?:[\w-]+ ){0,2}plan\b/i;
const pricingLink = /\b(?:pricing|compare plans|view plans|see plans|all plans|plans and pricing)\b|^plans$/i;
const hosting = /\b(?:(?:web|cloud|website|managed|wordpress|vps|shared|dedicated|server) hosting|vps|virtual private servers?|cloud (?:servers?|infrastructure|computing)|dedicated servers?)\b/i;
const domainAction = /\b(?:buy|search|register|transfer|find|check) (?:a |your )?domains?\b/i;
const retail = /^(?:add to (?:bag|cart|basket)|shopping (?:cart|bag)|view cart|shop all|checkout)\b/i;

export function pageGoals(labels: string[], phone: boolean, contact: boolean, override?: Profile, context = '') {
  const matches = (pattern: RegExp) => labels.filter(label => pattern.test(label));
  const purchases = matches(buy).filter(t => !domainAction.test(t) && !selectPlan.test(t));
  const shopping = matches(shop);
  const signup = matches(trial);
  const pricing = matches(plans);
  const bookings = matches(service);
  const choices = matches(selectPlan);
  const prices = matches(pricingLink);
  const domains = matches(domainAction);
  const hostingTerms = hosting.test(context) || labels.some(t => hosting.test(t));
  const checkout = labels.some(t => retail.test(t));

  // Use independent kinds of evidence. Repeated links in menus and footers
  // must not accumulate votes for the same category.
  const signals: Record<Exclude<Profile, 'general'>, [boolean, string][]> = {
    hosting: [
      [hostingTerms, 'hosting terminology'],
      [domains.length > 0, 'domain services'],
      [choices.length > 0, 'plan selection'],
      [prices.length > 0, 'pricing links'],
    ],
    software: [
      [signup.some(t => !/trial|demo/i.test(t)), 'signup or onboarding'],
      [pricing.length > 0, 'plans or features'],
      [choices.length > 0, 'plan selection'],
      [signup.some(t => /trial|demo/i.test(t)), 'trial or demo offer'],
    ],
    store: [
      [purchases.length > 0, 'purchase controls'],
      [checkout, 'cart or checkout'],
      [shopping.length > 0, 'store navigation'],
    ],
    service: [
      [bookings.length > 0, 'booking or quote links'],
      [phone, 'phone contact'],
      [contact, 'written contact'],
    ],
  };
  const candidates = (Object.keys(signals) as (keyof typeof signals)[]).map(type => ({
    type, reasons: signals[type].filter(([matched]) => matched).map(([, reason]) => reason),
  })).filter(({ type, reasons }) => {
    if (type === 'hosting') return hostingTerms && reasons.length >= 2;
    if (type === 'software') return signup.some(t => /trial|demo/i.test(t)) || (!!(signup.length || choices.length) && reasons.length >= 2);
    if (type === 'store') return checkout || purchases.length > 0 || new Set(shopping.filter(t => /^shop\b/i.test(t))).size >= 2;
    return bookings.length > 0 || (phone && contact);
  }).sort((a, b) => b.reasons.length - a.reasons.length);
  const [best, second] = candidates;
  const profile = override ?? best?.type ?? 'general';
  const confidence = !best || best.reasons.length < 2 ? 'Low' :
    best.reasons.length >= 3 && best.reasons.length > (second?.reasons.length ?? 0) ? 'High' : 'Moderate';
  const explanation = override ? 'Website type selected manually.' :
    confidence + ' confidence. ' + (best ? 'Matched ' + best.reasons.join(', ') + '.' : 'No clear business type detected.');
  const checks: AuditCheckItem[] = [];
  const recommendations: AuditRecommendation[] = [];
  const add = (id: string, name: string, hits: string[], fix: string, optional = false) => {
    const examples = Array.from(new Set(hits)).slice(0, 3).map(s => s.slice(0, 52)).join(' / ');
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

  if (profile === 'hosting') {
    add('plan_selection', 'Plan selection', choices, 'Offer a clear Choose plan or Select plan control for each plan and verify that it opens the intended checkout.');
    add('hosting_prices', 'Pricing and plan comparison', prices, 'Link to plans and pricing so visitors can compare the service tiers.', true);
    if (domains.length) add('domain', 'Domain services', domains, '');
  } else if (profile === 'store') {
    add('purchase', 'Purchase actions', purchases, 'Check that shoppers can reach a product or checkout using Buy, Add to cart or Shop now.');
    add('browse', 'Product discovery', [...shopping, ...matches(explore)], 'Link to a category, product details or the store so shoppers can compare options.', true);
  } else if (profile === 'software') {
    add('signup', 'Signup, trial, demo or plan selection', labels.filter(t => trial.test(t) || selectPlan.test(t)), 'Link to a signup, trial or demo and explain what happens after the click.');
    add('plans', 'Plans and product information', pricing, 'Show pricing, features or documentation so visitors can evaluate the product.', true);
  } else if (profile === 'service') {
    add('click_to_call', 'Tap-to-call links', phone ? ['Phone link'] : [], 'If you accept calls, link your published business number with tel:.', true);
    add('contact_points', 'Direct written contact', contact ? ['Email link or possible enquiry form'] : [], 'Provide an email link or a short enquiry form and test delivery.', true);
    add('booking', 'Booking and enquiry actions', [...bookings, ...matches(/^contact us\b/i)], 'Link to a booking or enquiry flow with a descriptive label such as Request a quote.');
  } else {
    add('next', 'Navigation and next steps', labels, 'Link to related content or the next step with descriptive text.', true);
  }
  const primary = (label: string) => [selectPlan, buy, trial, service, domainAction].some(pattern => pattern.test(label));
  const actions = labels.filter(label => primary(label) || [shop, explore, pricingLink].some(pattern => pattern.test(label)))
    .sort((a, b) => Number(selectPlan.test(b)) - Number(selectPlan.test(a)) || Number(primary(b)) - Number(primary(a)));
  return { profile, explanation, checks, recommendations, actions };
}
