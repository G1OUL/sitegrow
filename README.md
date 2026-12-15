# SiteGrow

SiteGrow audits a public web page to find obstacles to purchases, signups, bookings and enquiries. Enter a URL to get a score out of 100, the evidence behind each check and a prioritized list of fixes. After publishing changes, run another audit to see which checks improved.

**[Open the hosted audit tool](https://sitegrow-nine.vercel.app/audit)** · [Run the latest version locally](#run-locally) · [See example results](#example-results)

This guide describes the code on `main`. The hosted demo may run an earlier release. GitHub Pages forwards visitors to the hosted app because the crawler needs a Node.js server.

## Who uses SiteGrow?

- **Business owners** can check whether customers have a clear way to call, book or request a quote.
- **Developers and SEO specialists** can inspect page markup, prioritize fixes and compare scans after a release.
- **Freelancers and agencies** can prepare branded PDF reports for clients and export technical findings for developers.

## How an audit works

1. **Enter one public URL.** Include the path to the page you want to check. Avoid private tokens and personal information. To explore without contacting a live site, choose one of the three labeled demo businesses.
2. **Fetch the page.** The server validates the URL and network destination, checks redirects and reads the returned HTML. It makes up to two additional requests for timing, stopping after the headers.
3. **Identify the page's purpose.** SiteGrow uses rules based on English control labels, headings and metadata. The report explains which signals matched. If the category looks wrong, select a different website type and rerun the audit.
4. **Review the evidence.** The dashboard groups checks into four categories. Each recommendation explains the issue, why it matters and how to address it.
5. **Track and verify fixes.** Mark tasks as in progress or resolved under **Recommendations**. Task updates leave the measured score unchanged. Publish your fixes, then select **Re-audit** to measure their effect.
6. **Share the report.** Under **Reports**, download a PDF, plain-text summary or JSON export. Review the URL and findings before sending a file to someone else.

## What SiteGrow checks

The visitor actions depend on the page's purpose. For example, a hosting provider may sell domains and also offer monthly plans. SiteGrow checks plan selection separately from domain purchases.

| Website type | Examples of signals and checks |
| --- | --- |
| Hosting / cloud | Hosting terminology, plan selection, pricing comparisons and domain services |
| Online store | Buy buttons, shopping carts, checkout and product discovery |
| Software / SaaS | Signup, free trials, demo requests, plans and feature information |
| Service business | Tap-to-call links, email, likely enquiry forms, quotes and bookings |
| General / content | Labeled links and controls that help visitors take a next step |

Classification confidence describes how strongly the signals agree. It is a heuristic, not a statistical probability. Automatic re-audits reassess the page type. A manual selection stays in effect when you re-audit from the dashboard.

### How the score works

| Category | Weight | Evidence |
| --- | ---: | --- |
| Visitor actions | 35% | Controls relevant to the selected website type |
| Search and SEO | 25% | Page title, meta description, H1 structure and canonical URL |
| Mobile usability and accessibility | 20% | Mobile viewport and image alternative text |
| Performance and technical health | 20% | Response time, decoded HTML size and HTTPS |

Within each category, a pass earns full credit, a warning earns half and a failure earns zero. Unavailable checks are excluded. SiteGrow rounds each category to a whole number, applies the weights and rounds the total.

For example, the Hostinger scan below scored 100 for visitor actions, 100 for search, 75 for usability and 67 for technical health.

```text
100 × 0.35 + 100 × 0.25 + 75 × 0.20 + 67 × 0.20 = 88.4 → 88/100
```

## Example results

These snapshots came from local version 4 audits on December 15, 2026. Page content, redirects and network conditions can change the results. The scores use SiteGrow's own rules and do not predict revenue or represent Google ratings.

| Page | Detected type | Score | Evidence from the scan |
| --- | --- | ---: | --- |
| [Hostinger](https://www.hostinger.com/1) | Hosting / cloud | 88/100 | Three plan selectors, four pricing links and five generic image descriptions |
| [Apple](https://www.apple.com/) | Online store | 90/100 | Five purchase controls and 41 images with empty alt text for manual review |
| [Notion](https://www.notion.com/) | Software / SaaS | 97/100 | Demo requests, pricing links and feature information |

The Hostinger report identified images 7–11 in HTML order as having generic descriptions. It also flagged 799 KiB of decoded HTML. A useful next step is to inspect those five images and compare the transferred and decoded document sizes before changing the page. Only one comparable timing sample was available for that scan.

## What works today and what needs manual review

| Area | Current behavior |
| --- | --- |
| Live scans | One public page per audit. The server analyzes HTML without executing page scripts or rendering a mobile screen. JavaScript-generated controls may be missed. |
| Visitor journeys | SiteGrow detects controls in the markup. Test checkout, booking and form delivery yourself, especially on mobile. |
| Image accessibility | Missing or generic descriptions can lower the score. Empty alt text may be appropriate for decorative images. Review the image's purpose in context. |
| Performance | The median uses successful responses for the same final URL and includes network and redirect overhead. A single sample is flagged. HTML size excludes external images, scripts and stylesheets. |
| History | The chart shows up to six scans ending at the selected report. Comparisons require the same scoring version, page type and final URL, including the query string and excluding fragments. Version 4 starts a new comparison history. |
| Storage | Audits, task status and settings use browser local storage. Clearing site data removes them. A report link alone will not transfer a report to another device. |
| Optional integrations | Google PageSpeed and CrUX results appear separately when available. Neither affects the SiteGrow score. |

Potential next steps include browser-rendered audits, user accounts, cloud history, scheduled scans and email alerts. There are currently no subscriptions or built-in billing.

## Run locally

Use Node.js 22 or 24 with npm. Standard audits need outbound DNS and HTTP access. No database or API keys are required for the core checks.

```sh
git clone https://github.com/G1OUL/sitegrow.git
cd sitegrow
npm ci
npm run dev
```

Open [SiteGrow on port 3221](http://127.0.0.1:3221/audit) on the computer running the server. Both development and production scripts use port 3221 so other projects can keep using port 3000.

### Optional Google measurements

The Google checkbox is off by default. Selecting it sends the final public URL without its query string to Google.

- **PageSpeed Insights** provides a mobile lab score and, when available, Largest Contentful Paint. Requests without a key may hit quota limits.
- **Chrome UX Report (CrUX)** requires a key and sufficient page data. It reports mobile visitors' 75th-percentile measurements for loading, interaction and layout stability when available.

Enable the corresponding APIs and set `PAGESPEED_API_KEY` and `CRUX_API_KEY` in `.env.local` or your hosting dashboard. Restart the server. Keep keys out of client code and version control. Timeouts, missing data and quota errors leave the standard audit available.

## Technology and source code

| Component | Implementation |
| --- | --- |
| Interface | Next.js App Router, React, TypeScript, Tailwind CSS and Lucide |
| [Audit API](src/app/api/audit/route.ts) | Node.js route handler for `POST /api/audit`. Example request body `{"url":"https://example.com/"}` |
| [Network requests](src/lib/ssrfProtection.ts) | Undici, DNS validation, IP address filtering and redirect checks |
| [Analysis and scoring](src/lib/auditEngine.ts) | Cheerio HTML parsing and [page-specific rules](src/lib/pageGoals.ts) |
| [Performance](src/lib/performance.ts) | Repeated timing samples and optional Google measurements |
| [Reports](src/lib/reportPdf.ts) and [history](src/lib/history.ts) | pdfmake for PDF generation and browser local storage for saved audits |

## Verification and hosting

```sh
npm test
npm run typecheck
npm run build
npm run test:live
```

The first command runs offline regression tests. The live suite starts the production build on port 3217, checks application routes, audits example.com and verifies that invalid destinations are rejected. Run `npm start` to serve the production build normally.

Deploy to a Node.js environment with outbound access. The crawler accepts public HTTP and HTTPS URLs on default ports. It checks redirect destinations and socket DNS results, follows up to four redirects and limits the decoded response to 2 MiB. The initial HTTP request and body share an eight-second deadline. DNS preflight, repeat measurements and optional Google requests can add time.

Configure request rate limits and outbound network restrictions before offering unrestricted access. SiteGrow has no built-in authentication or per-user quotas.

## License

[MIT](LICENSE)
