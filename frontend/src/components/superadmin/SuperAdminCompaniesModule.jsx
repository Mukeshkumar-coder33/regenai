import React, { useEffect, useState, useCallback } from 'react';
import {
  Building2,
  Search,
  Filter,
  ArrowLeft,
  Users,
  Mail,
  Phone,
  MapPin,
  CreditCard,
  Calendar,
  RefreshCw,
  Trash2,
  UserMinus,
  AlertTriangle,
  History,
} from 'lucide-react';
import { toast } from 'sonner';
import { saGet, saDelete, formatInr, formatIstDate, formatIstDateTime } from './superAdminApi';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';

const PLAN_FILTERS = [
  { value: 'all', label: 'All Companies' },
  { value: 'trial', label: 'Free Trial' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'One Year' },
  { value: 'three_year', label: 'Three Years' },
];

export default function SuperAdminCompaniesModule({ initialCompanyId = null, onClearInitialCompany }) {
  const [companies, setCompanies] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [search, setSearch] = useState('');
  const [planFilter, setPlanFilter] = useState('all');
  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Company Detail State
  const [selectedCompanyId, setSelectedCompanyId] = useState(initialCompanyId);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [empSearch, setEmpSearch] = useState('');

  // Deletion & Removal State
  const [deleteCompanyOpen, setDeleteCompanyOpen] = useState(false);
  const [deleteConfirmName, setDeleteConfirmName] = useState('');
  const [deletingCompany, setDeletingCompany] = useState(false);
  const [removeEmpTarget, setRemoveEmpTarget] = useState(null);
  const [removeReasonPreset, setRemoveReasonPreset] = useState('Employment terminated');
  const [removeCustomReason, setRemoveCustomReason] = useState('');
  const [removingEmp, setRemovingEmp] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditItems, setAuditItems] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);

  useEffect(() => {
    if (initialCompanyId) setSelectedCompanyId(initialCompanyId);
  }, [initialCompanyId]);

  const loadCompanies = useCallback(async (page = 1) => {
    try {
      setLoading(true);
      setError('');
      const res = await saGet('/api/superadmin/subscriptions/companies-directory', {
        q: search,
        plan: planFilter,
        page,
        limit: 25,
      });
      setCompanies(res.companies || []);
      setPagination(res.pagination || { page: 1, total: 0, totalPages: 1 });
    } catch (e) {
      setError(e.message || 'Failed to load companies');
    } finally {
      setLoading(false);
    }
  }, [search, planFilter]);

  useEffect(() => {
    const t = setTimeout(() => loadCompanies(1), 220);
    return () => clearTimeout(t);
  }, [loadCompanies]);

  const loadDetail = useCallback(async (cid, q = '') => {
    if (!cid) return;
    try {
      setDetailLoading(true);
      const res = await saGet(`/api/superadmin/subscriptions/companies-directory/${cid}`, {
        employeeSearch: q,
      });
      setDetail(res);
    } catch (e) {
      setError(e.message || 'Failed to load company details');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedCompanyId) return;
    const t = setTimeout(() => loadDetail(selectedCompanyId, empSearch), 200);
    return () => clearTimeout(t);
  }, [selectedCompanyId, empSearch, loadDetail]);

  const handleDeleteCompany = async () => {
    if (!detail?.company || !selectedCompanyId) return;
    setDeletingCompany(true);
    try {
      await saDelete(`/api/superadmin/subscriptions/companies-directory/${selectedCompanyId}`, {
        confirmationName: deleteConfirmName.trim(),
      });
      toast.success(`Company "${detail.company.name}" permanently deleted.`);
      setDeleteCompanyOpen(false);
      setDeleteConfirmName('');
      setSelectedCompanyId(null);
      setDetail(null);
      onClearInitialCompany?.();
      loadCompanies(1);
    } catch (e) {
      toast.error(e.message || 'Failed to delete company');
    } finally {
      setDeletingCompany(false);
    }
  };

  const handleRemoveEmployee = async () => {
    if (!removeEmpTarget || !selectedCompanyId) return;
    const reason =
      removeReasonPreset === 'Other administrative reason'
        ? removeCustomReason.trim()
        : removeCustomReason.trim() || removeReasonPreset;
    if (reason.length < 3) {
      toast.error('Removal reason is mandatory (minimum 3 characters).');
      return;
    }
    setRemovingEmp(true);
    try {
      await saDelete(
        `/api/superadmin/subscriptions/companies-directory/${selectedCompanyId}/employees/${removeEmpTarget.id}`,
        { reason }
      );
      toast.success(`Removed "${removeEmpTarget.name}" and notified company owner.`);
      setRemoveEmpTarget(null);
      setRemoveCustomReason('');
      loadDetail(selectedCompanyId, empSearch);
      loadCompanies(pagination.page || 1);
    } catch (e) {
      toast.error(e.message || 'Failed to remove employee');
    } finally {
      setRemovingEmp(false);
    }
  };

  const loadAuditHistory = async () => {
    setAuditOpen(true);
    setAuditLoading(true);
    try {
      const res = await saGet('/api/superadmin/subscriptions/deletion-audit', { limit: 50 });
      setAuditItems(res.items || []);
    } catch (e) {
      toast.error(e.message || 'Failed to load audit history');
    } finally {
      setAuditLoading(false);
    }
  };

  if (selectedCompanyId) {
    const comp = detail?.company;
    const owner = detail?.owner;
    const sub = detail?.subscription;

    return (
      <div className="space-y-5 pb-10">
        <div className="flex items-center justify-between gap-3">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 rounded-xl"
            onClick={() => {
              setSelectedCompanyId(null);
              setDetail(null);
              setEmpSearch('');
              onClearInitialCompany?.();
            }}
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Companies
          </Button>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => loadDetail(selectedCompanyId, empSearch)}
              disabled={detailLoading}
              className="gap-1.5 rounded-xl"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${detailLoading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            {comp && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setDeleteConfirmName('');
                  setDeleteCompanyOpen(true);
                }}
                className="gap-1.5 rounded-xl border-rose-500/40 text-rose-600 hover:bg-rose-500/10"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Company
              </Button>
            )}
          </div>
        </div>

        {detailLoading && !detail ? (
          <div className="h-48 rounded-2xl border border-border bg-card animate-pulse" />
        ) : comp ? (
          <>
            {/* Company + Owner + Subscription Header */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-2.5">
                <div className="flex items-center gap-3">
                  {comp.logo ? (
                    <img src={comp.logo} alt={comp.name} className="w-12 h-12 rounded-xl object-cover border border-border" />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-[#15966A]/10 text-[#087A57] flex items-center justify-center">
                      <Building2 className="w-6 h-6" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-foreground truncate">{comp.name}</h2>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-secondary text-foreground font-medium">
                      {comp.category}
                    </span>
                  </div>
                </div>
                <div className="text-xs text-muted-foreground space-y-1 pt-2">
                  <p className="flex items-center gap-1.5"><Mail className="w-3.5 h-3.5" /> {comp.email || '—'}</p>
                  <p className="flex items-center gap-1.5"><Phone className="w-3.5 h-3.5" /> {comp.phoneNumber || '—'}</p>
                  <p className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" /> {[comp.city, comp.state].filter(Boolean).join(', ') || '—'}</p>
                  <p className="flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5" /> Registered: {formatIstDate(comp.createdAt)}</p>
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-2">
                <h3 className="text-sm font-bold text-foreground">Company Owner & Headcount</h3>
                <div className="text-xs text-muted-foreground space-y-1.5 pt-1">
                  <p><span className="font-semibold text-foreground">Owner:</span> {owner?.name || '—'}</p>
                  <p><span className="font-semibold text-foreground">Username:</span> {owner?.username || owner?.userId || '—'}</p>
                  <p><span className="font-semibold text-foreground">Email:</span> {owner?.email || '—'}</p>
                  <p><span className="font-semibold text-foreground">Phone:</span> {owner?.phone || '—'}</p>
                  <div className="pt-2 border-t border-border/70 flex items-center justify-between">
                    <span className="font-semibold text-foreground">Active Employees</span>
                    <span className="text-base font-bold text-[#087A57] dark:text-[#45CFC0]">{detail.employeeCount ?? 0}</span>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-2">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-[#15966A]" /> Current Subscription
                </h3>
                <div className="text-xs text-muted-foreground space-y-1.5 pt-1">
                  <p><span className="font-semibold text-foreground">Plan:</span> {sub?.activePlanName || 'Not Activated'}</p>
                  <p><span className="font-semibold text-foreground">Status:</span> <span className="uppercase font-semibold">{sub?.status || 'none'}</span></p>
                  <p><span className="font-semibold text-foreground">Start:</span> {formatIstDate(sub?.currentPeriodStart)}</p>
                  <p><span className="font-semibold text-foreground">Expiry:</span> {formatIstDate(sub?.currentPeriodEnd)}</p>
                  <p><span className="font-semibold text-foreground">Plan Amount:</span> {formatInr(sub?.totalAmount || 0)}</p>
                </div>
              </div>
            </div>

            {/* Employees List (Strictly Isolated to this Company, Excludes Owner) */}
            <div className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#15966A]" />
                    Company Employees ({detail?.employees?.length || 0})
                  </h3>
                  <p className="text-xs text-muted-foreground">Showing only employees belonging to {comp.name} (owner excluded).</p>
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={empSearch}
                    onChange={(e) => setEmpSearch(e.target.value)}
                    placeholder="Search employees..."
                    className="pl-9 rounded-xl h-9 text-xs"
                  />
                </div>
              </div>

              {(detail?.employees || []).length === 0 ? (
                <p className="text-xs text-muted-foreground py-8 text-center">No matching employees found for this company.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-border text-muted-foreground">
                        <th className="py-2.5 px-3 font-semibold">Employee</th>
                        <th className="py-2.5 px-3 font-semibold">Username</th>
                        <th className="py-2.5 px-3 font-semibold">Email</th>
                        <th className="py-2.5 px-3 font-semibold">Mobile</th>
                        <th className="py-2.5 px-3 font-semibold">Designation / Dept</th>
                        <th className="py-2.5 px-3 font-semibold">Status</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {detail.employees.map((emp) => (
                        <tr key={emp.id} className="hover:bg-muted/30">
                          <td className="py-2.5 px-3 font-semibold text-foreground">{emp.name}</td>
                          <td className="py-2.5 px-3 text-muted-foreground">{emp.username || emp.userId}</td>
                          <td className="py-2.5 px-3 text-muted-foreground">{emp.email || '—'}</td>
                          <td className="py-2.5 px-3 text-muted-foreground">{emp.phone || '—'}</td>
                          <td className="py-2.5 px-3 text-muted-foreground">
                            {[emp.designation, emp.department].filter(Boolean).join(' · ') || '—'}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              emp.status === 'active'
                                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : 'bg-slate-500/10 text-slate-600 dark:text-slate-300'
                            }`}>
                              {emp.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setRemoveEmpTarget(emp);
                                setRemoveReasonPreset('Employment terminated');
                                setRemoveCustomReason('');
                              }}
                              className="h-7 px-2 text-xs text-rose-600 hover:bg-rose-500/10 gap-1"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                              Remove
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Subscription & Payment History */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
                <h3 className="text-sm font-bold text-foreground mb-3">Subscription History</h3>
                {(detail?.subscriptionHistory || []).length === 0 ? (
                  <p className="text-xs text-muted-foreground py-4 text-center">No subscription history.</p>
                ) : (
                  <div className="divide-y divide-border/70 text-xs">
                    {detail.subscriptionHistory.map((r) => (
                      <div key={r._id} className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-foreground">{r.planName}</p>
                          <p className="text-muted-foreground">{formatIstDate(r.startDate)} → {formatIstDate(r.expiryDate)}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-bold text-foreground">{formatInr(r.totalAmount)}</p>
                          <span className="text-[10px] uppercase font-semibold text-muted-foreground">{r.status}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
                <h3 className="text-sm font-bold text-foreground mb-3">Payment History</h3>
                {(detail?.paymentHistory || []).length === 0 ? (
                  <p className="text-xs text-muted-foreground py-4 text-center">No payment transactions.</p>
                ) : (
                  <div className="divide-y divide-border/70 text-xs">
                    {detail.paymentHistory.map((tx) => (
                      <div key={tx.id} className="py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground truncate">{tx.planName} ({tx.transactionId})</p>
                          <p className="text-muted-foreground">{formatIstDate(tx.paymentDate)}</p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-bold text-foreground">{formatInr(tx.amount)}</p>
                          <span className="text-[10px] uppercase font-semibold text-muted-foreground">{tx.status}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : null}

        {/* Delete Company Confirmation Dialog */}
        <Dialog open={deleteCompanyOpen} onOpenChange={setDeleteCompanyOpen}>
          <DialogContent className="sm:max-w-[480px] max-h-[90dvh] overflow-y-auto rounded-2xl border-rose-200 dark:border-rose-800 bg-card">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base font-bold text-rose-600">
                <AlertTriangle className="w-5 h-5" />
                <span>Permanently Delete Company</span>
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground pt-1">
                This will permanently delete the company, all employee accounts, attendance, leaves, tasks, projects, conversations, and company-owned media. Financial/tax audit records are preserved for compliance.
              </DialogDescription>
            </DialogHeader>
            {comp && (
              <div className="space-y-4 text-xs">
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 space-y-1.5">
                  <p><span className="font-semibold">Company Name:</span> {comp.name}</p>
                  <p><span className="font-semibold">Company Owner:</span> {owner?.name || comp.ownerName || '—'}</p>
                  <p><span className="font-semibold">Total Employees:</span> {detail?.employeeCount ?? 0}</p>
                  <p><span className="font-semibold">Current Plan:</span> {sub?.activePlanName || 'Not Activated'}</p>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    Type <span className="font-bold text-rose-600">{comp.name}</span> to confirm permanent deletion:
                  </Label>
                  <Input
                    value={deleteConfirmName}
                    onChange={(e) => setDeleteConfirmName(e.target.value)}
                    placeholder={comp.name}
                    className="h-9 rounded-xl text-xs"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                  <Button type="button" variant="outline" size="sm" onClick={() => setDeleteCompanyOpen(false)} className="rounded-xl h-9 text-xs">
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleDeleteCompany}
                    disabled={deletingCompany || deleteConfirmName.trim().toLowerCase() !== String(comp.name || '').trim().toLowerCase()}
                    className="rounded-xl h-9 text-xs bg-rose-600 hover:bg-rose-700 text-white"
                  >
                    {deletingCompany ? 'Deleting...' : 'Permanently Delete Company'}
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>

        {/* Remove Employee Confirmation Dialog */}
        <Dialog open={!!removeEmpTarget} onOpenChange={(open) => { if (!open) setRemoveEmpTarget(null); }}>
          <DialogContent className="sm:max-w-[460px] max-h-[90dvh] overflow-y-auto rounded-2xl border-rose-200 dark:border-rose-800 bg-card">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base font-bold text-rose-600">
                <UserMinus className="w-5 h-5" />
                <span>Remove Employee</span>
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground pt-1">
                The employee account will be removed and the company owner will receive an Employee Removal Notice with your reason.
              </DialogDescription>
            </DialogHeader>
            {removeEmpTarget && (
              <div className="space-y-4 text-xs">
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 space-y-1">
                  <p><span className="font-semibold">Employee:</span> {removeEmpTarget.name}</p>
                  <p><span className="font-semibold">Employee ID:</span> {removeEmpTarget.id}</p>
                  <p><span className="font-semibold">Company:</span> {comp?.name || '—'}</p>
                  <p><span className="font-semibold">Designation / Dept:</span> {[removeEmpTarget.designation, removeEmpTarget.department].filter(Boolean).join(' · ') || '—'}</p>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Removal Reason <span className="text-rose-500">*</span></Label>
                  <Select value={removeReasonPreset} onValueChange={setRemoveReasonPreset}>
                    <SelectTrigger className="h-9 rounded-xl text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Employment terminated">Employment terminated</SelectItem>
                      <SelectItem value="Employee resignation">Employee resignation</SelectItem>
                      <SelectItem value="Duplicate employee account">Duplicate employee account</SelectItem>
                      <SelectItem value="Account created incorrectly">Account created incorrectly</SelectItem>
                      <SelectItem value="Other administrative reason">Other administrative reason</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    {removeReasonPreset === 'Other administrative reason' ? 'Custom Reason (Required) *' : 'Additional Details (Optional)'}
                  </Label>
                  <Input
                    value={removeCustomReason}
                    onChange={(e) => setRemoveCustomReason(e.target.value)}
                    placeholder="Enter reason for employee removal..."
                    className="h-9 rounded-xl text-xs"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                  <Button type="button" variant="outline" size="sm" onClick={() => setRemoveEmpTarget(null)} className="rounded-xl h-9 text-xs">
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleRemoveEmployee}
                    disabled={removingEmp}
                    className="rounded-xl h-9 text-xs bg-rose-600 hover:bg-rose-700 text-white"
                  >
                    {removingEmp ? 'Removing...' : 'Confirm Employee Removal'}
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-10">
      {/* Search + Subscription Filter Bar */}
      <div className="rounded-2xl border border-border bg-card p-4 shadow-xs flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by company name, owner, email, phone, or category..."
            className="pl-9 rounded-xl h-10 text-sm"
          />
        </div>
        <div className="relative flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadAuditHistory}
            className="gap-2 rounded-xl h-10 px-3.5"
          >
            <History className="w-4 h-4 text-[#15966A]" />
            <span>Audit History</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowFilterMenu((v) => !v)}
            className="gap-2 rounded-xl h-10 px-3.5"
          >
            <Filter className="w-4 h-4 text-[#15966A]" />
            <span>{PLAN_FILTERS.find((f) => f.value === planFilter)?.label || 'Filter'}</span>
          </Button>
          {showFilterMenu && (
            <div className="absolute right-0 top-12 z-30 w-48 rounded-xl border border-border bg-popover p-1.5 shadow-lg">
              {PLAN_FILTERS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setPlanFilter(opt.value);
                    setShowFilterMenu(false);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                    planFilter === opt.value
                      ? 'bg-[#DDF1E2] text-[#087A57] dark:bg-[#123A3C] dark:text-[#45CFC0]'
                      : 'hover:bg-muted text-foreground'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
          {error}
        </div>
      )}

      {/* Companies Grid / Table */}
      {loading && companies.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-36 rounded-2xl border border-border bg-card animate-pulse" />
          ))}
        </div>
      ) : companies.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          No companies matched your search or subscription filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {companies.map((c) => (
            <button
              key={c.companyId}
              type="button"
              onClick={() => setSelectedCompanyId(c.companyId)}
              className="text-left rounded-2xl border border-border bg-card p-5 shadow-xs hover:border-[#15966A]/50 transition-all cursor-pointer space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {c.logo ? (
                    <img src={c.logo} alt={c.companyName} className="w-11 h-11 rounded-xl object-cover border border-border shrink-0" />
                  ) : (
                    <div className="w-11 h-11 rounded-xl bg-[#15966A]/10 text-[#087A57] dark:text-[#45CFC0] flex items-center justify-center shrink-0">
                      <Building2 className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-foreground truncate">{c.companyName}</h3>
                    <p className="text-xs text-muted-foreground truncate">Owner: {c.ownerName || '—'}</p>
                  </div>
                </div>
                <span className={`text-[10px] font-semibold px-2.5 py-1 rounded-full shrink-0 ${
                  c.subscriptionStatus === 'active'
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : c.subscriptionStatus === 'trial'
                    ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300'
                    : c.subscriptionStatus === 'expired'
                    ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                    : 'bg-slate-500/10 text-slate-600 dark:text-slate-300'
                }`}>
                  {c.activePlanName}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground pt-1">
                <p className="truncate">Email: <span className="text-foreground">{c.email || '—'}</span></p>
                <p className="truncate">Mobile: <span className="text-foreground">{c.phoneNumber || '—'}</span></p>
                <p className="truncate">Category: <span className="text-foreground">{c.category}</span></p>
                <p>Employees: <span className="font-bold text-[#087A57] dark:text-[#45CFC0]">{c.employeeCount}</span></p>
                <p className="truncate">Start: <span className="text-foreground">{formatIstDate(c.currentPeriodStart)}</span></p>
                <p className="truncate">Expiry: <span className="text-foreground">{formatIstDate(c.currentPeriodEnd)}</span></p>
              </div>

              <div className="pt-2 border-t border-border/60 flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Registered {formatIstDate(c.createdAt)}</span>
                <span className="font-semibold text-[#087A57] dark:text-[#45CFC0]">View Details →</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-muted-foreground">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} companies)
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.page <= 1}
              onClick={() => loadCompanies(pagination.page - 1)}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => loadCompanies(pagination.page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      {/* Deletion Audit History Dialog */}
      <Dialog open={auditOpen} onOpenChange={setAuditOpen}>
        <DialogContent className="sm:max-w-[640px] max-h-[90dvh] overflow-y-auto rounded-2xl bg-card">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <History className="w-4 h-4 text-[#15966A]" />
              <span>Super Admin Deletion Audit History</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Audit trail of permanent company deletions and employee removals.
            </DialogDescription>
          </DialogHeader>
          {auditLoading ? (
            <div className="py-10 text-center text-xs text-muted-foreground">Loading audit history...</div>
          ) : auditItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">No deletion audit records found.</div>
          ) : (
            <div className="space-y-2.5 max-h-[60vh] overflow-y-auto pr-1">
              {auditItems.map((item) => (
                <div key={item._id} className="p-3 rounded-xl border border-border bg-muted/20 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      item.actionType === 'company_delete'
                        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    }`}>
                      {item.actionType === 'company_delete' ? 'Company Deleted' : 'Employee Removed'}
                    </span>
                    <span className="text-[11px] text-muted-foreground">{formatIstDateTime(item.createdAt)}</span>
                  </div>
                  <p className="font-semibold text-foreground">
                    {item.companyName || item.companyId}
                    {item.employeeName ? ` · ${item.employeeName} (${item.employeeId})` : ''}
                  </p>
                  {item.reason && <p className="text-muted-foreground">Reason: {item.reason}</p>}
                  <p className="text-[11px] text-muted-foreground">
                    Initiated by: {item.initiatedBy} ({item.initiatedRole}) · Status: {item.status}
                  </p>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
