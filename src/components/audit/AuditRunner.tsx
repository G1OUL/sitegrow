'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { AuditResult } from '@/types';
import { profiles, isProfile } from '@/lib/pageGoals';
import { saveAudit } from '@/lib/storage';
import { formatUrl, extractDomain } from '@/lib/utils';
import { 
  Search, 
  Sparkles, 
  ArrowRight, 
  AlertCircle, 
  CheckCircle2, 
  Loader2, 
  Globe, 
  ShieldCheck, 
  Zap, 
  Smartphone, 
  Check, 
  Eye, 
  ExternalLink 
} from 'lucide-react';

interface AuditRunnerProps {
  initialUrl?: string;
  initialProfile?: string;
  onAuditComplete?: (audit: AuditResult) => void;
}

export function AuditRunner({ initialUrl = '', initialProfile, onAuditComplete }: AuditRunnerProps) {
  const router = useRouter();
  const [url, setUrl] = useState(initialUrl);
  const [profile, setProfile] = useState<string>(isProfile(initialProfile) ? initialProfile : 'auto');
  const [includeGoogle, setIncludeGoogle] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<AuditResult | null>(null);
  const hasAutoRunRef = useRef(false);

  useEffect(() => {
    if (initialUrl && initialUrl.trim() && !hasAutoRunRef.current) {
      hasAutoRunRef.current = true;
      setUrl(initialUrl);
      handleRunAudit(initialUrl);
    }
  }, [initialUrl]);

  const samplePresets = [
    { name: 'Apex Plumbing (Demo)', url: 'https://apexplumbing-demo.com' },
    { name: 'Artisan Hearth (Demo)', url: 'https://artisanhearth-demo.com' },
    { name: 'Harborview Law (Demo)', url: 'https://harborviewlaw-demo.com' },
    { name: 'Apple Store (Live)', url: 'https://www.apple.com/' },
    { name: 'Example Domain (Live)', url: 'https://example.com' },
  ];

  const handleRunAudit = async (targetUrlOverride?: string) => {
    const rawTarget = targetUrlOverride || url;
    if (!rawTarget || !rawTarget.trim()) {
      setErrorMessage('Please enter a website URL to begin the audit.');
      return;
    }

    setErrorMessage(null);
    setLoading(true);
    setResult(null);

    const formatted = formatUrl(rawTarget);

    try {
      const response = await fetch('/api/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: formatted, profile, includeGoogle }),
      });


      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Failed to complete website audit.');
      }

      const audit: AuditResult = data.audit;
      if (!saveAudit(audit)) {
        throw new Error('Scan finished but could not be saved. Check browser storage and retry.');
      }
      setResult(audit);

      if (onAuditComplete) {
        onAuditComplete(audit);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'An error occurred during audit.';
      setErrorMessage(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto">
      {/* Search Input Box */}
      <div className="bg-surface rounded-2xl p-6 sm:p-8 border border-border shadow-card relative overflow-hidden">
        {/* Subtle decorative glow */}
        <div className="absolute top-0 right-0 w-64 h-64 bg-lime-brand/10 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20"></div>

        <div className="relative">
          <div className="max-w-2xl">
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-lime-subtle text-charcoal-900 border border-lime-muted inline-flex items-center gap-1.5 mb-3">
              <Sparkles className="w-3.5 h-3.5 text-lime-dark" />
              <span>Real Automated Crawler Checks</span>
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-charcoal-900 tracking-tight font-display">
              Audit Any Website for Growth Opportunities
            </h2>
            <p className="text-sm text-charcoal-600 mt-1.5 leading-relaxed">
              Enter a public page URL. SiteGrow checks visitor actions, mobile usability,
              SEO tags, and speed — delivering a prioritized checklist for your business.
            </p>
          </div>

          {/* Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleRunAudit();
            }}
            className="mt-6 space-y-4"
          >
            <div className="flex flex-col sm:flex-row items-stretch gap-2.5">
              <div className="relative flex-1">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-charcoal-400">
                  <Globe className="w-5 h-5" />
                </div>
                <input
                  type="text"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="e.g., mysite.com or https://example.com"
                  disabled={loading}
                  className="w-full pl-10 pr-4 py-3.5 rounded-xl border border-border bg-surface text-charcoal-900 placeholder-charcoal-400 text-sm sm:text-base font-medium focus:outline-none focus:ring-2 focus:ring-lime-brand focus:border-charcoal-900 shadow-subtle disabled:opacity-50"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="px-6 py-3.5 rounded-xl font-bold text-sm sm:text-base bg-lime-brand text-charcoal-900 hover:bg-lime-hover shadow-subtle hover:shadow-limeGlow transition-all duration-150 flex items-center justify-center gap-2 shrink-0 disabled:opacity-50 cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Auditing Site...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 fill-charcoal-900/10" />
                    <span>Run Website Audit</span>
                    <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap gap-4 items-center text-xs text-charcoal-700">
              <label className="font-semibold">Website type
                <select className="ml-2 rounded-lg border border-border p-2" disabled={loading}
                  value={profile} onChange={e => setProfile(e.target.value)}>
                  <option value="auto">Detect automatically</option>
                  {Object.entries(profiles).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
                </select>
              </label>
              <label className="flex gap-2 items-center">
                <input type="checkbox" disabled={loading} checked={includeGoogle} onChange={e => setIncludeGoogle(e.target.checked)} />
                Send the final URL without query parameters to Google for PageSpeed and CrUX
              </label>
            </div>
            {/* Quick Presets */}
            <div className="flex flex-wrap items-center gap-2 pt-2 text-xs text-charcoal-500">
              <span className="font-medium">Try a sample:</span>
              {samplePresets.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => {
                    setUrl(preset.url);
                    handleRunAudit(preset.url);
                  }}
                  disabled={loading}
                  className="px-2.5 py-1 rounded-md bg-surface-warm hover:bg-surface-subtle text-charcoal-700 border border-border transition-colors font-medium hover:border-charcoal-400"
                >
                  {preset.name}
                </button>
              ))}
            </div>
          </form>

          {/* Error Banner */}
          {errorMessage && (
            <div className="mt-6 p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-start gap-3 animate-in fade-in">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-red-900">Audit Request Failed</p>
                <p className="mt-0.5 text-xs text-red-700 leading-relaxed">{errorMessage}</p>
                <p className="mt-2 text-xs text-red-600 font-medium">
                  Tip: Ensure the site is publicly reachable and not blocking automated requests. You can also try our verified sample businesses above.
                </p>
              </div>
            </div>
          )}

          {loading && (
            <p role="status" className="mt-5 text-sm text-charcoal-600">
              Checking {extractDomain(url)}. Sampling up to three responses. {includeGoogle && "Google results may take another 25 seconds."}
            </p>
          )}
        </div>
      </div>

      {/* Audit Completed View */}
      {result && !loading && (
        <div className="mt-8 space-y-6 animate-in slide-in-from-bottom-3 duration-200">
          <div className="p-6 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-700">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-charcoal-900 text-base">
                  {result.isDemo ? 'Demo report for' : 'Audit completed for'} {result.siteName}
                </h3>
                <p className="text-xs text-charcoal-600">
                  Calculated Health Score: <strong>{result.overallScore}/100</strong> • Found{' '}
                  <strong>{result.recommendations.length} action items</strong>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto">
              <button
                onClick={() => router.push('/dashboard')}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm bg-charcoal-900 text-white hover:bg-charcoal-800 transition-all flex items-center justify-center gap-2"
              >
                <span>Open in Dashboard</span>
                <ArrowRight className="w-4 h-4 text-lime-brand" />
              </button>
            </div>
          </div>

          {result.profile && (
            <section className="rounded-xl bg-surface border border-border p-5 space-y-2 text-sm break-words">
              <strong>{profiles[result.profile]} ({result.profileSource})</strong>
              {result.profileExplanation && <p>{result.profileExplanation}</p>}
              <p>Action labels matched: {result.actionExamples?.join(' / ') || 'None'}</p>
              <p>Response times in ms: {result.responseSamples?.join(', ')}. {result.responseSamples?.length === 1 ? 'Single sample. Recheck before comparing speed.' : 'Median: ' + result.metrics.responseTimeMs + ' ms.'}</p>
              {result.googleResults?.map(line => <p key={line}>{line}</p>)}
              <button className="font-bold underline" onClick={() => router.push('/reports/' + result.id)}>Open report and download PDF</button>
            </section>
          )}
          {/* Quick Check List Breakdown */}
          <div className="bg-surface rounded-2xl p-6 border border-border shadow-card">
            <div className="flex items-center justify-between mb-4">
              <h4 className="font-bold text-charcoal-900 text-base">Verified Technical Findings</h4>
              <span className="text-xs text-charcoal-500 font-medium">
                {result.checks.filter(c => c.type === 'measured').length} measured checks
              </span>
            </div>

            <div className="divide-y divide-border">
              {result.checks.map((chk) => (
                <div key={chk.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full ${
                        chk.status === 'passed' ? 'bg-emerald-500' : chk.status === 'warning' ? 'bg-amber-500' : 'bg-red-500'
                      }`} />
                      <span className="text-sm font-semibold text-charcoal-900">{chk.name}</span>
                      <span className="text-[10px] uppercase font-bold px-1.5 py-0.2 rounded bg-surface-warm text-charcoal-600 border border-border">
                        {chk.type}
                      </span>
                    </div>
                    <p className="text-xs text-charcoal-500 pl-4">{chk.details}</p>
                  </div>

                  <div className="sm:text-right pl-4 sm:pl-0 sm:max-w-[42%] break-words">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-md ${
                      chk.status === 'passed'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : chk.status === 'warning'
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : 'bg-red-50 text-red-700 border border-red-200'
                    }`}>
                      {String(chk.value)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

