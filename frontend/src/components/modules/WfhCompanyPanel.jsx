import { useEffect, useMemo, useState } from 'react';
import {
  Home,
  Clock,
  CheckCircle2,
  XCircle,
  CalendarClock,
  CalendarDays,
  Search,
  Check,
  X,
  Users,
  AlertCircle,
  Loader2,
  Eye,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import SafeAvatar from '../SafeAvatar';
import { toast } from 'sonner';
import {
  useGetCompanyWfhRequests,
  useUpdateWfhSettings,
  useApproveWfhRequest,
  useRejectWfhRequest,
  useApproveWfhExtension,
  useRejectWfhExtension,
  useGetAllUsers,
  useAssignWfhByOwner,
  useExtendWfhByOwner,
} from '../../hooks/useQueries';
import { Label } from '@/components/ui/label';
import { hasUserRole } from '@/lib/utils';

const STATUS_META = {
  pending: { label: 'Pending', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30' },
  approved: { label: 'Approved', cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30' },
  active: { label: 'Active', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' },
  extension_pending: { label: 'Extension Pending', cls: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30' },
  expired: { label: 'Expired', cls: 'bg-muted text-muted-foreground border-border' },
  rejected: { label: 'Rejected', cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30' },
};

function fmtDate(ymd) {
  if (!ymd) return '-';
  const [y, m, d] = String(ymd).split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function WfhCompanyPanel() {
  const { data, isLoading, error } = useGetCompanyWfhRequests(true);
  const updateSettings = useUpdateWfhSettings();
  const approveReq = useApproveWfhRequest();
  const rejectReq = useRejectWfhRequest();
  const approveExt = useApproveWfhExtension();
  const rejectExt = useRejectWfhExtension();
  const assignWfh = useAssignWfhByOwner();
  const extendWfh = useExtendWfhByOwner();
  const { data: allUsers = [] } = useGetAllUsers();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [rejectionNote, setRejectionNote] = useState('');

  // Assign WFH dialog state
  const [isAssignOpen, setIsAssignOpen] = useState(false);
  const [empSearch, setEmpSearch] = useState('');
  const [selectedEmp, setSelectedEmp] = useState(null);
  const [assignStartDate, setAssignStartDate] = useState('');
  const [assignEndDate, setAssignEndDate] = useState('');
  const [assignImmediate, setAssignImmediate] = useState(true);
  const [assignReason, setAssignReason] = useState('');

  // Owner direct extend dialog state
  const [extendTarget, setExtendTarget] = useState(null);
  const [extendEndDate, setExtendEndDate] = useState('');
  const [extendReason, setExtendReason] = useState('');

  const assignableEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return (allUsers || [])
      .filter((u) => !hasUserRole(u, 'owner') && !hasUserRole(u, 'param'))
      .filter((u) => {
        if (!q) return true;
        return [u.name, u.username, u.userId, u.StaffId, u.department, u.designation]
          .some((v) => String(v || '').toLowerCase().includes(q));
      });
  }, [allUsers, empSearch]);

  const enabled = data?.enabled !== false;
  const serverToday = data?.serverToday || '';
  const summary = data?.summary || {
    pending: 0,
    active: 0,
    upcoming: 0,
    extensions: 0,
    rejected: 0,
    completed: 0,
  };
  const requests = Array.isArray(data?.requests) ? data.requests : [];

  // Auto-open request from notification click if present
  useEffect(() => {
    if (!requests.length || typeof window === 'undefined') return;
    const pendingId = sessionStorage.getItem('pending_wfh_request_id');
    if (pendingId) {
      const found = requests.find((r) => r.requestId === pendingId);
      if (found) {
        setSelectedRequest(found);
        sessionStorage.removeItem('pending_wfh_request_id');
      }
    }
  }, [requests]);

  const activeEmployees = useMemo(() => {
    return requests.filter(
      (r) =>
        r.status === 'approved' &&
        serverToday &&
        r.startDate <= serverToday &&
        serverToday <= r.endDate
    );
  }, [requests, serverToday]);

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (filter === 'pending' && r.status !== 'pending') return false;
      if (filter === 'active' && !(r.status === 'approved' && serverToday && r.startDate <= serverToday && serverToday <= r.endDate)) return false;
      if (filter === 'upcoming' && !(r.status === 'approved' && serverToday && serverToday < r.startDate)) return false;
      if (filter === 'extensions' && !r.pendingExtension) return false;
      if (filter === 'rejected' && r.status !== 'rejected') return false;
      if (filter === 'expired' && !(r.status === 'approved' && serverToday && serverToday > r.endDate)) return false;

      if (!q) return true;
      return (
        String(r.employeeName || '').toLowerCase().includes(q) ||
        String(r.staffId || r.employeeId || '').toLowerCase().includes(q) ||
        String(r.department || '').toLowerCase().includes(q) ||
        String(r.designation || '').toLowerCase().includes(q) ||
        String(r.reason || '').toLowerCase().includes(q)
      );
    });
  }, [requests, filter, search, serverToday]);

  const handleToggleEnabled = async () => {
    try {
      await updateSettings.mutateAsync(!enabled);
      toast.success(!enabled ? 'Work From Home requests enabled' : 'Work From Home requests disabled');
    } catch (err) {
      toast.error(err?.message || 'Failed to update WFH setting');
    }
  };

  const handleApprove = async (requestId) => {
    try {
      await approveReq.mutateAsync(requestId);
      toast.success('Work From Home request approved');
      setSelectedRequest(null);
    } catch (err) {
      toast.error(err?.message || 'Failed to approve request');
    }
  };

  const handleReject = async (requestId) => {
    try {
      await rejectReq.mutateAsync({ requestId, rejectionReason: rejectionNote.trim() });
      toast.success('Work From Home request rejected');
      setRejectionNote('');
      setSelectedRequest(null);
    } catch (err) {
      toast.error(err?.message || 'Failed to reject request');
    }
  };

  const handleApproveExtension = async (requestId) => {
    try {
      await approveExt.mutateAsync(requestId);
      toast.success('WFH extension approved');
      setSelectedRequest(null);
    } catch (err) {
      toast.error(err?.message || 'Failed to approve extension');
    }
  };

  const handleRejectExtension = async (requestId) => {
    try {
      await rejectExt.mutateAsync({ requestId, rejectionReason: rejectionNote.trim() });
      toast.success('WFH extension rejected');
      setRejectionNote('');
      setSelectedRequest(null);
    } catch (err) {
      toast.error(err?.message || 'Failed to reject extension');
    }
  };

  const busy = approveReq.isPending || rejectReq.isPending || approveExt.isPending || rejectExt.isPending || assignWfh.isPending || extendWfh.isPending;

  const handleAssignWfh = async (e) => {
    e.preventDefault();
    if (!selectedEmp) {
      toast.error('Please select an employee');
      return;
    }
    const empId = String(selectedEmp.userId || selectedEmp.StaffId || selectedEmp.id || selectedEmp._id || '');
    try {
      await assignWfh.mutateAsync({
        employeeId: empId,
        startDate: assignImmediate ? (serverToday || new Date().toISOString().slice(0, 10)) : assignStartDate,
        endDate: assignEndDate,
        immediate: assignImmediate,
        reason: assignReason.trim(),
      });
      toast.success(`WFH assigned to ${selectedEmp.name || selectedEmp.username || empId}`);
      setIsAssignOpen(false);
      setSelectedEmp(null);
      setAssignReason('');
      setAssignStartDate('');
      setAssignEndDate('');
    } catch (err) {
      toast.error(err?.message || 'Failed to assign WFH');
    }
  };

  const handleOwnerExtend = async (e) => {
    e.preventDefault();
    if (!extendTarget) return;
    try {
      await extendWfh.mutateAsync({
        requestId: extendTarget.requestId,
        endDate: extendEndDate,
        reason: extendReason.trim(),
      });
      toast.success(`WFH extended until ${fmtDate(extendEndDate)}`);
      setExtendTarget(null);
      setExtendEndDate('');
      setExtendReason('');
      setSelectedRequest(null);
    } catch (err) {
      toast.error(err?.message || 'Failed to extend WFH');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          type="button"
          size="sm"
          onClick={() => {
            setAssignImmediate(true);
            setAssignStartDate(serverToday || new Date().toISOString().slice(0, 10));
            setIsAssignOpen(true);
          }}
          className="rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white font-semibold gap-1.5"
        >
          <Home className="w-4 h-4" />
          Assign WFH to Employee
        </Button>
      </div>
      {/* Feature Toggle Card */}
      <Card className="border border-border bg-card text-foreground rounded-2xl shadow-xs">
        <CardContent className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-3 rounded-2xl bg-primary/10 text-primary shrink-0">
              <Home className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-foreground">
                Work From Home (WFH) Management
              </h3>
              <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                Allow employees to request Work From Home (7-day advance policy). Approved WFH employees are exempt from office GPS geofencing only during approved dates.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant={enabled ? 'default' : 'outline'}
            disabled={updateSettings.isPending}
            onClick={handleToggleEnabled}
            className="rounded-xl shrink-0 min-w-[140px]"
          >
            {updateSettings.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin mr-2" />
            ) : null}
            {enabled ? 'WFH Enabled' : 'WFH Disabled'}
          </Button>
        </CardContent>
      </Card>

      {/* 5 Status Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        {[
          { key: 'pending', label: 'Pending Requests', count: summary.pending, icon: Clock, tone: 'bg-amber-500/10 text-amber-600 dark:text-amber-400' },
          { key: 'active', label: 'Currently Working From Home', count: summary.active, icon: Home, tone: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' },
          { key: 'upcoming', label: 'Upcoming WFH', count: summary.upcoming, icon: CalendarDays, tone: 'bg-sky-500/10 text-sky-600 dark:text-sky-400' },
          { key: 'extensions', label: 'Extension Requests', count: summary.extensions, icon: CalendarClock, tone: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400' },
          { key: 'rejected', label: 'Rejected Requests', count: summary.rejected, icon: XCircle, tone: 'bg-rose-500/10 text-rose-600 dark:text-rose-400' },
        ].map((card) => {
          const Icon = card.icon;
          const activeFilter = filter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setFilter(activeFilter ? 'all' : card.key)}
              className={`text-left rounded-2xl border p-4 transition-all cursor-pointer ${
                activeFilter
                  ? 'border-primary bg-primary/5 shadow-sm'
                  : 'border-border bg-card hover:border-primary/40'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div className={`p-2 rounded-xl ${card.tone}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <span className="text-2xl font-extrabold text-foreground">{card.count}</span>
              </div>
              <div className="text-xs font-semibold text-muted-foreground leading-snug">{card.label}</div>
            </button>
          );
        })}
      </div>

      {/* Currently Working From Home Dedicated Section */}
      <Card className="border border-border bg-card text-foreground rounded-2xl shadow-xs">
        <CardHeader className="pb-3 border-b border-border/60">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Users className="w-4 h-4 text-primary" />
                Currently Working From Home ({activeEmployees.length})
              </CardTitle>
              <CardDescription className="text-xs">
                Employees whose approved WFH period includes today ({fmtDate(serverToday)}). Automatically updates when WFH expires.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-4 sm:p-5">
          {activeEmployees.length === 0 ? (
            <div className="text-center py-6 text-sm text-muted-foreground">
              No employees are currently working from home today.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {activeEmployees.map((emp) => (
                <div
                  key={emp.requestId}
                  onClick={() => setSelectedRequest(emp)}
                  className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 flex items-start gap-3 cursor-pointer hover:border-emerald-500/50 transition-all"
                >
                  <SafeAvatar
                    src={emp.avatar}
                    name={emp.employeeName}
                    className="h-10 w-10 rounded-full shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-foreground truncate">{emp.employeeName}</span>
                      <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[10px]">
                        Active
                      </Badge>
                    </div>
                    <div className="text-xs text-muted-foreground truncate">
                      {emp.staffId || emp.employeeId}
                      {emp.department ? ` • ${emp.department}` : ''}
                      {emp.designation ? ` • ${emp.designation}` : ''}
                    </div>
                    <div className="text-xs font-medium text-foreground pt-1">
                      {fmtDate(emp.startDate)} – {fmtDate(emp.endDate)}
                    </div>
                    <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      {emp.remainingDays} day(s) remaining
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Searchable & Filterable WFH Requests Table / List */}
      <Card className="border border-border bg-card text-foreground rounded-2xl shadow-xs">
        <CardHeader className="pb-3 border-b border-border/60">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold">All WFH Requests &amp; Schedules</CardTitle>
              <CardDescription className="text-xs">Review, approve, or reject employee WFH and extension requests.</CardDescription>
            </div>
            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, ID, department..."
                className="pl-9 h-9 rounded-xl"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-2">
            {[
              { id: 'all', label: `All (${requests.length})` },
              { id: 'pending', label: `Pending (${summary.pending})` },
              { id: 'extensions', label: `Extensions (${summary.extensions})` },
              { id: 'active', label: `Active (${summary.active})` },
              { id: 'upcoming', label: `Upcoming (${summary.upcoming})` },
              { id: 'expired', label: `Completed (${summary.completed})` },
              { id: 'rejected', label: `Rejected (${summary.rejected})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  filter === tab.id
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-secondary/70 text-muted-foreground hover:text-foreground'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="p-4 sm:p-5">
          {isLoading ? (
            <div className="flex items-center justify-center py-10 text-sm text-muted-foreground gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading WFH requests...
            </div>
          ) : error ? (
            <div className="flex items-center gap-2 text-sm text-destructive py-6 justify-center">
              <AlertCircle className="w-4 h-4" /> {error.message}
            </div>
          ) : filteredRequests.length === 0 ? (
            <div className="text-center py-10 text-sm text-muted-foreground">
              No matching WFH requests found.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredRequests.map((req) => {
                const meta = STATUS_META[req.displayStatus] || STATUS_META.pending;
                return (
                  <div
                    key={req.requestId}
                    className="rounded-xl border border-border bg-background/60 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-primary/40 transition-all"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <SafeAvatar
                        src={req.avatar}
                        name={req.employeeName}
                        className="h-10 w-10 rounded-full shrink-0"
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-foreground">{req.employeeName}</span>
                          <span className="text-xs text-muted-foreground">({req.staffId || req.employeeId})</span>
                          <Badge className={`border text-[10px] ${meta.cls}`}>{meta.label}</Badge>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {[req.department, req.designation].filter(Boolean).join(' • ') || 'Employee'}
                        </div>
                        <div className="text-xs font-semibold text-foreground">
                          {fmtDate(req.startDate)} – {fmtDate(req.endDate)}
                          {req.status === 'approved' && req.remainingDays > 0 && (
                            <span className="ml-2 text-emerald-600 dark:text-emerald-400">
                              ({req.remainingDays} days left)
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground line-clamp-2">{req.reason}</p>
                        {req.pendingExtension && (
                          <div className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 pt-0.5">
                            Extension requested until {fmtDate(req.pendingExtension.requestedEndDate)}: &ldquo;{req.pendingExtension.reason}&rdquo;
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {req.status === 'pending' && (
                        <>
                          <Button
                            size="sm"
                            disabled={busy}
                            onClick={() => handleApprove(req.requestId)}
                            className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white h-8 text-xs"
                          >
                            <Check className="w-3.5 h-3.5 mr-1" /> Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={busy}
                            onClick={() => {
                              setRejectionNote('');
                              setSelectedRequest(req);
                            }}
                            className="rounded-xl h-8 text-xs"
                          >
                            <X className="w-3.5 h-3.5 mr-1" /> Reject
                          </Button>
                        </>
                      )}
                      {req.pendingExtension && (
                        <>
                          <Button
                            size="sm"
                            disabled={busy}
                            onClick={() => handleApproveExtension(req.requestId)}
                            className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white h-8 text-xs"
                          >
                            <Check className="w-3.5 h-3.5 mr-1" /> Approve Ext
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={busy}
                            onClick={() => {
                              setRejectionNote('');
                              setSelectedRequest(req);
                            }}
                            className="rounded-xl h-8 text-xs"
                          >
                            <X className="w-3.5 h-3.5 mr-1" /> Reject Ext
                          </Button>
                        </>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setRejectionNote('');
                          setSelectedRequest(req);
                        }}
                        className="rounded-xl h-8 text-xs"
                      >
                        <Eye className="w-3.5 h-3.5 mr-1" /> Details
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Request Detail & Approval Dialog */}
      <Dialog open={Boolean(selectedRequest)} onOpenChange={(open) => !open && setSelectedRequest(null)}>
        <DialogContent className="sm:max-w-lg rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Home className="w-5 h-5 text-primary" />
              Work From Home Request Details
            </DialogTitle>
            <DialogDescription>
              Request ID: {selectedRequest?.requestId}
            </DialogDescription>
          </DialogHeader>

          {selectedRequest && (
            <div className="space-y-4 text-sm">
              <div className="flex items-center gap-3 p-3 rounded-xl bg-secondary/40 border border-border">
                <SafeAvatar
                  src={selectedRequest.avatar}
                  name={selectedRequest.employeeName}
                  className="h-11 w-11 rounded-full"
                />
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-foreground">{selectedRequest.employeeName}</div>
                  <div className="text-xs text-muted-foreground">
                    {selectedRequest.staffId || selectedRequest.employeeId}
                    {selectedRequest.department ? ` • ${selectedRequest.department}` : ''}
                    {selectedRequest.designation ? ` • ${selectedRequest.designation}` : ''}
                  </div>
                </div>
                <Badge className={`border text-[11px] ${(STATUS_META[selectedRequest.displayStatus] || STATUS_META.pending).cls}`}>
                  {(STATUS_META[selectedRequest.displayStatus] || STATUS_META.pending).label}
                </Badge>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl border border-border bg-card">
                  <div className="text-muted-foreground">From Date</div>
                  <div className="font-bold text-foreground mt-0.5">{fmtDate(selectedRequest.startDate)}</div>
                </div>
                <div className="p-3 rounded-xl border border-border bg-card">
                  <div className="text-muted-foreground">End Date</div>
                  <div className="font-bold text-foreground mt-0.5">{fmtDate(selectedRequest.endDate)}</div>
                </div>
              </div>

              <div className="p-3 rounded-xl border border-border bg-card space-y-1">
                <div className="text-xs text-muted-foreground font-semibold">Reason</div>
                <p className="text-xs sm:text-sm text-foreground">{selectedRequest.reason}</p>
              </div>

              {selectedRequest.pendingExtension && (
                <div className="p-3 rounded-xl border border-indigo-500/30 bg-indigo-500/5 space-y-1">
                  <div className="text-xs font-bold text-indigo-700 dark:text-indigo-300">
                    Pending Extension Request (until {fmtDate(selectedRequest.pendingExtension.requestedEndDate)})
                  </div>
                  <p className="text-xs text-foreground">{selectedRequest.pendingExtension.reason}</p>
                </div>
              )}

              {(selectedRequest.status === 'pending' || selectedRequest.pendingExtension) && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-muted-foreground">
                    Rejection Reason (optional)
                  </label>
                  <Textarea
                    value={rejectionNote}
                    onChange={(e) => setRejectionNote(e.target.value)}
                    placeholder="Optional note if rejecting..."
                    rows={2}
                    className="rounded-xl text-xs"
                  />
                </div>
              )}
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-2">
            {selectedRequest?.status === 'pending' && (
              <>
                <Button
                  variant="destructive"
                  disabled={busy}
                  onClick={() => handleReject(selectedRequest.requestId)}
                  className="rounded-xl"
                >
                  Reject
                </Button>
                <Button
                  disabled={busy}
                  onClick={() => handleApprove(selectedRequest.requestId)}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  <CheckCircle2 className="w-4 h-4 mr-1.5" /> Approve WFH
                </Button>
              </>
            )}
            {selectedRequest?.status === 'approved' && !selectedRequest?.pendingExtension && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setExtendTarget(selectedRequest);
                  setExtendEndDate(selectedRequest.endDate || '');
                  setExtendReason('');
                }}
                className="rounded-xl border-indigo-500/40 text-indigo-600 dark:text-indigo-400"
              >
                <CalendarClock className="w-4 h-4 mr-1.5" /> Extend WFH
              </Button>
            )}
            {selectedRequest?.pendingExtension && (
              <>
                <Button
                  variant="destructive"
                  disabled={busy}
                  onClick={() => handleRejectExtension(selectedRequest.requestId)}
                  className="rounded-xl"
                >
                  Reject Extension
                </Button>
                <Button
                  disabled={busy}
                  onClick={() => handleApproveExtension(selectedRequest.requestId)}
                  className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  <CheckCircle2 className="w-4 h-4 mr-1.5" /> Approve Extension
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Owner Assign WFH Dialog */}
      <Dialog open={isAssignOpen} onOpenChange={setIsAssignOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Home className="w-5 h-5 text-[#0D9488]" />
              Assign Work From Home
            </DialogTitle>
            <DialogDescription>
              Select an employee and date range. GPS &amp; geofence checks are bypassed for the assigned period and automatically restored after expiration.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAssignWfh} className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Search &amp; Select Employee</Label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={empSearch}
                  onChange={(e) => setEmpSearch(e.target.value)}
                  placeholder="Search by name, ID, or department..."
                  className="pl-8 h-9 text-xs rounded-xl"
                />
              </div>
              <div className="max-h-36 overflow-y-auto rounded-xl border border-border divide-y divide-border">
                {assignableEmployees.length === 0 ? (
                  <p className="p-3 text-xs text-muted-foreground text-center">No matching employees</p>
                ) : (
                  assignableEmployees.map((u) => {
                    const uid = String(u.userId || u.StaffId || u.id || u._id || '');
                    const isSel = selectedEmp && String(selectedEmp.userId || selectedEmp.StaffId || selectedEmp.id || selectedEmp._id || '') === uid;
                    return (
                      <button
                        key={uid}
                        type="button"
                        onClick={() => setSelectedEmp(u)}
                        className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-secondary/50 ${
                          isSel ? 'bg-[#0D9488]/10 font-semibold text-[#0D9488]' : ''
                        }`}
                      >
                        <span className="truncate">{u.name || u.username} ({uid})</span>
                        <span className="text-[10px] text-muted-foreground shrink-0 ml-2">{u.department || u.designation || ''}</span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer select-none">
              <input
                type="checkbox"
                checked={assignImmediate}
                onChange={(e) => setAssignImmediate(e.target.checked)}
                className="rounded border-border"
              />
              <span>Immediate (Start Today) to End Date</span>
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              {!assignImmediate && (
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Start Date</Label>
                  <Input
                    type="date"
                    min={serverToday || undefined}
                    value={assignStartDate}
                    onChange={(e) => setAssignStartDate(e.target.value)}
                    required={!assignImmediate}
                    className="h-9 text-xs"
                  />
                </div>
              )}
              <div className={`space-y-1 ${assignImmediate ? 'col-span-2' : ''}`}>
                <Label className="text-xs font-semibold">End Date</Label>
                <Input
                  type="date"
                  min={assignImmediate ? (serverToday || undefined) : (assignStartDate || serverToday || undefined)}
                  value={assignEndDate}
                  onChange={(e) => setAssignEndDate(e.target.value)}
                  required
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Reason (Optional)</Label>
              <Textarea
                value={assignReason}
                onChange={(e) => setAssignReason(e.target.value)}
                placeholder="e.g. Remote project sprint..."
                rows={2}
                className="text-xs rounded-xl"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setIsAssignOpen(false)}>Cancel</Button>
              <Button type="submit" size="sm" disabled={busy || !selectedEmp} className="bg-[#0D9488] hover:bg-[#0F766E] text-white">
                {assignWfh.isPending ? 'Assigning...' : 'Assign WFH'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Owner Extend WFH Dialog */}
      <Dialog open={Boolean(extendTarget)} onOpenChange={(o) => !o && setExtendTarget(null)}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <CalendarClock className="w-4 h-4 text-indigo-500" />
              Extend WFH Period
            </DialogTitle>
            <DialogDescription>
              {extendTarget?.employeeName} — Current end date: {fmtDate(extendTarget?.endDate)}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleOwnerExtend} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">New End Date</Label>
              <Input
                type="date"
                min={extendTarget?.endDate || serverToday || undefined}
                value={extendEndDate}
                onChange={(e) => setExtendEndDate(e.target.value)}
                required
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Extension Note (Optional)</Label>
              <Textarea
                value={extendReason}
                onChange={(e) => setExtendReason(e.target.value)}
                placeholder="Reason for extension..."
                rows={2}
                className="text-xs rounded-xl"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setExtendTarget(null)}>Cancel</Button>
              <Button type="submit" size="sm" disabled={busy} className="bg-indigo-600 hover:bg-indigo-700 text-white">
                {extendWfh.isPending ? 'Updating...' : 'Save Extension'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
