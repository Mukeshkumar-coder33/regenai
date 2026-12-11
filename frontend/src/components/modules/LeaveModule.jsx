import { useState, useMemo, useEffect } from 'react';
import {
  useGetAllLeaveRequests,
  useGetUserLeaveRequests,
  useApplyLeave,
  useUpdateLeaveRequest,
  useGetAllHolidays,
  useGetCompanyInfo,
  useGetPayrollSettings,
  useGetAllUsers,
} from '../../hooks/useQueries';
import { authFetch } from '../../lib/utils';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import {
  Palmtree,
  Plus,
  Check,
  X,
  Clock,
  CheckCircle2,
  XCircle,
  Search,
  CalendarDays,
  AlertCircle,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { format, addDays } from 'date-fns';
import { hasUserRole, safeRandomUUID } from '@/lib/utils';

const LEAVE_TYPES = [
  { value: 'casual', label: 'Casual Leave' },
  { value: 'sick', label: 'Sick Leave' },
  { value: 'earned', label: 'Earned Leave' },
  { value: 'unpaid', label: 'Unpaid Leave' },
  { value: 'other', label: 'Other' },
];

const DEFAULT_LEAVE_POLICY = {
  carryForwardEnabled: false,
  maxCarryForwardBalance: 0,
  casualLeave: { enabled: true, monthlyEntitlement: 1, requiresApproval: true },
  sickLeave: { enabled: true, monthlyEntitlement: 1, requiresApproval: true },
  unpaidLeave: { enabled: true, approvedDeductionRate: 25, unapprovedDeductionRate: 100, sameDeductionRate: false },
};

export default function LeaveModule({ userProfile = {} }) {
  const isOwner = hasUserRole(userProfile, 'owner') || hasUserRole(userProfile, 'param');
  const isAdmin = hasUserRole(userProfile, 'admin');
  const isManager = isOwner || isAdmin;

  const myUserId = userProfile?.userId || userProfile?.id || '';
  const { data: allLeaves = [], isLoading: allLeavesLoading } = useGetAllLeaveRequests();
  const { data: myLeaves = [], isLoading: myLeavesLoading } = useGetUserLeaveRequests(myUserId || null);
  const { data: holidays = [] } = useGetAllHolidays();
  const { data: companyInfo } = useGetCompanyInfo();
  const { data: payrollSettings } = useGetPayrollSettings();
  const { data: users = [] } = useGetAllUsers();

  const applyLeave = useApplyLeave();
  const updateLeaveReq = useUpdateLeaveRequest();

  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'approved' | 'rejected'
  const [searchTerm, setSearchTerm] = useState('');
  const [applyOpen, setApplyOpen] = useState(false);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [leavePolicy, setLeavePolicy] = useState(DEFAULT_LEAVE_POLICY);
  const [policyForm, setPolicyForm] = useState(DEFAULT_LEAVE_POLICY);

  const [leaveForm, setLeaveForm] = useState({
    type: 'casual',
    startDate: format(new Date(), 'yyyy-MM-dd'),
    endDate: format(new Date(), 'yyyy-MM-dd'),
    reason: '',
  });

  useEffect(() => {
    let active = true;
    const loadPolicy = async () => {
      try {
        const res = await authFetch('/api/leaves/policy');
        if (!res.ok) return;
        const data = await res.json();
        const merged = {
          ...DEFAULT_LEAVE_POLICY,
          ...(data || {}),
          casualLeave: { ...DEFAULT_LEAVE_POLICY.casualLeave, ...(data?.casualLeave || {}) },
          sickLeave: { ...DEFAULT_LEAVE_POLICY.sickLeave, ...(data?.sickLeave || {}) },
          unpaidLeave: { ...DEFAULT_LEAVE_POLICY.unpaidLeave, ...(data?.unpaidLeave || {}) },
        };
        if (active) {
          setLeavePolicy(merged);
          setPolicyForm(merged);
        }
      } catch (_) {}
    };
    loadPolicy();
    return () => { active = false; };
  }, []);

  const holidaySet = useMemo(() => new Set((holidays || []).map((h) => h.date).filter(Boolean)), [holidays]);

  const weekOffDaysSet = useMemo(() => {
    const explicitOff = companyInfo?.workPolicy?.weeklyOffDays || payrollSettings?.weeklyOffDays;
    if (Array.isArray(explicitOff) && explicitOff.length > 0) {
      return new Set(explicitOff.map(Number).filter((n) => !Number.isNaN(n)));
    }
    const wd = Number(payrollSettings?.workingDaysPerWeek ?? companyInfo?.workingDaysPerWeek ?? 6);
    if (wd <= 5) return new Set([0, 6]);
    if (wd === 6) return new Set([0]);
    return new Set();
  }, [companyInfo, payrollSettings]);

  const countWorkingLeaveDays = (startStr, endStr) => {
    if (!startStr || !endStr) return { totalDays: 0, workingDays: 0, offOrHolidayDays: 0 };
    const start = new Date(startStr);
    const end = new Date(endStr);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
      return { totalDays: 0, workingDays: 0, offOrHolidayDays: 0 };
    }
    let d = start;
    let totalDays = 0;
    let workingDays = 0;
    let offOrHolidayDays = 0;
    while (d <= end) {
      totalDays += 1;
      const iso = format(d, 'yyyy-MM-dd');
      if (weekOffDaysSet.has(d.getDay()) || holidaySet.has(iso)) {
        offOrHolidayDays += 1;
      } else {
        workingDays += 1;
      }
      d = addDays(d, 1);
    }
    return { totalDays, workingDays, offOrHolidayDays };
  };

  const leaveDayStats = useMemo(
    () => countWorkingLeaveDays(leaveForm.startDate, leaveForm.endDate),
    [leaveForm.startDate, leaveForm.endDate, weekOffDaysSet, holidaySet]
  );

  const sourceLeaves = useMemo(() => {
    const raw = isManager ? allLeaves : myLeaves;
    return [...(raw || [])].sort((a, b) => new Date(b.createdAt || b.startDate) - new Date(a.createdAt || a.startDate));
  }, [isManager, allLeaves, myLeaves]);

  const metrics = useMemo(() => {
    const total = sourceLeaves.length;
    const pending = sourceLeaves.filter((l) => l.status === 'pending').length;
    const approved = sourceLeaves.filter((l) => l.status === 'approved').length;
    const rejected = sourceLeaves.filter((l) => l.status === 'rejected').length;
    return { total, pending, approved, rejected };
  }, [sourceLeaves]);

  const resolveUserName = (uid) => {
    const u = users.find((x) => x.userId === uid || x.id === uid || x.username === uid);
    return u ? (u.name || u.username || uid) : uid;
  };

  const filteredLeaves = useMemo(() => {
    return sourceLeaves.filter((l) => {
      if (statusFilter !== 'all' && l.status !== statusFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const name = resolveUserName(l.userId).toLowerCase();
        const reason = String(l.reason || '').toLowerCase();
        const type = String(l.type || '').toLowerCase();
        return name.includes(q) || reason.includes(q) || type.includes(q);
      }
      return true;
    });
  }, [sourceLeaves, statusFilter, searchTerm, users]);

  const handleApplySubmit = async (e) => {
    e.preventDefault();
    if (!leaveForm.startDate || !leaveForm.endDate) {
      toast.error('Please select start and end dates');
      return;
    }
    if (new Date(leaveForm.endDate) < new Date(leaveForm.startDate)) {
      toast.error('End date cannot be before start date');
      return;
    }
    if (leaveDayStats.workingDays === 0) {
      toast.error('Selected dates fall only on week offs or company holidays');
      return;
    }
    try {
      await applyLeave.mutateAsync({
        id: safeRandomUUID(),
        userId: myUserId,
        type: leaveForm.type,
        startDate: leaveForm.startDate,
        endDate: leaveForm.endDate,
        reason: leaveForm.reason.trim() || `${leaveForm.type} leave`,
        status: 'pending',
      });
      toast.success('Leave application submitted');
      setApplyOpen(false);
      setLeaveForm({
        type: 'casual',
        startDate: format(new Date(), 'yyyy-MM-dd'),
        endDate: format(new Date(), 'yyyy-MM-dd'),
        reason: '',
      });
    } catch (err) {
      toast.error(err?.message || 'Failed to apply leave');
    }
  };

  const handleSavePolicy = async (e) => {
    e.preventDefault();
    try {
      setSavingPolicy(true);
      const payload = {
        carryForwardEnabled: Boolean(policyForm.carryForwardEnabled),
        maxCarryForwardBalance: Number(policyForm.maxCarryForwardBalance || 0),
        casualLeave: {
          enabled: Boolean(policyForm.casualLeave?.enabled),
          monthlyEntitlement: Number(policyForm.casualLeave?.monthlyEntitlement || 0),
          carryForward: Boolean(policyForm.carryForwardEnabled),
          maxCarryForward: Number(policyForm.maxCarryForwardBalance || 0),
          requiresApproval: true,
        },
        sickLeave: {
          enabled: Boolean(policyForm.sickLeave?.enabled),
          monthlyEntitlement: Number(policyForm.sickLeave?.monthlyEntitlement || 0),
          carryForward: Boolean(policyForm.carryForwardEnabled),
          maxCarryForward: Number(policyForm.maxCarryForwardBalance || 0),
          requiresApproval: true,
        },
        unpaidLeave: {
          enabled: true,
          approvedDeductionRate: Number(policyForm.unpaidLeave?.approvedDeductionRate ?? 25),
          unapprovedDeductionRate: Number(policyForm.unpaidLeave?.unapprovedDeductionRate ?? 100),
          sameDeductionRate: Boolean(policyForm.unpaidLeave?.sameDeductionRate),
        },
      };
      const res = await authFetch('/api/leaves/policy', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to save leave policy');
      }
      setLeavePolicy(payload);
      setPolicyOpen(false);
      toast.success('Company Leave Policy saved and activated successfully!');
    } catch (err) {
      toast.error(err?.message || 'Failed to save leave policy');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleStatusUpdate = async (leave, nextStatus) => {
    try {
      await updateLeaveReq.mutateAsync({
        id: leave.id || leave._id,
        status: nextStatus,
      });
      toast.success(`Leave request ${nextStatus}`);
    } catch (err) {
      toast.error(err?.message || `Failed to ${nextStatus} leave`);
    }
  };

  const isLoading = isManager ? allLeavesLoading : myLeavesLoading;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-3 border-b border-border/60">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#0D9488]/10 text-[#0D9488] dark:text-[#14B8A6] flex items-center justify-center shrink-0">
            <Palmtree className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              {isManager ? 'Leave Management' : 'My Leaves'}
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
              {isManager
                ? 'Manage employee leave requests and configure your Company Leave Policy.'
                : 'Apply for leave, track approval status, and view your company leave policy.'}
            </p>
          </div>
        </div>

        {isManager ? (
          <Button
            onClick={() => {
              setPolicyForm(leavePolicy);
              setPolicyOpen(true);
            }}
            className="bg-[#087B55] hover:bg-[#075B43] text-white rounded-xl h-10 px-4 gap-2 shrink-0"
          >
            <ShieldCheck className="h-4 w-4" />
            Company Leave Policy
          </Button>
        ) : (
          <Button
            onClick={() => setApplyOpen(true)}
            className="bg-[#087B55] hover:bg-[#075B43] text-white rounded-xl h-10 px-4 gap-2 shrink-0"
          >
            <Plus className="h-4 w-4" />
            Apply Leave
          </Button>
        )}
      </div>

      {/* Company Leave Policy Summary Strip */}
      <Card className="border-border/80 bg-gradient-to-r from-[#087B55]/[0.05] via-transparent to-transparent shadow-xs">
        <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 font-semibold text-foreground">
            <ShieldCheck className="h-4 w-4 text-[#087B55]" />
            <span>Active Leave Policy:</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="text-[11px]">
              Casual: {leavePolicy.casualLeave?.enabled ? `${leavePolicy.casualLeave.monthlyEntitlement}/mo` : 'Disabled'}
            </Badge>
            <Badge variant="outline" className="text-[11px]">
              Sick: {leavePolicy.sickLeave?.enabled ? `${leavePolicy.sickLeave.monthlyEntitlement}/mo` : 'Disabled'}
            </Badge>
            <Badge variant="outline" className="text-[11px]">
              Carry Forward: {leavePolicy.carryForwardEnabled ? `Up to ${leavePolicy.maxCarryForwardBalance}` : 'Off'}
            </Badge>
          </div>
        </CardContent>
      </Card>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Card className="border-border/80 shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Total Requests</p>
              <p className="text-2xl font-bold mt-1">{metrics.total}</p>
            </div>
            <CalendarDays className="h-5 w-5 text-[#0D9488]" />
          </CardContent>
        </Card>
        <Card className="border-border/80 shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Pending</p>
              <p className="text-2xl font-bold text-amber-600 mt-1">{metrics.pending}</p>
            </div>
            <Clock className="h-5 w-5 text-amber-600" />
          </CardContent>
        </Card>
        <Card className="border-border/80 shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Approved</p>
              <p className="text-2xl font-bold text-emerald-600 mt-1">{metrics.approved}</p>
            </div>
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          </CardContent>
        </Card>
        <Card className="border-border/80 shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium">Rejected</p>
              <p className="text-2xl font-bold text-rose-600 mt-1">{metrics.rejected}</p>
            </div>
            <XCircle className="h-5 w-5 text-rose-600" />
          </CardContent>
        </Card>
      </div>

      {/* Filter Toolbar */}
      <Card className="border-border/80 shadow-xs">
        <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {['all', 'pending', 'approved', 'rejected'].map((st) => (
              <Button
                key={st}
                type="button"
                size="sm"
                variant={statusFilter === st ? 'default' : 'outline'}
                onClick={() => setStatusFilter(st)}
                className={statusFilter === st ? 'bg-[#087B55] hover:bg-[#075B43] text-white h-8 rounded-lg text-xs capitalize' : 'h-8 rounded-lg text-xs capitalize'}
              >
                {st}
              </Button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={isManager ? 'Search employee or reason...' : 'Search leaves...'}
              className="pl-9 h-9 text-xs rounded-xl"
            />
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {isLoading ? (
            <div className="py-10 text-center text-sm text-muted-foreground">Loading leave records...</div>
          ) : filteredLeaves.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              No leave requests found for the selected filter.
            </div>
          ) : (
            filteredLeaves.map((leave) => {
              const stats = countWorkingLeaveDays(leave.startDate, leave.endDate);
              const badgeClass =
                leave.status === 'approved'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                  : leave.status === 'rejected'
                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';

              return (
                <div
                  key={leave.id || leave._id}
                  className="rounded-xl border border-border/80 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-background/50"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {isManager && (
                        <span className="font-semibold text-sm text-foreground">
                          {resolveUserName(leave.userId)}
                        </span>
                      )}
                      <Badge variant="outline" className="text-[11px] capitalize">
                        {leave.type || 'Leave'}
                      </Badge>
                      <Badge className={`text-[11px] capitalize border ${badgeClass}`}>
                        {leave.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">{leave.startDate}</span> to{' '}
                      <span className="font-medium text-foreground">{leave.endDate}</span>
                      {' · '}
                      <span className="font-semibold text-[#087B55] dark:text-[#45CFC0]">
                        {stats.workingDays} working day{stats.workingDays === 1 ? '' : 's'}
                      </span>
                      {stats.offOrHolidayDays > 0 && (
                        <span> ({stats.offOrHolidayDays} week-off/holiday excluded)</span>
                      )}
                    </p>
                    {leave.reason && (
                      <p className="text-xs text-muted-foreground line-clamp-2">{leave.reason}</p>
                    )}
                  </div>

                  {isManager && leave.status === 'pending' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        onClick={() => handleStatusUpdate(leave, 'approved')}
                        disabled={updateLeaveReq.isPending}
                        className="h-8 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs gap-1"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleStatusUpdate(leave, 'rejected')}
                        disabled={updateLeaveReq.isPending}
                        className="h-8 px-3 border-rose-500/40 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg text-xs gap-1"
                      >
                        <X className="h-3.5 w-3.5" />
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Employee Apply Leave Dialog */}
      {!isManager && (
        <Dialog open={applyOpen} onOpenChange={setApplyOpen}>
          <DialogContent className="max-w-md w-[95vw] rounded-2xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Palmtree className="h-5 w-5 text-[#087B55]" />
                Apply for Leave
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleApplySubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label>Leave Type</Label>
                <select
                  value={leaveForm.type}
                  onChange={(e) => setLeaveForm({ ...leaveForm, type: e.target.value })}
                  className="w-full h-10 rounded-xl border border-input bg-background px-3 text-sm"
                >
                  {LEAVE_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Start Date</Label>
                  <Input
                    type="date"
                    value={leaveForm.startDate}
                    onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>End Date</Label>
                  <Input
                    type="date"
                    value={leaveForm.endDate}
                    onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="rounded-xl border border-border/70 bg-muted/30 p-3 text-xs flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-[#087B55] shrink-0" />
                <span>
                  Effective leave days: <strong>{leaveDayStats.workingDays}</strong>
                  {leaveDayStats.offOrHolidayDays > 0
                    ? ` (${leaveDayStats.offOrHolidayDays} week-off/holiday day(s) automatically excluded)`
                    : ''}
                </span>
              </div>

              <div className="space-y-1.5">
                <Label>Reason</Label>
                <Textarea
                  rows={3}
                  value={leaveForm.reason}
                  onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                  placeholder="Enter reason for leave..."
                  required
                />
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setApplyOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={applyLeave.isPending || leaveDayStats.workingDays === 0}
                  className="bg-[#087B55] hover:bg-[#075B43] text-white"
                >
                  {applyLeave.isPending ? 'Submitting...' : 'Submit Application'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* Company Leave Policy Dialog */}
      {isManager && (
        <Dialog open={policyOpen} onOpenChange={setPolicyOpen}>
          <DialogContent className="max-w-lg w-[95vw] rounded-2xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#087B55]" />
                Company Leave Policy
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSavePolicy} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-border p-3 space-y-2">
                  <label className="flex items-center justify-between text-xs font-semibold">
                    <span>Casual Leave</span>
                    <input
                      type="checkbox"
                      checked={Boolean(policyForm.casualLeave?.enabled)}
                      onChange={(e) =>
                        setPolicyForm({
                          ...policyForm,
                          casualLeave: { ...policyForm.casualLeave, enabled: e.target.checked },
                        })
                      }
                    />
                  </label>
                  <div className="space-y-1">
                    <Label className="text-xs">Monthly Days</Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.5"
                      value={policyForm.casualLeave?.monthlyEntitlement ?? 1}
                      onChange={(e) =>
                        setPolicyForm({
                          ...policyForm,
                          casualLeave: { ...policyForm.casualLeave, monthlyEntitlement: e.target.value },
                        })
                      }
                      disabled={!policyForm.casualLeave?.enabled}
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-border p-3 space-y-2">
                  <label className="flex items-center justify-between text-xs font-semibold">
                    <span>Sick Leave</span>
                    <input
                      type="checkbox"
                      checked={Boolean(policyForm.sickLeave?.enabled)}
                      onChange={(e) =>
                        setPolicyForm({
                          ...policyForm,
                          sickLeave: { ...policyForm.sickLeave, enabled: e.target.checked },
                        })
                      }
                    />
                  </label>
                  <div className="space-y-1">
                    <Label className="text-xs">Monthly Days</Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.5"
                      value={policyForm.sickLeave?.monthlyEntitlement ?? 1}
                      onChange={(e) =>
                        setPolicyForm({
                          ...policyForm,
                          sickLeave: { ...policyForm.sickLeave, monthlyEntitlement: e.target.value },
                        })
                      }
                      disabled={!policyForm.sickLeave?.enabled}
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-border p-3 space-y-2">
                <label className="flex items-center justify-between text-xs font-semibold">
                  <span>Allow Unused Leave Carry Forward</span>
                  <input
                    type="checkbox"
                    checked={Boolean(policyForm.carryForwardEnabled)}
                    onChange={(e) => setPolicyForm({ ...policyForm, carryForwardEnabled: e.target.checked })}
                  />
                </label>
                {policyForm.carryForwardEnabled && (
                  <div className="space-y-1">
                    <Label className="text-xs">Max Carry Forward Balance</Label>
                    <Input
                      type="number"
                      min="0"
                      value={policyForm.maxCarryForwardBalance ?? 0}
                      onChange={(e) => setPolicyForm({ ...policyForm, maxCarryForwardBalance: e.target.value })}
                    />
                  </div>
                )}
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setPolicyOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={savingPolicy}
                  className="bg-[#087B55] hover:bg-[#075B43] text-white"
                >
                  {savingPolicy ? 'Saving...' : 'Save Leave Policy'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
