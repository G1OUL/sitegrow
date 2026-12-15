import pdfMake from 'pdfmake/build/pdfmake';
import fonts from 'pdfmake/build/vfs_fonts';
import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { AuditResult, UserSettings } from '@/types';
import { profiles } from './pageGoals';

export function reportPdf(audit: AuditResult, settings?: UserSettings) {
  const brand = settings?.agencyMode && settings.agencyName ? settings.agencyName : 'SiteGrow';
  const ink = '#1A2428';
  const gray = '#526468';
  const green = '#17694D';
  const heading = (text: string): Content => ({ text, fontSize: 16, bold: true, margin: [0, 18, 0, 8] });
  const document: TDocumentDefinitions = {
    pageSize: 'A4',
    pageMargins: [42, 48, 42, 50],
    defaultStyle: { fontSize: 10, color: ink, lineHeight: 1.25 },
    info: { title: audit.cleanUrl + ' website audit', author: brand },
    footer: (page, count) => ({
      columns: [brand.slice(0, 40), { text: audit.cleanUrl.slice(0, 48) + '    /    ' + page + ' of ' + count, alignment: 'right' }],
      margin: [42, 12, 42, 0], color: gray, fontSize: 9,
    }),
    content: [
      { text: audit.isDemo ? 'DEMO REPORT' : 'WEBSITE AUDIT', color: green, bold: true, characterSpacing: 2 },
      { columns: [
        { text: audit.cleanUrl, fontSize: 26, bold: true },
        { text: audit.overallScore + ' / 100', width: 135, alignment: 'right', fontSize: 22, bold: true, color: green },
      ], margin: [0, 6, 0, 6] },
      { text: audit.url, color: gray },
      { text: new Date(audit.timestamp).toUTCString() + (audit.profile ? '    |    ' + profiles[audit.profile] + ' (' + audit.profileSource + ')' : ''), color: gray },
      ...(audit.profileExplanation ? [audit.profileExplanation] : []),
      { table: { widths: ['*', '*', '*', '*'], body: [
        Object.values(audit.pillars).map((p, index) => ({
          stack: [{ text: ['Visitor actions', 'Search', 'Usability', 'Speed & HTTPS'][index], fontSize: 9 },
            { text: String(p.score), bold: true, fontSize: 16 }],
          fillColor: '#EAF5ED', margin: [6, 8, 0, 6],
        })),
      ] }, layout: 'noBorders', margin: [0, 16, 0, 12] },
      { text: 'Response time: ' + audit.metrics.responseTimeMs + ' ms' +
        (audit.responseSamples ? audit.responseSamples.length === 1 ? ' (single sample)' : ' median    |    Samples in ms: ' + audit.responseSamples.join(', ') : '') },
      ...(audit.googleResults || []),
      ...(audit.actionExamples?.length ? [{ text: 'Matched controls: ' + audit.actionExamples.join(' / '), color: gray, margin: [0, 6, 0, 0] } as Content] : []),
      heading('Action plan'),
      ...(audit.recommendations.length ? audit.recommendations.map((rec, index): Content => ({
        unbreakable: true, margin: [0, 4, 0, 12],
        stack: [
          { text: (index + 1) + '.   ' + rec.title, bold: true, fontSize: 12 },
          { text: rec.severity.toUpperCase() + '   /   ' + rec.status.replace('_', ' '), color: green, bold: true, fontSize: 9, margin: [0, 3, 0, 3] },
          { text: (rec.evidence || rec.whatIsIt).slice(0, 240), color: gray },
          { text: rec.howToFix, margin: [0, 4, 0, 0] },
        ],
      })) : ['No priority actions detected. Manually test the visitor journey.']),
      { text: 'Check results', pageBreak: 'before', fontSize: 18, bold: true, margin: [0, 0, 0, 12] },
      { table: {
        headerRows: 1, dontBreakRows: true, widths: [160, 82, '*'],
        body: [
          ['Check', 'Status', 'Evidence'].map(text => ({ text, bold: true, color: 'white', fillColor: ink })),
          ...audit.checks.map(c => [
            { text: c.name, bold: true },
            { text: c.status.replaceAll('_', ' '), color: c.status === 'passed' ? green : '#96420E' },
            { text: String(c.value).slice(0, 240) + (c.type === 'measured' ? '' : ' (' + c.type + ')') },
          ]),
        ],
      }, layout: { vLineWidth: () => 0, hLineWidth: () => 0.5, hLineColor: () => '#CFDCD9', paddingTop: () => 6, paddingBottom: () => 6 } },
      heading('Scope and limitations'),
      { ul: audit.limitations, color: gray },
    ],
  };
  return pdfMake.createPdf(document, undefined, undefined, fonts);
}
