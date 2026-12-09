import React, { useEffect, useState, useCallback } from 'react';
import {
  CreditCard,
  Search,
  RefreshCw,
  IndianRupee,
  CheckCircle2,
  Clock,
  XCircle,
  RotateCcw,
  Sliders,
  History,
  ShieldAlert,
} from 'lucide-react';
import { saGet, saPut, formatInr, formatIstDate, formatIstDateTime } from './superAdminApi';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';

const PLAN_OPTIONS = [
  { value: 'all', label: 'All Plans' },
  { value: 'trial', label: 'Free Trial' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'One Year' },
  { value: 'three_year', label: 'Three Years' },
];

const STATUS_OPTIONS = [
  { value: 'all', label: 'All Statuses' },
  { value: 'successful', label: 'Success' },
  { value: 'pending', label: 'Pending' },
  { value: 'failed', label: 'Failed' },
  { value: 'refunded', label: 'Refunded' },
];

const DATE_PRESETS = [
  { value: 'all', label: 'All Time' },
  { value: 'today', label: 'Today' },
  { value: 'this_month', label: 'This Month' },
  { value: 'prev_month', label: 'Previous Month' },
  { value: 'this_year', label: 'This Year' },
  { value: 'custom', label: 'Custom Range' },
];

export default function SuperAdminPaymentsModule() {
  const [subTab, setSubTab] = useState('ledger'); // 'ledger' | 'plans'

  // Ledger state
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [planCode, setPlanCode] = useState('all');
  const [status, setStatus] = useState('all');
  const [datePreset, setDatePreset] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);

  // Plans state
  const [plansData, setPlansData] = useState(null);
  const [plansLoading, setPlansLoading] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [editForm, setEditForm] = useState({
    baseFee: '',
    perEmployeeFee: '',
    durationDays: '',
    durationYears: '',
    maxEmployees: '',
    changeReason: '',
  });
  const [previewEmpCount, setPreviewEmpCount] = useState(10);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);

  const loadPayments = useCallback(async (targetPage = page) => {
    try {
      setLoading(true);
      const params = { q: search, planCode, status, page: targetPage, limit: 25 };
      if (datePreset === 'custom') {
        if (startDate) params.startDate = startDate;
        if (endDate) params.endDate = endDate;
      } else if (datePreset !== 'all') {
        params.datePreset = datePreset;
      }
      const res = await saGet('/api/superadmin/subscriptions/payments', params);
      setData(res);
    } catch (e) {
      toast.error(e.message || 'Failed to load payments');
    } finally {
      setLoading(false);
    }
  }, [search, planCode, status, datePreset, startDate, endDate, page]);

  useEffect(() => {
    if (subTab !== 'ledger') return;
    const t = setTimeout(() => loadPayments(page), 220);
    return () => clearTimeout(t);
  }, [subTab, loadPayments, page]);

  const loadPlans = useCallback(async () => {
    try {
      setPlansLoading(true);
      const res = await saGet('/api/superadmin/subscriptions/plans');
      setPlansData(res);
    } catch (e) {
      toast.error(e.message || 'Failed to load subscription plans');
    } finally {
      setPlansLoading(false);
    }
  }, []);

  useEffect(() => {
    if (subTab === 'plans') loadPlans();
  }, [subTab, loadPlans]);

  const startEditPlan = (plan) => {
    setEditingPlan(plan);
    setEditForm({
      baseFee: String(plan.baseFee ?? 0),
      perEmployeeFee: String(plan.perEmployeeFee ?? 0),
      durationDays: plan.durationDays ? String(plan.durationDays) : '',
      durationYears: plan.durationYears ? String(plan.durationYears) : '',
      maxEmployees: plan.maxEmployees ? String(plan.maxEmployees) : '',
      changeReason: '',
    });
    setConfirmSaveOpen(false);
  };

  const handleConfirmSavePlan = async () => {
    if (!editingPlan) return;
    try {
      setSavingPlan(true);
      const payload = {
        baseFee: Number(editForm.baseFee || 0),
        perEmployeeFee: Number(editForm.perEmployeeFee || 0),
        changeReason: editForm.changeReason || 'Super Admin plan pricing update',
      };
      if (editingPlan.code === 'trial' || editingPlan.code === 'yearly') {
        payload.durationDays = Number(editForm.durationDays || editingPlan.durationDays || 30);
      }
      if (editingPlan.code === 'three_year') {
        payload.durationYears = Number(editForm.durationYears || editingPlan.durationYears || 3);
      }
      if (editingPlan.code === 'trial') {
        payload.maxEmployees = editForm.maxEmployees === '' ? null : Number(editForm.maxEmployees);
      }
      const res = await saPut(`/api/superadmin/subscriptions/plans/${editingPlan.code}`, payload);
      toast.success(res.message || 'Plan pricing updated');
      setPlansData({ plans: res.plans, history: res.history });
      setEditingPlan(null);
      setConfirmSaveOpen(false);
    } catch (e) {
      toast.error(e.message || 'Failed to update plan pricing');
    } finally {
      setSavingPlan(false);
    }
  };

  const s = data?.summary || {};
  const previewTotal =
    Number(editForm.baseFee || 0) +
    Number(editForm.perEmployeeFee || 0) * Math.max(0, Number(previewEmpCount || 0));

  return (
    <div className="space-y-5 pb-10">
      {/* Sub-navigation inside Payments */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-border bg-card p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setSubTab('ledger')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors ${
              subTab === 'ledger'
                ? 'bg-[#DDF1E2] text-[#087A57] dark:bg-[#123A3C] dark:text-[#45CFC0]'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <CreditCard className="w-4 h-4" />
            Revenue & Payments
          </button>
          <button
            type="button"
            onClick={() => setSubTab('plans')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors ${
              subTab === 'plans'
                ? 'bg-[#DDF1E2] text-[#087A57] dark:bg-[#123A3C] dark:text-[#45CFC0]'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Sliders className="w-4 h-4" />
            Subscription Plans
          </button>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => (subTab === 'ledger' ? loadPayments(page) : loadPlans())}
          className="gap-1.5 rounded-xl"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${(loading || plansLoading) ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {subTab === 'ledger' ? (
        <>
          {/* A. Revenue Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
              <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                <IndianRupee className="w-3.5 h-3.5 text-[#15966A]" /> Total Collected Revenue
              </p>
              <p className="text-2xl font-bold text-foreground mt-2">{formatInr(s.totalRevenue)}</p>
              <p className="text-[11px] text-muted-foreground mt-1">Net of refunds · Excludes pending/failed/trial</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
              <p className="text-xs font-medium text-muted-foreground">Financial Year Revenue</p>
              <p className="text-2xl font-bold text-[#087A57] dark:text-[#45CFC0] mt-2">{formatInr(s.financialYearRevenue)}</p>
              <p className="text-[11px] text-muted-foreground mt-1">Calendar Year: {formatInr(s.calendarYearRevenue)}</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
              <p className="text-xs font-medium text-muted-foreground">This Month Revenue</p>
              <p className="text-2xl font-bold text-foreground mt-2">{formatInr(s.monthlyRevenue)}</p>
              <p className="text-[11px] text-muted-foreground mt-1">Annual Revenue: {formatInr(s.annualRevenue)}</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
              <p className="text-xs font-medium text-muted-foreground">Payment Status Breakdown</p>
              <div className="grid grid-cols-2 gap-1.5 mt-2 text-xs">
                <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" /> {s.successfulCount ?? 0} Paid
                </span>
                <span className="flex items-center gap-1 text-amber-600 dark:text-amber-300 font-semibold">
                  <Clock className="w-3.5 h-3.5" /> {s.pendingCount ?? 0} Pending
                </span>
                <span className="flex items-center gap-1 text-rose-600 dark:text-rose-300 font-semibold">
                  <XCircle className="w-3.5 h-3.5" /> {s.failedCount ?? 0} Failed
                </span>
                <span className="flex items-center gap-1 text-sky-600 dark:text-sky-300 font-semibold">
                  <RotateCcw className="w-3.5 h-3.5" /> {s.refundedCount ?? 0} Refunded
                </span>
              </div>
            </div>
          </div>

          {/* C. Search & Filters */}
          <div className="rounded-2xl border border-border bg-card p-4 shadow-xs space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => { setPage(1); setSearch(e.target.value); }}
                  placeholder="Search company, owner, plan, TX ID..."
                  className="pl-9 rounded-xl h-9 text-xs"
                />
              </div>
              <select
                value={planCode}
                onChange={(e) => { setPage(1); setPlanCode(e.target.value); }}
                className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium text-foreground"
              >
                {PLAN_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <select
                value={status}
                onChange={(e) => { setPage(1); setStatus(e.target.value); }}
                className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium text-foreground"
              >
                {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <select
                value={datePreset}
                onChange={(e) => { setPage(1); setDatePreset(e.target.value); }}
                className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium text-foreground"
              >
                {DATE_PRESETS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            {datePreset === 'custom' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <Label className="text-[11px] text-muted-foreground">Start Date</Label>
                  <Input type="date" value={startDate} onChange={(e) => { setPage(1); setStartDate(e.target.value); }} className="h-9 rounded-xl text-xs" />
                </div>
                <div>
                  <Label className="text-[11px] text-muted-foreground">End Date</Label>
                  <Input type="date" value={endDate} onChange={(e) => { setPage(1); setEndDate(e.target.value); }} className="h-9 rounded-xl text-xs" />
                </div>
              </div>
            )}
          </div>

          {/* B. Company Payment Records */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
            <h3 className="text-sm font-bold text-foreground mb-3">Company Subscription Payment Records</h3>
            {(data?.transactions || []).length === 0 ? (
              <p className="text-xs text-muted-foreground py-10 text-center">No payment records match the selected filters.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-border text-muted-foreground">
                      <th className="py-2.5 px-3 font-semibold">Company / Owner</th>
                      <th className="py-2.5 px-3 font-semibold">Plan & Type</th>
                      <th className="py-2.5 px-3 font-semibold">Amount</th>
                      <th className="py-2.5 px-3 font-semibold">Payment Date</th>
                      <th className="py-2.5 px-3 font-semibold">Period</th>
                      <th className="py-2.5 px-3 font-semibold">Transaction ID</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {data.transactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-muted/30">
                        <td className="py-2.5 px-3">
                          <p className="font-semibold text-foreground">{tx.companyName || '—'}</p>
                          <p className="text-[11px] text-muted-foreground">{tx.ownerName || '—'}</p>
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-medium text-foreground">{tx.planName}</p>
                          <span className="text-[10px] text-muted-foreground">
                            {tx.isRenewal ? 'Renewal' : 'New Subscription'} {tx.paymentMethod ? `· ${tx.paymentMethod}` : ''}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-bold text-foreground">
                          {formatInr(tx.amount)}
                          {tx.refundAmount > 0 && (
                            <p className="text-[10px] text-rose-600 font-normal">Refund: {formatInr(tx.refundAmount)}</p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-muted-foreground">{formatIstDateTime(tx.paymentDate)}</td>
                        <td className="py-2.5 px-3 text-muted-foreground">
                          {formatIstDate(tx.subscriptionStartDate)} → {formatIstDate(tx.subscriptionExpiryDate)}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-muted-foreground">{tx.transactionId}</td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            tx.status === 'successful' || tx.status === 'captured'
                              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : tx.status === 'failed' || tx.status === 'cancelled'
                              ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                              : tx.status === 'refunded' || tx.status === 'partially_refunded'
                              ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300'
                              : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                          }`}>
                            {tx.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {data?.pagination?.totalPages > 1 && (
              <div className="flex items-center justify-between pt-4 mt-2 border-t border-border/60">
                <span className="text-xs text-muted-foreground">
                  Page {data.pagination.page} of {data.pagination.totalPages} ({data.pagination.total} records)
                </span>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</Button>
                  <Button variant="outline" size="sm" disabled={page >= data.pagination.totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Subscription Plan Management */
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#15966A]/30 bg-[#15966A]/5 p-4 text-xs text-foreground flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-[#087A57] dark:text-[#45CFC0] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Future Pricing Policy</p>
              <p className="text-muted-foreground mt-0.5">
                Updating a plan price creates a new version for future purchases and renewals after expiry.
                Existing active company subscriptions retain their agreed price and expiry dates until their current period ends.
              </p>
            </div>
          </div>

          {/* 4 Plans Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(plansData?.plans || []).map((p) => (
              <div key={p.code} className="rounded-2xl border border-border bg-card p-5 shadow-xs flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-foreground">{p.name}</h3>
                      <p className="text-xs text-muted-foreground">{p.durationLabel} · Version v{p.version || 1}</p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => startEditPlan(p)} className="rounded-xl text-xs">
                      Edit Pricing
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-3 mt-4 text-xs">
                    <div className="rounded-xl bg-background/70 border border-border/80 p-3">
                      <p className="text-muted-foreground">Company Base Fee</p>
                      <p className="text-lg font-bold text-foreground mt-0.5">{formatInr(p.baseFee)}</p>
                    </div>
                    <div className="rounded-xl bg-background/70 border border-border/80 p-3">
                      <p className="text-muted-foreground">Per-Employee Fee</p>
                      <p className="text-lg font-bold text-foreground mt-0.5">{formatInr(p.perEmployeeFee)}</p>
                    </div>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-3">
                    Effective: {formatIstDateTime(p.effectiveFrom)} · Updated by: {p.updatedByName || p.updatedBy || 'system'}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Edit Modal / Inline Drawer */}
          {editingPlan && (
            <div className="rounded-2xl border-2 border-[#15966A]/50 bg-card p-5 shadow-md space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-foreground">
                  Edit {editingPlan.name} (Current v{editingPlan.version || 1})
                </h3>
                <Button variant="ghost" size="sm" onClick={() => setEditingPlan(null)}>Cancel</Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <Label className="text-xs">Company Base Price (INR)</Label>
                  <Input
                    type="number"
                    min="0"
                    disabled={editingPlan.code === 'trial'}
                    value={editForm.baseFee}
                    onChange={(e) => setEditForm({ ...editForm, baseFee: e.target.value })}
                    className="mt-1 rounded-xl h-9 text-xs"
                  />
                </div>
                <div>
                  <Label className="text-xs">Per-Employee Price (INR)</Label>
                  <Input
                    type="number"
                    min="0"
                    disabled={editingPlan.code === 'trial'}
                    value={editForm.perEmployeeFee}
                    onChange={(e) => setEditForm({ ...editForm, perEmployeeFee: e.target.value })}
                    className="mt-1 rounded-xl h-9 text-xs"
                  />
                </div>
                {(editingPlan.code === 'trial' || editingPlan.code === 'yearly') && (
                  <div>
                    <Label className="text-xs">Duration (Days)</Label>
                    <Input
                      type="number"
                      min="1"
                      value={editForm.durationDays}
                      onChange={(e) => setEditForm({ ...editForm, durationDays: e.target.value })}
                      className="mt-1 rounded-xl h-9 text-xs"
                    />
                  </div>
                )}
                {editingPlan.code === 'three_year' && (
                  <div>
                    <Label className="text-xs">Duration (Years)</Label>
                    <Input
                      type="number"
                      min="1"
                      value={editForm.durationYears}
                      onChange={(e) => setEditForm({ ...editForm, durationYears: e.target.value })}
                      className="mt-1 rounded-xl h-9 text-xs"
                    />
                  </div>
                )}
                {editingPlan.code === 'trial' && (
                  <div>
                    <Label className="text-xs">Max Employees (blank = unlimited)</Label>
                    <Input
                      type="number"
                      min="1"
                      value={editForm.maxEmployees}
                      onChange={(e) => setEditForm({ ...editForm, maxEmployees: e.target.value })}
                      className="mt-1 rounded-xl h-9 text-xs"
                    />
                  </div>
                )}
                <div className="sm:col-span-2">
                  <Label className="text-xs">Change Reason (Audit Trail)</Label>
                  <Input
                    value={editForm.changeReason}
                    onChange={(e) => setEditForm({ ...editForm, changeReason: e.target.value })}
                    placeholder="e.g. Annual pricing revision"
                    className="mt-1 rounded-xl h-9 text-xs"
                  />
                </div>
              </div>

              {/* Live Price Preview */}
              <div className="rounded-xl bg-muted/50 border border-border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-foreground">Live Preview for</span>
                  <Input
                    type="number"
                    min="1"
                    value={previewEmpCount}
                    onChange={(e) => setPreviewEmpCount(Number(e.target.value || 0))}
                    className="w-20 h-8 rounded-lg text-xs text-center"
                  />
                  <span className="text-muted-foreground">employees:</span>
                </div>
                <div className="text-xs">
                  <span className="text-muted-foreground mr-3">
                    Previous: {formatInr(editingPlan.baseFee)} + {formatInr(editingPlan.perEmployeeFee)}/emp
                  </span>
                  <span className="font-bold text-sm text-[#087A57] dark:text-[#45CFC0]">
                    New Total: {formatInr(previewTotal)}
                  </span>
                </div>
              </div>

              {!confirmSaveOpen ? (
                <div className="flex justify-end">
                  <Button onClick={() => setConfirmSaveOpen(true)} className="bg-[#096544] hover:bg-[#075438] text-white rounded-xl">
                    Review & Publish Pricing
                  </Button>
                </div>
              ) : (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-foreground font-medium">
                    Confirm publishing v{(editingPlan.version || 1) + 1} for {editingPlan.name}? Existing active subscribers keep their current price until expiry.
                  </p>
                  <div className="flex gap-2 shrink-0">
                    <Button variant="outline" size="sm" onClick={() => setConfirmSaveOpen(false)}>Back</Button>
                    <Button
                      size="sm"
                      disabled={savingPlan}
                      onClick={handleConfirmSavePlan}
                      className="bg-[#096544] hover:bg-[#075438] text-white"
                    >
                      {savingPlan ? 'Publishing...' : 'Confirm Publish'}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Pricing History */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2 mb-3">
              <History className="w-4 h-4 text-[#15966A]" /> Pricing Configuration History
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="py-2 px-3">Plan</th>
                    <th className="py-2 px-3">Version</th>
                    <th className="py-2 px-3">Base Fee</th>
                    <th className="py-2 px-3">Per Employee</th>
                    <th className="py-2 px-3">Effective From</th>
                    <th className="py-2 px-3">Updated By</th>
                    <th className="py-2 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {(plansData?.history || []).map((h) => (
                    <tr key={h._id}>
                      <td className="py-2 px-3 font-semibold text-foreground">{h.name}</td>
                      <td className="py-2 px-3">v{h.version}</td>
                      <td className="py-2 px-3 font-medium">{formatInr(h.baseFee)}</td>
                      <td className="py-2 px-3 font-medium">{formatInr(h.perEmployeeFee)}</td>
                      <td className="py-2 px-3 text-muted-foreground">{formatIstDateTime(h.effectiveFrom)}</td>
                      <td className="py-2 px-3 text-muted-foreground">{h.updatedByName || h.updatedBy}</td>
                      <td className="py-2 px-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          h.isActive ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-muted text-muted-foreground'
                        }`}>
                          {h.isActive ? 'Active' : 'Archived'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
