import { useState } from 'react';
import {
  CreditCard,
  Building2,
  TrendingUp,
  FileSpreadsheet,
  Search,
  Eye,
  X,
  IndianRupee,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  useGetSuperAdminSubDashboard,
  useGetSuperAdminSubCompanies,
  useGetSuperAdminSubTransactions,
  useGetSuperAdminCompanySubHistory,
  useGetSuperAdminRevenueReport,
  useExtendSuperAdminCompanySubscription,
  downloadSuperAdminTransactionsExport,
} from '../../hooks/useQueries';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const fmtDt = (d) => (d ? new Date(d).toLocaleString('en-IN') : '—');

export default function SuperAdminSubscriptionModule() {
  const { data: dash } = useGetSuperAdminSubDashboard();
  const [compSearch, setCompSearch] = useState('');
  const [compStatus, setCompStatus] = useState('all');
  const [compPage, setCompPage] = useState(1);

  const [txFilters, setTxFilters] = useState({
    search: '',
    planCode: 'all',
    status: 'all',
    startDate: '',
    endDate: '',
    minAmount: '',
    maxAmount: '',
    page: 1,
    limit: 25,
  });

  const [granularity, setGranularity] = useState('monthly');
  const [selectedTx, setSelectedTx] = useState(null);
  const [selectedCompanyId, setSelectedCompanyId] = useState(null);
  const [extendTargetCompany, setExtendTargetCompany] = useState(null);
  const [extendPlanCode, setExtendPlanCode] = useState('monthly');
  const [extendDurationValue, setExtendDurationValue] = useState('1');
  const [extendDurationUnit, setExtendDurationUnit] = useState('months');
  const [extendNote, setExtendNote] = useState('');
  const extendSubMutation = useExtendSuperAdminCompanySubscription();

  const { data: companiesData } = useGetSuperAdminSubCompanies({
    page: compPage,
    limit: 25,
    search: compSearch,
    status: compStatus,
  });
  const { data: txData } = useGetSuperAdminSubTransactions(txFilters);
  const { data: revData } = useGetSuperAdminRevenueReport(granularity, {});
  const { data: companyHistory } = useGetSuperAdminCompanySubHistory(selectedCompanyId, {
    enabled: Boolean(selectedCompanyId),
  });

  const s = dash?.subscriptions || {};
  const t = dash?.transactions || {};

  const handleExport = async (format) => {
    try {
      const fname = await downloadSuperAdminTransactionsExport(txFilters, format);
      toast.success(`Exported ${fname}`);
    } catch (err) {
      toast.error(err.message || 'Export failed');
    }
  };

  return (
    <div className="space-y-6 pb-12">
      <div>
        <h2 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <CreditCard className="w-6 h-6 text-[#0D9488]" />
          Super Admin — Subscriptions & Financial Ledger
        </h2>
        <p className="text-xs sm:text-sm text-muted-foreground">
          Authoritative company subscriptions, permanent transaction ledger, invoices, and revenue reports.
        </p>
      </div>

      {/* A. Subscription Dashboard */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          ['Total Companies', s.totalCompanies ?? 0],
          ['Active Subscriptions', s.activeCount ?? 0],
          ['Free Trials', s.freeTrialCount ?? 0],
          ['Monthly Subscribers', s.monthlyCount ?? 0],
          ['Yearly Subscribers', s.yearlyCount ?? 0],
          ['3-Year Subscribers', s.threeYearCount ?? 0],
          ['Expired', s.expiredCount ?? 0],
          ['Expiring ≤ 7 Days', s.expiringWithin7Days ?? 0],
          ['Pending Payments (Cos)', s.companiesWithPendingPayments ?? 0],
          ['Failed Payments (Cos)', s.companiesWithFailedPayments ?? 0],
        ].map(([label, val]) => (
          <Card key={label} className="rounded-2xl border-border">
            <CardContent className="p-4">
              <div className="text-xs text-muted-foreground">{label}</div>
              <div className="text-xl font-bold mt-1">{val}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* B. Transaction & Revenue Dashboard */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          ['Collected Revenue', inr(t.collectedRevenue)],
          ['Current Month Revenue', inr(t.currentMonthRevenue)],
          ['Current Year Revenue', inr(t.currentYearRevenue)],
          ['Monthly Plan Revenue', inr(t.monthlyPlanRevenue)],
          ['Yearly Plan Revenue', inr(t.yearlyPlanRevenue)],
          ['3-Year Plan Revenue', inr(t.threeYearPlanRevenue)],
          ['Successful Txns', t.totalSuccessful ?? 0],
          ['Pending Txns', t.totalPending ?? 0],
          ['Failed Txns', t.totalFailed ?? 0],
          ['Refunded Amount', inr(t.refundedAmount)],
        ].map(([label, val]) => (
          <Card key={label} className="rounded-2xl border-border bg-secondary/20">
            <CardContent className="p-4">
              <div className="text-xs text-muted-foreground">{label}</div>
              <div className="text-lg font-extrabold text-[#0D9488] mt-1">{val}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Tabs defaultValue="transactions" className="w-full">
        <TabsList className="grid w-full grid-cols-3 bg-secondary/60 p-1 rounded-2xl border border-border h-auto">
          <TabsTrigger value="transactions" className="rounded-xl py-2 text-xs sm:text-sm">
            All Transactions
          </TabsTrigger>
          <TabsTrigger value="companies" className="rounded-xl py-2 text-xs sm:text-sm">
            Company Subscriptions
          </TabsTrigger>
          <TabsTrigger value="revenue" className="rounded-xl py-2 text-xs sm:text-sm">
            Revenue Reports
          </TabsTrigger>
        </TabsList>

        {/* C. All Transactions Table */}
        <TabsContent value="transactions" className="mt-4 space-y-4">
          <Card className="rounded-2xl border-border">
            <CardContent className="p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                <div className="relative lg:col-span-2">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={txFilters.search}
                    onChange={(e) => setTxFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
                    placeholder="Search company, TXN ID, Payment ID..."
                    className="pl-9 h-9 rounded-xl"
                  />
                </div>
                <select
                  value={txFilters.planCode}
                  onChange={(e) => setTxFilters((f) => ({ ...f, planCode: e.target.value, page: 1 }))}
                  className="h-9 rounded-xl border border-input bg-background px-3 text-sm"
                >
                  <option value="all">All Plans</option>
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                  <option value="three_year">Three-Year</option>
                </select>
                <select
                  value={txFilters.status}
                  onChange={(e) => setTxFilters((f) => ({ ...f, status: e.target.value, page: 1 }))}
                  className="h-9 rounded-xl border border-input bg-background px-3 text-sm"
                >
                  <option value="all">All Statuses</option>
                  <option value="successful">Successful</option>
                  <option value="created">Created</option>
                  <option value="pending">Pending</option>
                  <option value="failed">Failed</option>
                  <option value="refunded">Refunded</option>
                </select>
                <Input
                  type="date"
                  value={txFilters.startDate}
                  onChange={(e) => setTxFilters((f) => ({ ...f, startDate: e.target.value, page: 1 }))}
                  className="h-9 rounded-xl"
                />
                <Input
                  type="date"
                  value={txFilters.endDate}
                  onChange={(e) => setTxFilters((f) => ({ ...f, endDate: e.target.value, page: 1 }))}
                  className="h-9 rounded-xl"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    placeholder="Min ₹"
                    value={txFilters.minAmount}
                    onChange={(e) => setTxFilters((f) => ({ ...f, minAmount: e.target.value, page: 1 }))}
                    className="w-28 h-8 rounded-xl text-xs"
                  />
                  <Input
                    type="number"
                    placeholder="Max ₹"
                    value={txFilters.maxAmount}
                    onChange={(e) => setTxFilters((f) => ({ ...f, maxAmount: e.target.value, page: 1 }))}
                    className="w-28 h-8 rounded-xl text-xs"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => handleExport('csv')} className="rounded-xl text-xs gap-1.5">
                    Export CSV
                  </Button>
                  <Button size="sm" onClick={() => handleExport('xlsx')} className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs gap-1.5">
                    <FileSpreadsheet className="w-4 h-4" />
                    Export Excel
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border-border overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm">
                <thead className="bg-secondary/40 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="text-left px-3 py-3">Transaction ID</th>
                    <th className="text-left px-3 py-3">Company</th>
                    <th className="text-left px-3 py-3">Plan</th>
                    <th className="text-right px-3 py-3">Amount</th>
                    <th className="text-right px-3 py-3">Emp</th>
                    <th className="text-left px-3 py-3">Method</th>
                    <th className="text-left px-3 py-3">Payment ID</th>
                    <th className="text-left px-3 py-3">Date</th>
                    <th className="text-left px-3 py-3">Status</th>
                    <th className="text-left px-3 py-3">Invoice</th>
                    <th className="text-right px-3 py-3">View</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(txData?.transactions || []).length === 0 ? (
                    <tr>
                      <td colSpan={11} className="px-4 py-8 text-center text-muted-foreground">
                        No transactions found.
                      </td>
                    </tr>
                  ) : (
                    txData.transactions.map((tx) => (
                      <tr key={tx.transactionId} className="hover:bg-secondary/20">
                        <td className="px-3 py-2.5 font-mono text-xs">{tx.transactionId}</td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium">{tx.companyNameSnapshot}</div>
                          <div className="text-[11px] text-muted-foreground font-mono">{String(tx.companyId)}</div>
                        </td>
                        <td className="px-3 py-2.5">{tx.planName}</td>
                        <td className="px-3 py-2.5 text-right font-bold">{inr(tx.totalAmount)}</td>
                        <td className="px-3 py-2.5 text-right">{tx.employeeCountAtPurchase}</td>
                        <td className="px-3 py-2.5">{tx.paymentMethod || '—'}</td>
                        <td className="px-3 py-2.5 font-mono text-xs">{tx.razorpayPaymentId || '—'}</td>
                        <td className="px-3 py-2.5 text-xs whitespace-nowrap">{fmtDt(tx.transactionAt)}</td>
                        <td className="px-3 py-2.5">
                          <Badge variant="outline" className="text-[11px] uppercase">{tx.status}</Badge>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-xs">{tx.invoiceNumber || '—'}</td>
                        <td className="px-3 py-2.5 text-right">
                          <Button size="sm" variant="ghost" onClick={() => setSelectedTx(tx)}>
                            <Eye className="w-4 h-4" />
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {txData?.pagination && (
              <div className="px-4 py-3 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Page {txData.pagination.page} of {txData.pagination.totalPages} ({txData.pagination.total} total)
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={txFilters.page <= 1}
                    onClick={() => setTxFilters((f) => ({ ...f, page: f.page - 1 }))}
                  >
                    Prev
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={txFilters.page >= txData.pagination.totalPages}
                    onClick={() => setTxFilters((f) => ({ ...f, page: f.page + 1 }))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </Card>
        </TabsContent>

        {/* D. Company-Wise Subscriptions */}
        <TabsContent value="companies" className="mt-4 space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <Input
              value={compSearch}
              onChange={(e) => {
                setCompSearch(e.target.value);
                setCompPage(1);
              }}
              placeholder="Search company name or email..."
              className="sm:w-72 rounded-xl"
            />
            <select
              value={compStatus}
              onChange={(e) => {
                setCompStatus(e.target.value);
                setCompPage(1);
              }}
              className="h-9 rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="all">All Subscription Statuses</option>
              <option value="trial">Free Trial</option>
              <option value="active">Active Paid</option>
              <option value="expired">Expired</option>
              <option value="none">Not Activated</option>
            </select>
          </div>

          <Card className="rounded-2xl border-border overflow-hidden">
            <div className="divide-y divide-border">
              {(companiesData?.companies || []).map((c) => (
                <div key={c.companyId} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-secondary/20">
                  <div>
                    <div className="font-bold text-sm flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-[#0D9488]" />
                      {c.companyName}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {c.activePlanName} • Expires: {c.currentPeriodEnd ? fmtDt(c.currentPeriodEnd) : '—'} • Employees: {c.enrolledEmployeeCountSnapshot}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="uppercase text-xs">{c.subscriptionStatus}</Badge>
                    <Button
                      size="sm"
                      onClick={() => {
                        setExtendTargetCompany(c);
                        setExtendPlanCode(c.activePlanCode || 'trial');
                        setExtendDurationValue('1');
                        setExtendDurationUnit('months');
                        setExtendNote('');
                      }}
                      className="rounded-xl text-xs bg-[#0D9488] hover:bg-[#0F766E] text-white"
                    >
                      Extend Pack
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setSelectedCompanyId(c.companyId)} className="rounded-xl text-xs">
                      Full History
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </TabsContent>

        {/* F. Revenue Reports */}
        <TabsContent value="revenue" className="mt-4 space-y-4">
          <div className="flex flex-wrap gap-2">
            {['daily', 'weekly', 'monthly', 'yearly', 'company', 'plan', 'status', 'refunds'].map((g) => (
              <Button
                key={g}
                size="sm"
                variant={granularity === g ? 'default' : 'outline'}
                onClick={() => setGranularity(g)}
                className="rounded-xl capitalize text-xs"
              >
                {g}
              </Button>
            ))}
          </div>
          <Card className="rounded-2xl border-border overflow-hidden">
            <CardHeader className="py-3 px-4 border-b border-border">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#0D9488]" />
                Revenue Report ({granularity})
              </CardTitle>
            </CardHeader>
            <div className="divide-y divide-border">
              {(revData?.rows || []).length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">No revenue records found.</div>
              ) : (
                revData.rows.map((r, idx) => (
                  <div key={String(r._id || idx)} className="px-4 py-3 flex items-center justify-between text-sm">
                    <span className="font-medium">{r.companyName || r.planName || String(r._id || '—')}</span>
                    <div className="flex items-center gap-4">
                      <span className="text-xs text-muted-foreground">{r.count} txn(s)</span>
                      <span className="font-bold text-[#0D9488]">{inr(r.totalAmount)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Transaction Detail Modal */}
      {selectedTx && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="w-full max-w-xl rounded-2xl max-h-[85vh] overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <IndianRupee className="w-4 h-4 text-[#0D9488]" />
                Transaction {selectedTx.transactionId}
              </CardTitle>
              <Button size="sm" variant="ghost" onClick={() => setSelectedTx(null)}>
                <X className="w-4 h-4" />
              </Button>
            </CardHeader>
            <CardContent className="p-5 space-y-2 text-sm">
              <div><strong>Company:</strong> {selectedTx.companyNameSnapshot} ({String(selectedTx.companyId)})</div>
              <div><strong>Plan:</strong> {selectedTx.planName} ({selectedTx.durationLabel})</div>
              <div><strong>Amount:</strong> {inr(selectedTx.totalAmount)} (Base {inr(selectedTx.baseFee)}, Employees: {selectedTx.employeeCountAtPurchase})</div>
              <div><strong>Status:</strong> {selectedTx.status} • <strong>Invoice:</strong> {selectedTx.invoiceNumber} ({selectedTx.invoiceStatus})</div>
              <div><strong>Razorpay Order:</strong> {selectedTx.razorpayOrderId || '—'}</div>
              <div><strong>Razorpay Payment:</strong> {selectedTx.razorpayPaymentId || '—'} • <strong>Method:</strong> {selectedTx.paymentMethod || '—'}</div>
              <div><strong>Transaction Time:</strong> {fmtDt(selectedTx.transactionAt)}</div>
              <div><strong>Verified Time:</strong> {fmtDt(selectedTx.verifiedAt)}</div>
              {selectedTx.failureReason && <div className="text-destructive"><strong>Failure Reason:</strong> {selectedTx.failureReason}</div>}
              {selectedTx.refundAmount > 0 && <div><strong>Refunded:</strong> {inr(selectedTx.refundAmount)} ({selectedTx.refundReason})</div>}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Company Subscription History Modal */}
      {selectedCompanyId && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="w-full max-w-3xl rounded-2xl max-h-[85vh] overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border">
              <CardTitle className="text-base font-bold">
                {companyHistory?.company?.name || 'Company'} — Complete Subscription & Payment History
              </CardTitle>
              <Button size="sm" variant="ghost" onClick={() => setSelectedCompanyId(null)}>
                <X className="w-4 h-4" />
              </Button>
            </CardHeader>
            <CardContent className="p-5 space-y-4 text-sm">
              <div className="p-3 rounded-xl bg-secondary/40">
                <strong>Current Status:</strong> {companyHistory?.currentSubscription?.status || 'none'} •{' '}
                <strong>Plan:</strong> {companyHistory?.currentSubscription?.activePlanName || '—'} •{' '}
                <strong>Trial Used:</strong> {companyHistory?.currentSubscription?.trialUsed ? 'Yes' : 'No'}
              </div>
              <div>
                <h4 className="font-bold mb-2">Subscription Records ({companyHistory?.subscriptionHistory?.length || 0})</h4>
                {(companyHistory?.subscriptionHistory || []).map((r) => (
                  <div key={r._id} className="border-b border-border py-2 flex justify-between text-xs">
                    <span>{r.planName} ({fmtDt(r.startDate)} → {fmtDt(r.expiryDate)})</span>
                    <span className="font-bold">{r.status.toUpperCase()} • {inr(r.totalAmount)}</span>
                  </div>
                ))}
              </div>
              <div>
                <h4 className="font-bold mb-2">Transactions & Invoices ({companyHistory?.transactions?.length || 0})</h4>
                {(companyHistory?.transactions || []).map((tx) => (
                  <div key={tx.transactionId} className="border-b border-border py-2 flex justify-between text-xs">
                    <span>{tx.transactionId} • {tx.invoiceNumber} • {tx.planName}</span>
                    <span className="font-bold">{tx.status.toUpperCase()} • {inr(tx.totalAmount)}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Subscription Pack Extender Dialog */}
      <Dialog open={Boolean(extendTargetCompany)} onOpenChange={(o) => !o && setExtendTargetCompany(null)}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-[#0D9488]" />
              Subscription Pack Extender
            </DialogTitle>
            <DialogDescription>
              {extendTargetCompany?.companyName} — Current: {extendTargetCompany?.activePlanName || 'None'} (Expires:{' '}
              {extendTargetCompany?.currentPeriodEnd ? fmtDt(extendTargetCompany.currentPeriodEnd) : '—'})
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!extendTargetCompany) return;
              const val = parseInt(extendDurationValue, 10);
              if (!Number.isFinite(val) || val <= 0) {
                toast.error('Please enter a positive duration');
                return;
              }
              try {
                const res = await extendSubMutation.mutateAsync({
                  companyId: extendTargetCompany.companyId,
                  planCode: extendPlanCode,
                  durationValue: val,
                  durationUnit: extendDurationUnit,
                  note: extendNote.trim(),
                  idempotencyKey: `ext-${extendTargetCompany.companyId}-${extendPlanCode}-${val}-${extendDurationUnit}-${Date.now()}`,
                });
                toast.success(`Extended ${extendTargetCompany.companyName} until ${fmtDt(res.newExpiry)}`);
                setExtendTargetCompany(null);
              } catch (err) {
                toast.error(err?.message || 'Failed to extend subscription');
              }
            }}
            className="space-y-3"
          >
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Subscription Plan</Label>
              <select
                value={extendPlanCode}
                onChange={(e) => setExtendPlanCode(e.target.value)}
                className="w-full h-9 rounded-xl border border-input bg-background px-3 text-xs font-semibold"
              >
                <option value="trial">Free Trial</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
                <option value="three_year">Three-Year Plan</option>
              </select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Quick Presets</Label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: '15 Days', v: '15', u: 'days' },
                  { label: '1 Month', v: '1', u: 'months' },
                  { label: '2 Months', v: '2', u: 'months' },
                  { label: '1 Year', v: '1', u: 'years' },
                ].map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setExtendDurationValue(p.v);
                      setExtendDurationUnit(p.u);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                      extendDurationValue === p.v && extendDurationUnit === p.u
                        ? 'bg-[#0D9488] text-white border-[#0D9488]'
                        : 'bg-secondary/40 border-border hover:border-[#0D9488]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Custom Duration</Label>
                <Input
                  type="number"
                  min={1}
                  max={3650}
                  value={extendDurationValue}
                  onChange={(e) => setExtendDurationValue(e.target.value)}
                  required
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Unit</Label>
                <select
                  value={extendDurationUnit}
                  onChange={(e) => setExtendDurationUnit(e.target.value)}
                  className="w-full h-9 rounded-xl border border-input bg-background px-3 text-xs font-semibold"
                >
                  <option value="days">Days</option>
                  <option value="months">Months</option>
                  <option value="years">Years</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Note (Optional)</Label>
              <Input
                value={extendNote}
                onChange={(e) => setExtendNote(e.target.value)}
                placeholder="Reason for extension..."
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setExtendTargetCompany(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={extendSubMutation.isPending}
                className="bg-[#0D9488] hover:bg-[#0F766E] text-white"
              >
                {extendSubMutation.isPending ? 'Extending...' : 'Confirm Extension'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
