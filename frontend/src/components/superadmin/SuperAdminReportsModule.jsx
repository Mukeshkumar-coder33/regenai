import React, { useEffect, useState, useCallback } from 'react';
import { FileSpreadsheet, Download, Search, RefreshCw, Calendar } from 'lucide-react';
import { saGet, saDownloadExcel, formatInr, formatIstDate, formatIstDateTime } from './superAdminApi';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';

const MONTHS = [
  { value: 'all', label: 'All Months' },
  { value: '1', label: 'January' },
  { value: '2', label: 'February' },
  { value: '3', label: 'March' },
  { value: '4', label: 'April' },
  { value: '5', label: 'May' },
  { value: '6', label: 'June' },
  { value: '7', label: 'July' },
  { value: '8', label: 'August' },
  { value: '9', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];

export default function SuperAdminReportsModule() {
  const currentYear = new Date().getFullYear();
  const [mode, setMode] = useState('year_month'); // 'year_month' | 'specific_date' | 'custom_range'
  const [year, setYear] = useState(String(Math.max(2027, currentYear)));
  const [month, setMonth] = useState('all');
  const [specificDate, setSpecificDate] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [planCode, setPlanCode] = useState('all');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const buildParams = useCallback(() => {
    const params = { planCode, status, q: search };
    if (mode === 'year_month') {
      params.year = year;
      if (month !== 'all') params.month = month;
    } else if (mode === 'specific_date' && specificDate) {
      params.date = specificDate;
    } else if (mode === 'custom_range') {
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;
    }
    return params;
  }, [mode, year, month, specificDate, startDate, endDate, planCode, status, search]);

  const loadReport = useCallback(async () => {
    try {
      setLoading(true);
      const res = await saGet('/api/superadmin/subscriptions/reports/period', buildParams());
      setReport(res);
    } catch (e) {
      toast.error(e.message || 'Failed to load financial report');
    } finally {
      setLoading(false);
    }
  }, [buildParams]);

  useEffect(() => {
    const t = setTimeout(loadReport, 220);
    return () => clearTimeout(t);
  }, [loadReport]);

  const handleDownloadExcel = async () => {
    try {
      setExporting(true);
      const label = (report?.periodMeta?.periodLabel || 'report').replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase();
      await saDownloadExcel('/api/superadmin/subscriptions/reports/export', buildParams(), `regen-superadmin-report-${label}.xlsx`);
      toast.success('Excel report downloaded');
    } catch (e) {
      toast.error(e.message || 'Excel export failed');
    } finally {
      setExporting(false);
    }
  };

  const s = report?.summary || {};
  const yearOptions = [];
  for (let y = 2027; y <= Math.max(2035, currentYear + 5); y++) yearOptions.push(String(y));

  return (
    <div className="space-y-5 pb-10">
      {/* Filter Toolbar */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-[#15966A]" />
              Financial & Subscription Reports
            </h2>
            <p className="text-xs text-muted-foreground">
              Period: <span className="font-semibold text-foreground">{report?.periodMeta?.periodLabel || 'Loading...'}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={loadReport} disabled={loading} className="gap-1.5 rounded-xl">
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            <Button
              size="sm"
              onClick={handleDownloadExcel}
              disabled={exporting}
              className="gap-1.5 rounded-xl bg-[#096544] hover:bg-[#075438] text-white"
            >
              <Download className="w-4 h-4" />
              {exporting ? 'Exporting...' : 'Download Excel (.xlsx)'}
            </Button>
          </div>
        </div>

        {/* Date Mode Tabs */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'year_month', label: 'Year / Month' },
            { id: 'specific_date', label: 'Specific Date' },
            { id: 'custom_range', label: 'Custom Range' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                mode === m.id
                  ? 'bg-[#DDF1E2] border-[#087A57]/30 text-[#087A57] dark:bg-[#123A3C] dark:text-[#45CFC0]'
                  : 'border-border text-muted-foreground hover:text-foreground'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 inline mr-1" />
              {m.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {mode === 'year_month' && (
            <>
              <div>
                <Label className="text-[11px] text-muted-foreground">Year</Label>
                <select value={year} onChange={(e) => setYear(e.target.value)} className="w-full mt-1 h-9 rounded-xl border border-border bg-background px-3 text-xs">
                  {yearOptions.map((y) => <option key={y} value={y}>{y}</option>)}
                </select>
              </div>
              <div>
                <Label className="text-[11px] text-muted-foreground">Month</Label>
                <select value={month} onChange={(e) => setMonth(e.target.value)} className="w-full mt-1 h-9 rounded-xl border border-border bg-background px-3 text-xs">
                  {MONTHS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </div>
            </>
          )}
          {mode === 'specific_date' && (
            <div className="sm:col-span-2">
              <Label className="text-[11px] text-muted-foreground">Specific Date</Label>
              <Input type="date" value={specificDate} onChange={(e) => setSpecificDate(e.target.value)} className="mt-1 h-9 rounded-xl text-xs" />
            </div>
          )}
          {mode === 'custom_range' && (
            <>
              <div>
                <Label className="text-[11px] text-muted-foreground">Start Date</Label>
                <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="mt-1 h-9 rounded-xl text-xs" />
              </div>
              <div>
                <Label className="text-[11px] text-muted-foreground">End Date</Label>
                <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="mt-1 h-9 rounded-xl text-xs" />
              </div>
            </>
          )}

          <div>
            <Label className="text-[11px] text-muted-foreground">Plan</Label>
            <select value={planCode} onChange={(e) => setPlanCode(e.target.value)} className="w-full mt-1 h-9 rounded-xl border border-border bg-background px-3 text-xs">
              <option value="all">All Plans</option>
              <option value="monthly">Monthly</option>
              <option value="yearly">One Year</option>
              <option value="three_year">Three Years</option>
            </select>
          </div>
          <div>
            <Label className="text-[11px] text-muted-foreground">Status</Label>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="w-full mt-1 h-9 rounded-xl border border-border bg-background px-3 text-xs">
              <option value="all">All Statuses</option>
              <option value="successful">Successful</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
              <option value="refunded">Refunded</option>
            </select>
          </div>
          <div>
            <Label className="text-[11px] text-muted-foreground">Search</Label>
            <div className="relative mt-1">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Company or TX ID" className="pl-8 h-9 rounded-xl text-xs" />
            </div>
          </div>
        </div>
      </div>

      {/* Period Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: 'Total Net Revenue', val: formatInr(s.totalRevenue), accent: 'text-[#087A57] dark:text-[#45CFC0]' },
          { label: 'Successful Payments', val: s.successfulPaymentsCount ?? 0 },
          { label: 'Purchasing Companies', val: s.purchasingCompaniesCount ?? 0 },
          { label: 'Monthly Plan Revenue', val: formatInr(s.monthlyRevenue) },
          { label: 'One-Year Plan Revenue', val: formatInr(s.yearlyRevenue) },
          { label: 'Three-Year Plan Revenue', val: formatInr(s.threeYearRevenue) },
          { label: 'New Subscriptions', val: s.newSubscriptionsCount ?? 0 },
          { label: 'Renewals / Upgrades', val: s.renewalsCount ?? 0 },
          { label: 'Refunds', val: formatInr(s.refundedAmount) },
          { label: 'Pending / Failed', val: `${s.pendingCount ?? 0} / ${s.failedCount ?? 0}` },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border border-border bg-card p-3.5 shadow-xs">
            <p className="text-[11px] text-muted-foreground">{k.label}</p>
            <p className={`text-lg font-bold mt-1 ${k.accent || 'text-foreground'}`}>{k.val}</p>
          </div>
        ))}
      </div>

      {/* Company-wise Collected Report */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
        <h3 className="text-sm font-bold text-foreground mb-3">
          Company-wise Payments ({report?.companyPayments?.length || 0})
        </h3>
        {(report?.companyPayments || []).length === 0 ? (
          <p className="text-xs text-muted-foreground py-8 text-center">No successful subscription payments in this reporting period.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="py-2.5 px-3">Company</th>
                  <th className="py-2.5 px-3">Owner</th>
                  <th className="py-2.5 px-3">Plan</th>
                  <th className="py-2.5 px-3">Amount</th>
                  <th className="py-2.5 px-3">Payment Date</th>
                  <th className="py-2.5 px-3">Start</th>
                  <th className="py-2.5 px-3">Expiry</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {report.companyPayments.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 px-3 font-semibold text-foreground">{r.companyName}</td>
                    <td className="py-2.5 px-3 text-muted-foreground">{r.ownerName || '—'}</td>
                    <td className="py-2.5 px-3">{r.planName} ({r.isRenewal ? 'Renewal' : 'New'})</td>
                    <td className="py-2.5 px-3 font-bold">{formatInr(r.amount)}</td>
                    <td className="py-2.5 px-3 text-muted-foreground">{formatIstDateTime(r.paymentDate)}</td>
                    <td className="py-2.5 px-3 text-muted-foreground">{formatIstDate(r.subscriptionStartDate)}</td>
                    <td className="py-2.5 px-3 text-muted-foreground">{formatIstDate(r.subscriptionExpiryDate)}</td>
                    <td className="py-2.5 px-3 uppercase text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">{r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pending & Failed Separate Section */}
      {(report?.pendingAndFailedRecords || []).length > 0 && (
        <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
          <h3 className="text-sm font-bold text-foreground mb-3">
            Pending & Failed Transactions ({report.pendingAndFailedRecords.length}) — Excluded from Revenue
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="py-2 px-3">Company</th>
                  <th className="py-2 px-3">Plan</th>
                  <th className="py-2 px-3">Amount</th>
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {report.pendingAndFailedRecords.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 px-3 font-medium">{r.companyName}</td>
                    <td className="py-2 px-3">{r.planName}</td>
                    <td className="py-2 px-3">{formatInr(r.amount)}</td>
                    <td className="py-2 px-3 text-muted-foreground">{formatIstDateTime(r.paymentDate)}</td>
                    <td className="py-2 px-3 uppercase text-[10px] font-semibold text-rose-600 dark:text-rose-400">{r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
