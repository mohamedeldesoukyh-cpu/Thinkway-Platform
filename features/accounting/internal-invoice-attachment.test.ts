import assert from 'node:assert/strict';
import { test } from 'node:test';
import { internalInvoiceAttachment } from './internal-invoice-attachment';
import { formattedReportHtml } from './formatted-report-model';
import { reportPaginationScript } from './report-pagination';

test('linked internal invoice keeps exact amounts, creator identity and unpadded references',()=>{
  const source={number:'IC-2026-000028',document_date:'2026-07-26',vendor_code:'INF-009260',vendor_name:'Coach Ghofran foad',currency:'EGP',net:'20000.01',tax:'0.02',description:'Creator cost / TW-2026-0004-E',supporting_reference:'INF-009260'};
  const report=internalInvoiceAttachment(source,'Thinkway');
  assert.equal(report.sections[0].heading,'Internal invoice · IC-26-28');
  assert.deepEqual(report.sections[0].rows[0],['Creator / vendor','9260 · Coach Ghofran foad']);
  assert.deepEqual(report.sections[0].rows.at(-1),['Total','20000.03']);
  const html=formattedReportHtml(report);
  assert.match(html,/Camp#26-4-E/);
  assert.doesNotMatch(html,/INF-009260/);
  assert.equal(source.number,'IC-2026-000028');
});
test('invoice preview escapes document text',()=>{
  const report=internalInvoiceAttachment({number:'IC-1',document_date:'2026-07-26',vendor_code:'INF-1',vendor_name:'<script>alert(1)</script>',currency:'USD',net:10,tax:0,description:'A & B',supporting_reference:null},'Thinkway');
  const html=formattedReportHtml(report);
  assert.doesNotMatch(html.replace(reportPaginationScript,''),/<script\b/i);
  assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(formattedReportHtml(report),/A &amp; B/);
});
