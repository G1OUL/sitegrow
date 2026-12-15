import { googleMetrics, median, sampleTimes } from '@/lib/performance';
import { isProfile } from '@/lib/pageGoals';
import { NextRequest, NextResponse } from 'next/server';
import { parseHtmlAndAnalyze } from '@/lib/auditEngine';
import { 
  validateAndResolveUrl, 
  secureFetchWithRedirectValidation,
  readResponseTextWithLimit 
} from '@/lib/ssrfProtection';
import { SAMPLE_AUDITS } from '@/lib/sampleData';

export const maxDuration = 60;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, error: 'Malformed JSON payload.' },
        { status: 400 }
      );
    }

    const { url, profile, includeGoogle } = body || {};
    if (profile !== undefined && profile !== 'auto' && !isProfile(profile)) {
      return NextResponse.json({ success: false, error: 'Unknown website type.' }, { status: 400 });
    }

    if (!url || typeof url !== 'string' || !url.trim()) {
      return NextResponse.json(
        { success: false, error: 'A valid website URL is required.' },
        { status: 400 }
      );
    }

    // Fast-path for verified sample demo domains
    const cleanLower = url.toLowerCase().replace(/^(https?:\/\/)?(www\.)?/, '').split('/')[0];
    const demoMatch = SAMPLE_AUDITS.find(s => s.cleanUrl.toLowerCase() === cleanLower);
    if (demoMatch) {
      return NextResponse.json({
        success: true,
        audit: {
          ...demoMatch,
          id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          timestamp: new Date().toISOString(),
        },
      });
    }

    // SSRF Validation & DNS resolution check
    const validation = await validateAndResolveUrl(url);
    if (!validation.isValid || !validation.sanitizedUrl) {
      return NextResponse.json(
        { success: false, error: validation.error || 'Invalid or blocked URL.' },
        { status: 400 }
      );
    }

    // Execute secure fetch with redirect destination validation
    let fetchResult;
    try {
      fetchResult = await secureFetchWithRedirectValidation(validation.sanitizedUrl, {
        timeoutMs: 8000,
        maxRedirects: 4,
      });
    } catch (fetchErr: unknown) {
      const isAbort = (fetchErr as { name?: string })?.name === 'AbortError' || (fetchErr instanceof Error && fetchErr.name === 'TimeoutError');
      const errMsg = fetchErr instanceof Error ? fetchErr.message : String(fetchErr);
      
      const userMessage = isAbort
        ? 'Website took longer than 8 seconds to respond. The server may be down or experiencing extreme load.'
        : errMsg.includes('blocked') || errMsg.includes('internal') || errMsg.includes('private')
        ? errMsg
        : `Could not reach ${validation.sanitizedUrl}. Please check domain spelling or verify the site is publicly accessible.`;

      return NextResponse.json(
        { 
          success: false, 
          error: userMessage,
        },
        { status: isAbort ? 504 : errMsg.includes('blocked') ? 400 : 502 }
      );
    }

    const { response, finalUrl, responseTimeMs } = fetchResult;
    const statusCode = response.status;

    const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (!response.ok || (mime !== 'text/html' && mime !== 'application/xhtml+xml')) {
      await response.body?.cancel();
      const error = response.ok
        ? 'Enter a link to an HTML page.'
        : 'The website returned HTTP ' + statusCode + '. Check the page address and public access.';
      return NextResponse.json({ success: false, error }, { status: response.ok ? 415 : 502 });
    }

    let html = '';
    try {
      html = await readResponseTextWithLimit(response, 2 * 1024 * 1024);
    } catch (readErr: unknown) {
      if (readErr instanceof Error && ['AbortError', 'TimeoutError'].includes(readErr.name)) {
        return NextResponse.json({ success: false, error: 'Page download timed out.' }, { status: 504 });
      }
      return NextResponse.json(
        {
          success: false,
          error: readErr instanceof Error ? readErr.message : 'Failed to read website response within payload limits.',
        },
        { status: 413 }
      );
    }

    if (!html.trim()) {
      return NextResponse.json({ success: false, error: 'The page returned empty HTML.' }, { status: 502 });
    }

    // Extract headers for security analysis
    const headersRecord: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      headersRecord[key.toLowerCase()] = value;
    });

    // Run deep HTML and conversion check analyzer
    const [samples, google] = await Promise.all([
      sampleTimes(validation.sanitizedUrl, finalUrl, responseTimeMs),
      includeGoogle === true ? googleMetrics(finalUrl) : undefined,
    ]);
    const audit = parseHtmlAndAnalyze(html, finalUrl, median(samples), headersRecord,
      isProfile(profile) ? profile : undefined, samples);
    if (google) audit.googleResults = google;

    return NextResponse.json({
      success: true,
      audit,
    });
  } catch (error: unknown) {
    console.error('Audit API error:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: 'An unexpected internal error occurred while conducting the website audit.',
      },
      { status: 500 }
    );
  }
}
