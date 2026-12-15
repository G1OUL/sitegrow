import { pageGoals, profiles, type Profile } from './pageGoals';
import { load } from 'cheerio/slim';
import type {
  AuditResult, 
  AuditCheckItem, 
  AuditRecommendation, 
  IssueCategory
} from '@/types';
import { extractDomain } from './utils';

export function parseHtmlAndAnalyze(
  html: string,
  targetUrl: string,
  responseTimeMs: number,
  headers: Record<string, string> = {},
  override?: Profile,
  responseSamples = [responseTimeMs]
): AuditResult {
  const domain = extractDomain(targetUrl);
  const isHttps = targetUrl.startsWith('https://');
  const htmlSizeBytes = new Blob([html]).size;

  const $ = load(html);
  $('script, style, template, noscript').remove();
  const normalize = (text: string) => text.replace(/\s+/g, ' ').trim();
  const titleTag = normalize($('title').first().text());
  const titleLength = titleTag.length;
  const metaDescription = $('meta[name="description" i]').attr('content')?.trim() || '';
  const metaDescriptionLength = metaDescription.length;
  const viewport = $('meta[name="viewport" i]').attr('content') || '';
  const hasViewport = /(?:^|[,;\s])width\s*=\s*device-width(?:$|[,;\s])/i.test(viewport);
  const canonicalUrl = $('link[rel~="canonical" i]').attr('href')?.trim();
  const hasCanonical = Boolean(canonicalUrl);
  const headings = $('h1');
  const h1Count = headings.length;
  const h1Text = normalize(headings.first().text()) || undefined;
  const images = $('img').toArray();
  const imagesCount = images.length;
  const missing: number[] = [];
  const generic: number[] = [];
  let emptyAlt = 0;
  images.forEach((image, index) => {
    const alt = image.attribs.alt?.trim();
    if (alt === undefined) missing.push(index + 1);
    else if (!alt) emptyAlt++;
    else if (/^(?:image|picture|photo|img|banner|[^ ]+\.(?:png|jpe?g|webp|gif|svg))$/i.test(alt)) generic.push(index + 1);
  });
  const imagesMissingAltCount = missing.length;
  const genericAlt = generic.length;
  const imagePositions = (indices: number[]) => ' Image positions in HTML order: ' +
    indices.slice(0, 10).join(', ') + (indices.length > 10 ? '...' : '.');

  const links = $('a[href]').toArray().map(el => el.attribs.href.trim());
  const hasClickToCall = links.some(link => /^tel:\s*\+?\d/i.test(link));
  const hasEmailLink = links.some(link => /^mailto:[^?\s]+@[^?\s]+/i.test(link));
  const hasContactForm = $('form').toArray().some(form => {
    const fields = $(form).find('input, textarea').not('[disabled], [type=hidden]');
    if (fields.is('[type=password], [type=search]')) return false;
    return fields.is('textarea, [type=tel], [name*=message i]') ||
      (fields.is('[type=email], [name*=email i]') && fields.is('[name*=name i]'));
  });

  const labels = $('button, a[href], input[type=submit]').not('[disabled], [aria-disabled=true]')
    .toArray().filter(el => !$(el).closest('[hidden], [aria-hidden=true]').length)
    .map(el => normalize($(el).attr('aria-label') || $(el).attr('value') || $(el).text() || $(el).find('img').attr('alt') || ''))
    .filter(Boolean);
  const context = [titleTag, metaDescription, h1Text, $('h2').text()].join(' ');
  const goals = pageGoals(labels, hasClickToCall, hasEmailLink || hasContactForm, override, context);
  const ctaButtonCount = goals.actions.length;
  const timingEvidence = responseSamples.length + ' successful request(s) in ms: ' + responseSamples.join(', ');
  const hasOpenGraph = ['og:title', 'og:image'].every(property =>
    Boolean($('meta[property="' + property + '" i]').attr('content')?.trim()));

  // Security Headers
  let securityHeadersCount = 0;
  if (headers['strict-transport-security'] || headers['Strict-Transport-Security']) securityHeadersCount++;
  if (headers['x-content-type-options'] || headers['X-Content-Type-Options']) securityHeadersCount++;
  if (headers['x-frame-options'] || headers['X-Frame-Options'] || headers['content-security-policy']) securityHeadersCount++;

  // Assemble checks
  const checks: AuditCheckItem[] = [
    ...goals.checks,

    // 2. SEO Checks (Measured)
    {
      id: 'chk_title',
      name: 'Page Title Tag Length & Clarity',
      category: 'seo',
      type: 'measured',
      status: titleLength >= 35 && titleLength <= 65 ? 'passed' : titleLength > 0 ? 'warning' : 'failed',
      value: titleTag ? `"${titleTag}" (${titleLength} chars)` : 'Missing <title> tag',
      expected: 'Aim for a descriptive title. Length is a guideline.',
      details: titleLength === 0 
        ? 'Missing <title> tag. Search engines cannot index your page effectively.'
        : titleLength < 35 
        ? 'Short title. Check if it identifies the page clearly.'
        : titleLength > 65 
        ? 'Title exceeds 65 characters and may be truncated with an ellipsis (...) in Google search results.'
        : 'Title tag length is within the optimal 35-65 character display range.',
    },
    {
      id: 'chk_meta_desc',
      name: 'Meta Description Tag',
      category: 'seo',
      type: 'measured',
      status: metaDescriptionLength >= 100 && metaDescriptionLength <= 160 ? 'passed' : metaDescriptionLength > 0 ? 'warning' : 'failed',
      value: metaDescription ? `${metaDescriptionLength} characters` : 'No meta description found',
      expected: '100-160 characters describing your offer and encouraging search clicks',
      details: metaDescriptionLength === 0
        ? 'No meta description found. Google will generate an arbitrary snippet that may fail to attract clicks.'
        : metaDescriptionLength < 100
        ? 'Meta description is under 100 characters. Expand it to summarize your unique value proposition.'
        : metaDescriptionLength > 160
        ? 'Meta description exceeds 160 characters and may be clipped in search results.'
        : 'Meta description tag is present with ideal length for search engine result snippets.',
    },
    {
      id: 'chk_h1',
      name: 'Primary Headline (H1 Tag Structure)',
      category: 'seo',
      type: 'measured',
      status: h1Count === 1 ? 'passed' : h1Count === 0 ? 'failed' : 'warning',
      value: h1Count === 1 ? `1 H1: "${h1Text || 'Heading 1'}"` : `${h1Count} H1 tags detected`,
      expected: 'Exactly 1 H1 tag per page declaring the core business proposition',
      details: h1Count === 0
        ? 'No <h1> tag detected. H1 tags give search engines the primary topical focus of your page.'
        : h1Count > 1
        ? `Found ${h1Count} H1 tags. Best practice is exactly one <h1> representing your primary service statement.`
        : 'Single, clear <h1> tag detected.',
    },
    {
      id: 'chk_canonical',
      name: 'Canonical URL Tag',
      category: 'seo',
      type: 'measured',
      status: hasCanonical ? 'passed' : 'warning',
      value: canonicalUrl ? 'Configured' : 'Missing',
      expected: 'rel="canonical" declared to prevent duplicate content splitting',
      details: hasCanonical
        ? 'Canonical URL tag properly declared.'
        : 'Missing rel="canonical" tag. If your site is accessible via both http/https or www/non-www, SEO juice may be split.',
    },

    // 3. Usability & Accessibility (Measured & Estimated)
    {
      id: 'chk_viewport',
      name: 'Mobile Viewport Meta Configuration',
      category: 'usability',
      type: 'measured',
      status: hasViewport ? 'passed' : 'failed',
      value: hasViewport ? 'Configured (width=device-width)' : 'Missing viewport tag',
      expected: 'meta name="viewport" content="width=device-width, initial-scale=1"',
      details: hasViewport
        ? 'Mobile viewport tag detected. Page adjusts layout for smartphones and tablets.'
        : 'Missing mobile viewport tag. Mobile phones will render the desktop site zoomed out, making text unreadable.',
    },
    {
      id: 'chk_img_alt',
      name: 'Image Accessibility & Alt Text',
      category: 'usability',
      type: 'measured',
      status: imagesMissingAltCount > 2 ? 'failed' : imagesMissingAltCount || genericAlt ? 'warning' : 'passed',
      value: imagesCount + ' images, ' + imagesMissingAltCount + ' missing alt, ' + emptyAlt + ' empty, ' + genericAlt + ' generic',
      details: 'Empty alt may be appropriate for decoration. Check image purpose manually. Generic descriptions and filenames need review.',
    },

    // 4. Performance & Core Signals (Measured & Estimated)
    {
      id: 'chk_latency',
      name: responseSamples.length === 1 ? 'Time to response headers (single sample)' : 'Median time to response headers',
      category: 'performance',
      type: 'measured',
      status: responseTimeMs < 400 ? 'passed' : responseTimeMs < 900 ? 'warning' : 'failed',
      value: `${responseTimeMs} ms`,
      expected: 'Under 400ms for fast initial page load',
      details: timingEvidence + '. Includes network and redirect time.',
    },
    {
      id: 'chk_html_size',
      name: 'Decoded HTML size',
      category: 'performance',
      type: 'measured',
      status: htmlSizeBytes < 100000 ? 'passed' : htmlSizeBytes < 300000 ? 'warning' : 'failed',
      value: `${Math.round(htmlSizeBytes / 1024)} KiB`,
      expected: 'Under 100 KB initial HTML payload',
      details: htmlSizeBytes < 100000
        ? `Clean HTML footprint (${Math.round(htmlSizeBytes / 1024)} KB).`
        : `Large HTML payload (${Math.round(htmlSizeBytes / 1024)} KB). Check for bloated inline styles or scripts.`,
    },
    {
      id: 'chk_https',
      name: 'SSL/TLS Encryption Security',
      category: 'security',
      type: 'measured',
      status: isHttps ? 'passed' : 'failed',
      value: isHttps ? 'HTTPS Secure' : 'Insecure HTTP',
      expected: 'HTTPS with active SSL certificate',
      details: isHttps
        ? 'Website traffic is encrypted using HTTPS.'
        : 'Website is served over unencrypted HTTP. Modern browsers will display "Not Secure" warning to your prospective clients.',
    },
  ];

  // Generate Prioritized Actionable Recommendations
  const recommendations: AuditRecommendation[] = [...goals.recommendations];

  if (emptyAlt && !genericAlt) {
    recommendations.push({
      id: 'rec_decorative', title: 'Confirm which images are decorative', category: 'usability',
      severity: 'low', status: 'open', impactScore: 2,
      evidence: emptyAlt + ' of ' + imagesCount + ' images have an empty alt attribute.',
      whatIsIt: 'An empty attribute can be intentional. This manual review does not lower the score.',
      whyItMatters: 'A product image may communicate a detail missing from the text around it.',
      howToFix: 'Keep empty alt text for decoration. Describe informative images when nearby text does not convey the same information.',
    });
  }

  if (htmlSizeBytes >= 100000) {
    recommendations.push({
      id: 'rec_html_size', title: 'Review the HTML payload', category: 'performance',
      severity: htmlSizeBytes >= 300000 ? 'medium' : 'low', status: 'open', impactScore: 4,
      evidence: Math.round(htmlSizeBytes / 1024) + ' KiB of decoded HTML, excluding external assets.',
      whatIsIt: 'The page contains a large amount of markup or inline data.',
      whyItMatters: 'Large documents can take longer to parse, especially on mobile devices.',
      howToFix: 'Compare transferred and decoded sizes in the Network panel. Look for repeated markup or embedded data before removing content.',
    });
  }

  if (genericAlt) {
    recommendations.push({
      id: 'rec_alt_review', title: 'Review generic image descriptions', category: 'usability',
      severity: 'medium', status: 'open', impactScore: 5,
      evidence: genericAlt + ' image(s) use generic text or a filename.' + imagePositions(generic),
      whatIsIt: 'Some descriptions provide little context.',
      whyItMatters: 'People using screen readers need the meaning of each informative image.',
      howToFix: 'Describe each informative image in context. Keep empty alt text for purely decorative images.',
    });
  }

  // Rec 2: Mobile Viewport
  if (!hasViewport) {
    recommendations.push({
      id: 'rec_viewport',
      title: 'Configure Mobile Viewport Meta Tag',
      category: 'usability',
      severity: 'critical',
      status: 'open',
      impactScore: 20,
      whatIsIt: 'Your website does not declare how smartphones should scale and format page dimensions.',
      whyItMatters: 'Without this tag, mobile phones render your website as an unreadable miniature desktop site. Google penalizes non-mobile-friendly sites in mobile search rankings.',
      howToFix: 'Add the standard viewport tag inside the <head> element of your HTML template.',
      codeSnippet: `<meta name="viewport" content="width=device-width, initial-scale=1.0">`,
      cmsGuide: 'Modern CMS platforms include this automatically. If you are using a custom theme, ensure your header.php or HTML layout has this meta tag inside <head>.',
      evidence: 'Missing <meta name="viewport" content="width=device-width...">'
    });
  }

  // Rec 3: HTTPS Security
  if (!isHttps) {
    recommendations.push({
      id: 'rec_https',
      title: 'Enable HTTPS with an SSL Certificate',
      category: 'security',
      severity: 'critical',
      status: 'open',
      impactScore: 16,
      whatIsIt: 'Your site uses plain HTTP instead of encrypted HTTPS.',
      whyItMatters: 'Chrome and Safari display a prominent red "Not Secure" warning to every visitor, which immediately scares away potential customers.',
      howToFix: 'Install a free SSL certificate (e.g., Let’s Encrypt or via your web host) and redirect all HTTP traffic to HTTPS.',
      codeSnippet: `# .htaccess Apache HTTPS redirect\nRewriteEngine On\nRewriteCond %{HTTPS} off\nRewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]`,
      cmsGuide: 'Most web hosts (Cloudflare, Namecheap, SiteGround, WP Engine) provide 1-click free Let\'s Encrypt SSL. Turn on "Force HTTPS" in your hosting dashboard.',
      evidence: `Accessed via ${targetUrl.split('://')[0].toUpperCase()}`
    });
  }

  // Rec 4: Missing Alt Text
  if (imagesMissingAltCount > 0) {
    recommendations.push({
      id: 'rec_img_alt',
      title: `Add Descriptive Alt Text to ${imagesMissingAltCount} Image(s)`,
      category: 'usability',
      severity: imagesMissingAltCount > 3 ? 'high' : 'medium',
      status: 'open',
      impactScore: 8,
      whatIsIt: `${imagesMissingAltCount} of your images are missing an "alt" description attribute.`,
      whyItMatters: 'Screen readers for visually impaired visitors rely on alt text to describe content. Furthermore, Google Image Search uses alt text to index local service photos.',
      howToFix: 'Add short, descriptive phrases to the alt attribute of each image describing what the photo shows and its relevance.',
      codeSnippet: `<!-- Before: -->\n<img src="team-photo.jpg">\n\n<!-- After: -->\n<img src="team-photo.jpg" alt="Friendly team at Apex Dental Clinic in Austin">\n`,
      cmsGuide: 'In WordPress, click any image in the Media Library or page editor and fill in the "Alternative Text" field in the sidebar.',
      evidence: `Found ${imagesMissingAltCount} <img> tag(s) with missing alt attributes.` + imagePositions(missing)
    });
  }

  if (metaDescriptionLength < 100 || metaDescriptionLength > 160) {
    recommendations.push({
      id: 'rec_meta_desc', category: 'seo', status: 'open', impactScore: metaDescription ? 3 : 9,
      title: metaDescription ? 'Review the search snippet' : 'Add a page description',
      severity: metaDescription ? 'low' : 'medium',
      whatIsIt: 'Description length: ' + metaDescriptionLength + ' characters.',
      whyItMatters: 'Search engines can shorten or rewrite the snippet.',
      howToFix: 'Summarize the page in plain language and put its most useful detail first. Treat 100-160 characters as a guideline.',
      evidence: metaDescription ? metaDescription.slice(0, 120) + (metaDescription.length > 120 ? '...' : '') : 'No meta description found.',
    });
  }

  // Rec 6: H1 Structure
  if (h1Count !== 1) {
    recommendations.push({
      id: 'rec_h1',
      title: h1Count === 0 ? 'Add a Clear Primary H1 Headline' : `Consolidate ${h1Count} H1 Tags into a Single Main Headline`,
      category: 'seo',
      severity: 'high',
      status: 'open',
      impactScore: 10,
      whatIsIt: h1Count === 0 
        ? 'Your page lacks an <h1> tag to communicate the primary theme.'
        : `Your page has ${h1Count} separate <h1> tags, diluting the main topic.`,
      whyItMatters: 'Search engines give significant weight to the H1 heading when determining what your business provides. Visitors also decide within 3 seconds whether they are in the right place.',
      howToFix: 'Use exactly one <h1> containing your main value proposition, and format supporting sections with <h2> and <h3>.',
      codeSnippet: `<h1>Your page topic</h1>\n<p>Summarize the page here.</p>`,
      cmsGuide: 'Ensure only the main page headline is set to "Heading 1" in your visual builder. Change subheadings to "Heading 2".',
      evidence: `Found ${h1Count} <h1> tag(s).`
    });
  }

  if (responseTimeMs >= 900) {
    recommendations.push({
      id: 'rec_latency', title: 'Investigate slow initial responses', category: 'performance',
      severity: responseSamples.length < 2 ? 'low' : 'medium', status: 'open', impactScore: 7,
      whatIsIt: 'Observed median time to response headers was ' + responseTimeMs + ' ms.',
      whyItMatters: 'Network conditions, redirects and caching can affect these timings.',
      howToFix: 'Repeat from a second network and compare server logs before changing hosting or caching.',
      evidence: timingEvidence,
    });
  }

  // Rec 9: Open Graph
  if (!hasOpenGraph) {
    recommendations.push({
      id: 'rec_og',
      title: 'Add Open Graph Social Preview Meta Tags',
      category: 'seo',
      severity: 'low',
      status: 'open',
      impactScore: 5,
      whatIsIt: 'The page is missing an Open Graph title or image.',
      whyItMatters: 'Social platforms may choose unintended text or images when the page is shared.',
      howToFix: 'Include og:title, og:description, and og:image tags pointing to a high-resolution 1200x630 graphic.',
      codeSnippet: `<meta property="og:title" content="${titleTag || domain}">\n<meta property="og:description" content="${metaDescription || 'Describe this page'}">\n<meta property="og:image" content="https://${domain}/og-preview.jpg">`,
      cmsGuide: 'In Yoast SEO or Squarespace "Social Image", upload your 1200x630px business image.',
      evidence: 'Missing property="og:title" or property="og:image"'
    });
  }

  // Rec 10: Canonical Tag
  if (!hasCanonical) {
    recommendations.push({
      id: 'rec_canonical',
      title: 'Specify a rel="canonical" Link Tag',
      category: 'seo',
      severity: 'low',
      status: 'open',
      impactScore: 4,
      whatIsIt: 'No canonical URL tag is declared on this page.',
      whyItMatters: 'Prevents search engines from seeing https://domain.com and https://www.domain.com as duplicate content.',
      howToFix: 'Add the self-referencing canonical link tag into <head>.',
      codeSnippet: `<link rel="canonical" href="${targetUrl}">`,
      evidence: 'No <link rel="canonical"> detected'
    });
  }

  // Calculate Pillar Scores
  const calculatePillarScore = (category: IssueCategory): { score: number; passedCount: number; totalChecks: number } => {
    const categoryChecks = checks.filter(c => (c.category === category || (category === 'performance' && c.category === 'security')) && c.type !== 'unavailable');
    if (categoryChecks.length === 0) return { score: 0, passedCount: 0, totalChecks: 0 };
    
    let totalPoints = 0;
    let earnedPoints = 0;

    for (const c of categoryChecks) {
      totalPoints += 10;
      if (c.status === 'passed') {
        earnedPoints += 10;
      } else if (c.status === 'warning') {
        earnedPoints += 5;
      } else if (c.status === 'failed') {
        earnedPoints += 0;
      }
    }

    const calculated = Math.round((earnedPoints / totalPoints) * 100);
    const passedCount = categoryChecks.filter(c => c.status === 'passed').length;
    return {
      score: calculated,
      passedCount,
      totalChecks: categoryChecks.length,
    };
  };

  const convPillar = calculatePillarScore('conversion');
  const seoPillar = calculatePillarScore('seo');
  const usabPillar = calculatePillarScore('usability');
  const perfPillar = calculatePillarScore('performance');

  // Overall Weighted Score
  const overallScore = Math.round(
    convPillar.score * 0.35 +
    seoPillar.score * 0.25 +
    usabPillar.score * 0.20 +
    perfPillar.score * 0.20
  );

  return {
    id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    url: targetUrl,
    cleanUrl: domain,
    siteName: titleTag.split(/[-|–:]/)[0].trim().slice(0, 100) || domain,
    timestamp: new Date().toISOString(),
    overallScore,
    auditVersion: 4,
    profileExplanation: goals.explanation,
    profile: goals.profile,
    profileSource: override ? 'manual' : 'automatic',
    actionExamples: Array.from(new Set(goals.actions)).slice(0, 6).map(t => t.slice(0, 64)),
    responseSamples,
    isDemo: false,
    pillars: {
      conversion: {
        score: convPillar.score,
        label: profiles[goals.profile] + ' actions',
        passedCount: convPillar.passedCount,
        totalChecks: convPillar.totalChecks,
        statusText: convPillar.score >= 80 ? 'Relevant actions detected' : 'Review visitor actions',
      },
      seo: {
        score: seoPillar.score,
        label: 'Search & Organic Discovery',
        passedCount: seoPillar.passedCount,
        totalChecks: seoPillar.totalChecks,
        statusText: seoPillar.score >= 80 ? 'Strong search foundation' : 'Key metadata missing',
      },
      usability: {
        score: usabPillar.score,
        label: 'Mobile Experience & Accessibility',
        passedCount: usabPillar.passedCount,
        totalChecks: usabPillar.totalChecks,
        statusText: usabPillar.score >= 80 ? 'Basic markup checks passed' : 'Usability barriers present',
      },
      performance: {
        score: perfPillar.score,
        label: 'Speed & Technical Health',
        passedCount: perfPillar.passedCount,
        totalChecks: perfPillar.totalChecks,
        statusText: perfPillar.score >= 80 ? 'Swift response time' : 'Latency optimizations needed',
      },
    },
    metrics: {
      responseTimeMs,
      htmlSizeBytes,
      isHttps,
      h1Count,
      h1Text,
      titleTag,
      titleLength,
      metaDescription,
      metaDescriptionLength,
      hasViewport,
      imagesCount,
      imagesMissingAltCount,
      hasClickToCall,
      hasEmailLink,
      hasContactForm,
      ctaButtonCount,
      hasCanonical,
      canonicalUrl,
      hasOpenGraph,
      securityHeadersCount,
    },
    checks,
    recommendations: recommendations.sort((a, b) => {
      const rank = { critical: 0, high: 1, medium: 2, low: 3, good: 4 };
      return rank[a.severity] - rank[b.severity];
    }),
    limitations: [
      ...(responseSamples.length === 1 ? ['Only one comparable response was available. Repeat the scan before drawing conclusions about speed.'] : []),
      'Website type and action matching use English wording. Check the selected profile and verify the original page.',
      'Only the returned HTML is inspected. Forms and links are detected but never submitted or clicked.',
      'Timing samples include network overhead. Field and lab metrics are separate from the score.',
      'Gated portals, multi-step checkout funnels, and JavaScript-heavy SPAs may require connected browser emulation.'
    ],
  };
}
