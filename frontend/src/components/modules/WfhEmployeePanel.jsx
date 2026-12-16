import { useMemo, useState } from 'react';
import {
  Home,
  CalendarDays,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Loader2,
  CalendarPlus,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import {
  useGetMyWfhRequests,
  useSubmitWfhRequest,
  useSubmitWfhExtension,
} from '../../hooks/useQueries';

const STATUS_META = {
  pending: { label: 'Pending Approval', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30' },
  approved: { label: 'Approved (Upcoming)', cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30' },
  active: { label: 'Active WFH', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' },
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

function addDaysYmd(ymd, days) {
  if (!ymd) return '';
  const [y, m, d] = String(ymd).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

export default function WfhEmployeePanel() {
  const { data, isLoading, error } = useGetMyWfhRequests(true);
  const submitReq = useSubmitWfhRequest();
  const submitExt = useSubmitWfhExtension();

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');

  const [extTarget, setExtTarget] = useState(null);
  const [extEndDate, setExtEndDate] = useState('');
  const [extReason, setExtReason] = useState('');

  const enabled = data?.enabled !== false;
  const serverToday = data?.serverToday || new Date().toISOString().slice(0, 10);
  const minStartDate = data?.minStartDate || addDaysYmd(serverToday, 7);
  const activeWfh = data?.activeWfh || null;
  const requests = Array.isArray(data?.requests) ? data.requests : [];

  const dateValidationError = useMemo(() => {
    if (!startDate || !endDate) return '';
    if (startDate < minStartDate) {
      return `Start date must be at least 7 calendar days from today (earliest: ${fmtDate(minStartDate)}).`;
    }
    if (endDate < startDate) {
      return 'End date must be on or after the start date.';
    }
    return '';
  }, [startDate, endDate, minStartDate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!startDate || !endDate) {
      toast.error('Please select both From Date and End Date');
      return;
    }
    if (dateValidationError) {
      toast.error(dateValidationError);
      return;
    }
    if (!reason.trim() || reason.trim().length < 3) {
      toast.error('Please enter a reason for Work From Home');
      return;
    }
    try {
      await submitReq.mutateAsync({
        startDate,
        endDate,
        reason: reason.trim(),
      });
      toast.success('Work From Home request submitted! Pending company approval.');
      setStartDate('');
      setEndDate('');
      setReason('');
    } catch (err) {
      toast.error(err?.message || 'Failed to submit WFH request');
    }
  };

  const handleExtensionSubmit = async (e) => {
    e.preventDefault();
    if (!extTarget) return;
    if (!extEndDate || extEndDate <= extTarget.endDate) {
      toast.error('Extended end date must be after the current approved end date');
      return;
    }
    if (!extReason.trim() || extReason.trim().length < 3) {
      toast.error('Please enter a reason for extending WFH');
      return;
    }
    try {
      await submitExt.mutateAsync({
        requestId: extTarget.requestId,
        requestedEndDate: extEndDate,
        reason: extReason.trim(),
      });
      toast.success('WFH extension request submitted for approval');
      setExtTarget(null);
      setExtEndDate('');
      setExtReason('');
    } catch (err) {
      toast.error(err?.message || 'Failed to submit extension request');
    }
  };

  return (
    <div className="space-y-6">
      {/* Active WFH Status Banner */}
      {activeWfh && (
        <Card className="border border-emerald-500/35 bg-emerald-500/10 rounded-2xl shadow-xs">
          <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="p-3 rounded-2xl bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shrink-0">
                <Home className="w-6 h-6" />
              </div>
              <div>
                <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Working From Home — Active
                </div>
                <div className="text-sm sm:text-base font-bold text-foreground mt-0.5">
                  Approved Period: {fmtDate(activeWfh.startDate)} – {fmtDate(activeWfh.endDate)}
                </div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  {activeWfh.remainingDays} day(s) remaining • Office GPS geofencing is exempted during this period.
                </div>
              </div>
            </div>
            {activeWfh.canRequestExtension && (
              <Button
                type="button"
                onClick={() => {
                  setExtTarget(activeWfh);
                  setExtEndDate(addDaysYmd(activeWfh.endDate, 3));
                  setExtReason('');
                }}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
              >
                <CalendarPlus className="w-4 h-4 mr-1.5" /> Request Extension
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {/* Submit WFH Request Form */}
      <Card className="border border-border bg-card text-foreground rounded-2xl shadow-xs">
        <CardHeader className="pb-3 border-b border-border/60">
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <Home className="w-4 h-4 text-primary" />
            Request Work From Home
          </CardTitle>
          <CardDescription className="text-xs">
            Mandatory 7-day advance policy: Requests must be submitted at least 7 calendar days before your start date (earliest start date: <span className="font-semibold text-foreground">{fmtDate(minStartDate)}</span>).
          </CardDescription>
        </CardHeader>
        <CardContent className="p-5">
          {!enabled ? (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex items-center gap-3 text-sm text-amber-800 dark:text-amber-300">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>Work From Home requests are currently disabled by your company.</span>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="wfhStartDate" className="text-xs font-semibold">From Date *</Label>
                  <Input
                    id="wfhStartDate"
                    type="date"
                    min={minStartDate}
                    value={startDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setStartDate(val);
                      if (endDate && val > endDate) setEndDate(val);
                    }}
                    required
                    className="rounded-xl"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="wfhEndDate" className="text-xs font-semibold">End Date *</Label>
                  <Input
                    id="wfhEndDate"
                    type="date"
                    min={startDate || minStartDate}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    required
                    className="rounded-xl"
                  />
                </div>
              </div>

              {dateValidationError && (
                <div className="text-xs font-medium text-destructive flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {dateValidationError}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="wfhReason" className="text-xs font-semibold">Reason for Work From Home *</Label>
                <Textarea
                  id="wfhReason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  required
                  rows={3}
                  placeholder="Explain why you are requesting remote work..."
                  className="rounded-xl"
                />
              </div>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  disabled={submitReq.isPending || Boolean(dateValidationError)}
                  className="rounded-xl px-6"
                >
                  {submitReq.isPending ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin mr-2" /> Submitting...
                    </>
                  ) : (
                    'Submit Request'
                  )}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Request History */}
      <Card className="border border-border bg-card text-foreground rounded-2xl shadow-xs">
        <CardHeader className="pb-3 border-b border-border/60">
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-primary" />
            My WFH Request History ({requests.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-5">
          {isLoading ? (
            <div className="flex items-center justify-center py-8 text-sm text-muted-foreground gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading requests...
            </div>
          ) : error ? (
            <div className="text-center py-6 text-sm text-destructive">{error.message}</div>
          ) : requests.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground">
              You haven&apos;t submitted any Work From Home requests yet.
            </div>
          ) : (
            <div className="space-y-3">
              {requests.map((req) => {
                const meta = STATUS_META[req.displayStatus] || STATUS_META.pending;
                return (
                  <div
                    key={req.requestId}
                    className="rounded-xl border border-border bg-background/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-foreground">
                          {fmtDate(req.startDate)} – {fmtDate(req.endDate)}
                        </span>
                        <Badge className={`border text-[10px] ${meta.cls}`}>{meta.label}</Badge>
                        {req.status === 'approved' && req.remainingDays > 0 && (
                          <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                            {req.remainingDays} day(s) remaining
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">{req.reason}</p>
                      {req.status === 'rejected' && req.rejectionReason && (
                        <p className="text-xs text-rose-600 dark:text-rose-400">
                          Rejection Note: {req.rejectionReason}
                        </p>
                      )}
                      {req.pendingExtension && (
                        <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                          Extension Pending until {fmtDate(req.pendingExtension.requestedEndDate)}
                        </p>
                      )}
                    </div>

                    {req.canRequestExtension && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setExtTarget(req);
                          setExtEndDate(addDaysYmd(req.endDate, 3));
                          setExtReason('');
                        }}
                        className="rounded-xl shrink-0 text-xs"
                      >
                        <CalendarPlus className="w-3.5 h-3.5 mr-1.5" /> Request Extension
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Extension Request Dialog */}
      <Dialog open={Boolean(extTarget)} onOpenChange={(open) => !open && setExtTarget(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle>Request WFH Extension</DialogTitle>
            <DialogDescription>
              Current approved end date: {fmtDate(extTarget?.endDate)}. Extensions must be requested at least 7 calendar days before the current end date.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleExtensionSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="extEndDate" className="text-xs font-semibold">New Extended End Date *</Label>
              <Input
                id="extEndDate"
                type="date"
                min={extTarget ? addDaysYmd(extTarget.endDate, 1) : undefined}
                value={extEndDate}
                onChange={(e) => setExtEndDate(e.target.value)}
                required
                className="rounded-xl"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="extReason" className="text-xs font-semibold">Reason for Extension *</Label>
              <Textarea
                id="extReason"
                value={extReason}
                onChange={(e) => setExtReason(e.target.value)}
                required
                rows={3}
                placeholder="Explain why you need to extend your Work From Home..."
                className="rounded-xl"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setExtTarget(null)} className="rounded-xl">
                Cancel
              </Button>
              <Button type="submit" disabled={submitExt.isPending} className="rounded-xl">
                {submitExt.isPending ? 'Submitting...' : 'Submit Extension'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
