# SiteGrow

**[Open the SiteGrow website audit tool](https://sitegrow-nine.vercel.app/audit)**

The GitHub repository shows source code and this guide. Use the link above to run an audit online. GitHub Pages forwards visitors to the hosted app because the crawler requires a Node.js server.

SiteGrow checks one public web page for obstacles to purchases, signups, navigation and customer enquiries. It looks for phone and email links, likely enquiry forms, calls to action, search metadata, mobile viewport settings, image attributes, HTTPS and response speed.

## Run locally

Use Node.js 22 or 24 with npm. No database or API keys are required.

~~~sh
git clone https://github.com/G1OUL/sitegrow.git
cd sitegrow
npm ci
npm run dev
~~~

Open [SiteGrow on port 3221](http://127.0.0.1:3221/audit) on the computer running the server. Both development and production scripts use port 3221 so another project can keep using port 3000. A live scan needs outbound DNS and HTTP access. The three labeled demo businesses use sample data and work offline once the app is running.

## Check a page after publishing fixes

1. Enter a public URL, including the path to the page you want to improve. Avoid URLs containing private tokens or personal information.
2. Check the detected website type. Choose a manual override if the page has a different purpose. Open the dashboard and review the findings. Try each contact method yourself, especially on mobile.
3. Track work under Recommendations. Changing task status leaves the recorded measurements intact.
4. Publish your changes and select **Re-audit**. The dashboard shows the score difference and checks that changed status. The chart includes up to six scans ending at the selected report, matched by score version, website type and final URL including query string, excluding fragments. Older versions with editable scores remain in the archive and are excluded from new comparisons.
5. Open Reports to download a PDF or plain-text summary, export JSON or print. Review the URL and contents before sharing.

History and preferences live in this browser on this origin. Clearing site data removes them. A report URL alone does not transfer the data to another person. Scans run on demand. There are no scheduled scans, email alerts or paid tiers.

## Interpreting results

The server reads the returned HTML without running page scripts, rendering a mobile screen, clicking links or submitting forms. Client-rendered elements may be missed. An empty alt attribute can indicate a decorative image. Review whether that choice is appropriate. Response time includes network and redirect overhead and can vary between scans.

The score weights visitor actions at 35%, search at 25%, usability at 20% and technical health at 20%. Within a category, passes earn full credit, warnings half and failures zero. Automatic classification uses English control labels, headings and metadata. Hosting and cloud pages need hosting terminology alongside domain services, pricing or plan selection. Confidence describes how many signals agree and is not a statistical probability. The report lists matched signals and image positions in HTML order. Re-audits repeat automatic detection unless you chose a type manually. Version 4 starts a new comparison history because the scoring rules changed. Generic or missing image descriptions can affect the score. Empty alt text prompts a manual review. Scores do not predict revenue or confirm form delivery.

The crawler uses up to three GET requests per scan. The first supplies HTML. Follow-up requests stop after the headers. The median of successful samples includes network and redirect time. A failed repeat leaves the original scan available.

### Optional Google measurements

Select the Google checkbox in the audit form to send the final page URL without its query string to Google. This is off by default. Use only public URLs. PageSpeed measures a mobile lab run. CrUX shows mobile visitor percentiles when data exists for that URL. Neither changes the SiteGrow score. Missing data, timeouts and quota errors are reported separately.

Set PAGESPEED_API_KEY and CRUX_API_KEY on the server in .env.local or the hosting dashboard and restart. Enable the corresponding APIs on the keys. PageSpeed can also be attempted without a key. CrUX requires one. Keep keys out of client code and version control.

## Verification

~~~sh
npm test
npm run typecheck
npm run build
npm run test:live
~~~

The first command runs offline regression tests. The live suite starts the production build on port 3217, checks the app routes, audits example.com and verifies rejection of invalid destinations. Use npm start to serve the production build normally.

## Hosting

Use a Node.js runtime with outbound access. POST /api/audit accepts JSON such as {"url":"https://example.com/"}. Only public HTTP and HTTPS pages on default ports are supported. The server checks redirect destinations and socket DNS results, limits redirects to four and limits the decoded response to 2 MiB. The HTTP request and body share an eight-second deadline. DNS preflight may take additional time.

Before offering unrestricted access, configure request rate limits and outbound network restrictions on your host. The application has no built-in user authentication or per-user quotas.

[MIT license](LICENSE)
