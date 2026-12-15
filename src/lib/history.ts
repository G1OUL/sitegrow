import type { AuditResult, HistoricalAuditPoint } from '@/types';

// Stored audits are newest first. Stop at the selected snapshot so older
// reports never compare against a later scan. Legacy scores were editable.
export function pageHistory(audits: AuditResult[], selected: AuditResult): AuditResult[] {
  const index = audits.findIndex(a => a.id === selected.id);
  if (index < 0 || selected.isDemo || !selected.auditVersion) return [];
  return audits.slice(index)
    .filter(a => !a.isDemo && a.auditVersion === selected.auditVersion && a.url === selected.url && a.profile === selected.profile)
    .slice(0, 6).reverse();
}

export function historyPoint(audit: AuditResult): HistoricalAuditPoint {
  return {
    date: new Date(audit.timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    overallScore: audit.overallScore,
    conversionScore: audit.pillars.conversion.score,
    seoScore: audit.pillars.seo.score,
    usabilityScore: audit.pillars.usability.score,
    performanceScore: audit.pillars.performance.score,
  };
}

export function changedChecks(current: AuditResult, previous?: AuditResult) {
  if (!previous) return [];
  return current.checks.flatMap(check => {
    const before = previous.checks.find(c => c.id === check.id);
    if (!before || before.status === check.status || check.type === 'unavailable') return [];
    return [{ name: check.name, from: before.status, to: check.status }];
  });
}
