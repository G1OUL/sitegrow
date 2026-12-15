import dns from 'dns';
import net from 'net';
import { formatUrl } from './utils';

import ipaddr from 'ipaddr.js';
import { Agent, fetch, type Response } from 'undici';

export function isPrivateIp(ip: string): boolean {
  if (!ipaddr.isValid(ip)) return true;
  const address = ipaddr.process(ip);
  return address.range() !== 'unicast' ||
    (address.kind() === 'ipv6' && (address.toByteArray()[0] & 0xe0) !== 0x20);
}

// Recheck DNS at socket connection time. Keep the hostname for TLS.
const publicDispatcher = new Agent({
  connect: {
    lookup(host, options, callback) {
      dns.lookup(host, { ...options, all: true }, (error, addresses) => {
        if (error || !addresses.length || addresses.some(a => isPrivateIp(a.address))) {
          callback(error || new Error('Non-public address blocked'), '', 0);
          return;
        }
        if (options.all) callback(null, addresses);
        else callback(null, addresses[0].address, addresses[0].family);
      });
    },
  },
});

/**
 * Validates a target URL structure, protocol, and resolves DNS to verify
 * all associated IP addresses are strictly public.
 */
export async function validateAndResolveUrl(rawUrl: string): Promise<{
  isValid: boolean;
  sanitizedUrl?: string;
  hostname?: string;
  error?: string;
}> {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { isValid: false, error: 'Website URL cannot be empty.' };
  }

  const cleaned = formatUrl(rawUrl.trim());

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return {
      isValid: false,
      error: 'Invalid URL format. Please enter a valid website address (e.g. example.com).',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      isValid: false,
      error: 'Only HTTP and HTTPS protocols are supported.',
    };
  }

  if (parsed.username || parsed.password || parsed.port) {
    return { isValid: false, error: 'Use a public URL without credentials on the default HTTP or HTTPS port.' };
  }
  parsed.hash = '';
  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');

  // Hostname string checks
  if (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0' ||
    hostname === '::1' ||
    hostname === '[::1]' ||
    hostname === '169.254.169.254' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.lan') ||
    hostname.endsWith('.test') ||
    hostname.endsWith('.localhost')
  ) {
    return {
      isValid: false,
      error: 'Private, internal, or loopback network addresses are blocked for security.',
    };
  }

  // If hostname is directly an IP address
  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      return {
        isValid: false,
        error: 'Private or internal IP addresses are blocked for security.',
      };
    }
  } else {
    // Perform live DNS lookup to prevent DNS Rebinding to internal networks
    try {
      const records = await dns.promises.lookup(hostname, { all: true });
      if (!records || records.length === 0) {
        return {
          isValid: false,
          error: `Could not resolve domain "${hostname}". Please check spelling.`,
        };
      }

      for (const rec of records) {
        if (isPrivateIp(rec.address)) {
          return {
            isValid: false,
            error: `Domain "${hostname}" resolves to a blocked internal or private IP address.`,
          };
        }
      }
    } catch (dnsErr: unknown) {
      return {
        isValid: false,
        error: `DNS resolution failed for "${hostname}". Domain may not exist.`,
      };
    }
  }

  return {
    isValid: true,
    sanitizedUrl: parsed.toString(),
    hostname,
  };
}

/**
 * Performs a secure HTTP request with explicit redirect validation.
 * Redirects are inspected so an external site cannot pivot the crawler
 * to an internal network (SSRF via HTTP 301/302).
 */
export async function secureFetchWithRedirectValidation(
  initialUrl: string,
  options: {
    timeoutMs?: number;
    maxRedirects?: number;
    userAgent?: string;
  } = {}
): Promise<{
  response: Response;
  finalUrl: string;
  responseTimeMs: number;
  redirectCount: number;
}> {
  const timeoutMs = options.timeoutMs ?? 8000;
  const maxRedirects = options.maxRedirects ?? 4;
  const userAgent =
    options.userAgent ??
    'Mozilla/5.0 (compatible; SiteGrowBot/1.0; +https://sitegrow.app)';

  let currentUrl = initialUrl;
  let redirectCount = 0;
  const startTime = Date.now();

  // Keep the deadline active through response body consumption.
  const signal = AbortSignal.timeout(timeoutMs);

  while (true) {
    // Validate current hop against SSRF & DNS Rebinding
    const validation = await validateAndResolveUrl(currentUrl);
    if (!validation.isValid || !validation.sanitizedUrl) {
      throw new Error(validation.error || 'Blocked invalid or unsafe URL in fetch chain.');
    }

    const hopResponse = await fetch(validation.sanitizedUrl, {
      method: 'GET',
      headers: {
        'User-Agent': userAgent,
        'Accept':
          'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal,
      dispatcher: publicDispatcher,
      redirect: 'manual', // Enforce manual inspection of redirects!
    });

    // Check if redirect
    if ([301, 302, 303, 307, 308].includes(hopResponse.status)) {
      const locationHeader = hopResponse.headers.get('location');
      if (!locationHeader) {
        // No location header provided, stop here
        return {
          response: hopResponse,
          finalUrl: validation.sanitizedUrl,
          responseTimeMs: Date.now() - startTime,
          redirectCount,
        };
      }

      await hopResponse.body?.cancel();
      redirectCount++;
      if (redirectCount > maxRedirects) {
        throw new Error(`Exceeded maximum allowed redirects (${maxRedirects}).`);
      }

      // Resolve next target URL relative to current hop
      const nextTarget = new URL(locationHeader, currentUrl).toString();

      // Continue to next hop in loop
      currentUrl = nextTarget;
      continue;
    }

    // Normal response (200, 404, etc.)
    const totalTimeMs = Date.now() - startTime;
    return {
      response: hopResponse,
      finalUrl: validation.sanitizedUrl,
      responseTimeMs: totalTimeMs,
      redirectCount,
    };
  }
}

/**
 * Safely reads response body text while enforcing a hard limit on total bytes.
 * Prevents memory exhaustion from large downloads, streaming responses, or gzip bombs.
 */
export async function readResponseTextWithLimit(
  response: Response,
  maxBytes: number = 2 * 1024 * 1024 // 2MB default limit
): Promise<string> {
  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredSize = parseInt(contentLengthHeader, 10);
    if (!isNaN(declaredSize) && declaredSize > maxBytes) {
      await response.body?.cancel();
      throw new Error(
        `Target document size (${Math.round(declaredSize / 1024)} KB) exceeds safety limit of ${Math.round(maxBytes / 1024)} KB.`
      );
    }
  }

  if (!response.body) {
    const text = await response.text();
    if (new Blob([text]).size > maxBytes) {
      throw new Error(`Target document payload exceeds safety limit of ${Math.round(maxBytes / 1024)} KB.`);
    }
    return text;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.length;
        if (totalBytes > maxBytes) {
          await reader.cancel();
          throw new Error(
            `Target document payload exceeds safety limit of ${Math.round(maxBytes / 1024)} KB.`
          );
        }
        chunks.push(value);
      }
    }
  } catch (err) {
    try {
      await reader.cancel();
    } catch {}
    throw err;
  }

  const decoder = new TextDecoder('utf-8');
  return chunks.map(c => decoder.decode(c, { stream: true })).join('') + decoder.decode();
}

