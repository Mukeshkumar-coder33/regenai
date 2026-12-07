import { useState, useMemo, useEffect } from 'react';
import {
  FileText,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Send,
  Lock,
  ShieldCheck,
  Calendar,
  Tag,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { getUserRoleKey } from '@/lib/utils';
import { toast } from 'sonner';
import {
  useGetEmployeePolicyStatus,
  useAcceptPolicy,
  useAcceptAllPolicies,
  useDeclinePolicy,
} from '../hooks/useQueries';

function PolicyDocumentCard({ policy, index }) {
  const sections = Array.isArray(policy.sections) ? policy.sections : [];
  return (
    <div className="rounded-2xl bg-[#F4F8FA] dark:bg-[#1D303B] border border-[#DFE8EC] dark:border-[#2A3D48] overflow-hidden">
      <div className="px-4 py-3 bg-white/70 dark:bg-[#15232D]/70 border-b border-[#DFE8EC] dark:border-[#2A3D48] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-lg bg-[#0D9488]/15 text-[#0D9488] dark:text-[#14B8A6] text-xs font-bold flex items-center justify-center">
            {index + 1}
          </span>
          <h4 className="text-sm font-bold text-[#172B3A] dark:text-[#E8F0F4]">
            {policy.title}
          </h4>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {policy.category && (
            <Badge
              variant="outline"
              className="text-[10px] bg-[#0D9488]/10 text-[#0D9488] border-[#0D9488]/30 gap-1"
            >
              <Tag className="w-2.5 h-2.5" />
              {policy.category}
            </Badge>
          )}
          <Badge variant="outline" className="text-[10px]">
            v{policy.versionLabel || policy.version || 1}
          </Badge>
          {policy.effectiveDate && (
            <Badge variant="outline" className="text-[10px] text-[#64748B] gap-1">
              <Calendar className="w-2.5 h-2.5" />
              Effective: {policy.effectiveDate}
            </Badge>
          )}
        </div>
      </div>

      <div className="p-4 space-y-3 text-xs text-[#334155] dark:text-[#CBD5E1] leading-relaxed">
        {sections.length > 0 ? (
          sections.map((sec, sIdx) => (
            <div key={sIdx} className="space-y-1.5">
              {sec.heading && (
                <h5 className="text-xs font-bold text-[#172B3A] dark:text-[#E8F0F4]">
                  {sIdx + 1}. {sec.heading}
                </h5>
              )}
              {sec.body && (
                <p className="whitespace-pre-wrap text-xs text-[#475569] dark:text-[#94A3B8]">
                  {sec.body}
                </p>
              )}
              {Array.isArray(sec.bullets) && sec.bullets.length > 0 && (
                <ul className="list-disc pl-5 space-y-1 text-xs text-[#475569] dark:text-[#94A3B8]">
                  {sec.bullets.map((b, bIdx) => (
                    <li key={bIdx}>{b}</li>
                  ))}
                </ul>
              )}
            </div>
          ))
        ) : (
          <div className="whitespace-pre-wrap">{policy.content}</div>
        )}
      </div>
    </div>
  );
}

export default function PolicyGate({ userProfile }) {
  const role = getUserRoleKey(userProfile?.role || '');
  const isExemptRole = ['param', 'superadmin', 'owner', 'admin'].includes(role);

  const { data: policyStatus, isLoading, refetch } = useGetEmployeePolicyStatus();
  const acceptMutation = useAcceptPolicy();
  const acceptAllMutation = useAcceptAllPolicies();
  const declineMutation = useDeclinePolicy();

  useEffect(() => {
    if (isExemptRole) return undefined;
    const onPolicyRequired = () => {
      refetch();
    };
    window.addEventListener('regen:policy-required', onPolicyRequired);
    return () => window.removeEventListener('regen:policy-required', onPolicyRequired);
  }, [isExemptRole, refetch]);

  const [acknowledged, setAcknowledged] = useState(false);
  const [showDeclineInput, setShowDeclineInput] = useState(false);
  const [declineReason, setDeclineReason] = useState('');

  const blockedList = policyStatus?.blockedPolicies || [];
  const pendingList = policyStatus?.pendingPolicies || [];
  const hasBlocked = Boolean(policyStatus?.hasBlockedPolicy && blockedList.length > 0);
  const currentBlocked = blockedList[0];

  const pendingPolicyIds = useMemo(
    () => pendingList.map((p) => p.policyId).filter(Boolean),
    [pendingList]
  );

  // Only employees/staff/interns/freelancers are subject to employee policy gating
  if (!userProfile || isExemptRole) {
    return null;
  }

  // Block workspace interaction until initial policy compliance check finishes
  if (isLoading && !policyStatus) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
        <div className="bg-white dark:bg-[#15232D] border border-[#DFE8EC] dark:border-[#2A3D48] rounded-3xl px-8 py-6 shadow-2xl text-center space-y-2 max-w-sm w-full">
          <ShieldCheck className="w-8 h-8 text-[#0D9488] mx-auto animate-pulse" />
          <p className="text-sm font-bold text-[#172B3A] dark:text-[#E8F0F4]">
            Checking Company Policy Status
          </p>
          <p className="text-xs text-[#64748B] dark:text-[#A6B5C0]">
            Please wait while we verify your policy compliance...
          </p>
        </div>
      </div>
    );
  }

  const handleAcceptSingle = async (policyId) => {
    try {
      await acceptMutation.mutateAsync(policyId);
      toast.success('Policy accepted. Workspace access enabled.');
      setShowDeclineInput(false);
      setDeclineReason('');
      setAcknowledged(false);
    } catch (err) {
      toast.error(err.message || 'Failed to accept policy');
    }
  };

  const handleAcceptAll = async () => {
    if (!acknowledged) {
      toast.error('Please check the confirmation box before continuing.');
      return;
    }
    try {
      await acceptAllMutation.mutateAsync(pendingPolicyIds);
      toast.success('All company policies accepted. Workspace access enabled.');
      setAcknowledged(false);
      setShowDeclineInput(false);
      setDeclineReason('');
    } catch (err) {
      toast.error(err.message || 'Failed to accept policies');
    }
  };

  const handleDecline = async (policyId) => {
    if (!declineReason || !declineReason.trim()) {
      toast.error('Please enter a reason for declining this policy');
      return;
    }

    try {
      await declineMutation.mutateAsync({
        policyId,
        reason: declineReason.trim(),
      });
      toast.info('Reason submitted to company owner. Workspace is paused until reviewed.');
      setShowDeclineInput(false);
      setDeclineReason('');
      setAcknowledged(false);
    } catch (err) {
      toast.error(err.message || 'Failed to submit decline');
    }
  };

  // Case 1: Employee is BLOCKED because they declined a policy and owner hasn't allowed them yet!
  if (hasBlocked && currentBlocked) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 sm:p-6 overflow-y-auto">
        <div className="w-full max-w-2xl bg-white dark:bg-[#15232D] border border-amber-500/40 rounded-3xl shadow-2xl overflow-hidden p-5 sm:p-8 space-y-5 animate-in fade-in zoom-in-95 duration-200 my-auto">
          <div className="flex items-center gap-3.5 pb-4 border-b border-[#DFE8EC] dark:border-[#2A3D48]">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 border border-amber-500/30">
              <Lock className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xl font-bold text-[#172B3A] dark:text-[#E8F0F4]">
                  Work Access Restricted
                </h2>
                <Badge
                  variant="outline"
                  className="bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/40 text-[10px]"
                >
                  Awaiting Owner Approval
                </Badge>
              </div>
              <p className="text-xs text-[#64748B] dark:text-[#A6B5C0] mt-0.5">
                You declined a mandatory company policy. Access to your workspace is paused.
              </p>
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto pr-1">
            <PolicyDocumentCard policy={currentBlocked} index={0} />
          </div>

          <div className="p-4 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-500/30 space-y-1.5">
            <p className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Your Reason for Declining:</span>
            </p>
            <p className="text-xs text-amber-800 dark:text-amber-300 italic bg-white/80 dark:bg-[#15232D]/80 p-2.5 rounded-xl border border-amber-500/20">
              &ldquo;{currentBlocked.declineReason || 'No reason provided'}&rdquo;
            </p>
            <p className="text-[11px] text-amber-700/80 dark:text-amber-400/80 pt-1">
              Your explanation has been sent to the company owner. Until the owner reviews your reason and allows you to work forward, access to workspace actions remains locked.
            </p>
          </div>

          <div className="pt-2 border-t border-[#DFE8EC] dark:border-[#2A3D48] flex flex-col sm:flex-row items-center justify-between gap-3">
            <span className="text-xs text-[#64748B] dark:text-[#A6B5C0] text-center sm:text-left">
              Changed your mind? You can accept the policy now to resume work immediately.
            </span>
            <Button
              onClick={() => handleAcceptSingle(currentBlocked.policyId)}
              disabled={acceptMutation.isPending}
              className="w-full sm:w-auto bg-[#0D9488] hover:bg-[#0B7A70] text-white font-semibold text-xs h-9 rounded-xl shadow-sm px-4 gap-1.5 shrink-0"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{acceptMutation.isPending ? 'Accepting...' : 'Accept Policy Now'}</span>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // Case 2: Employee has PENDING policies (new or updated version) to read & accept
  if (pendingList.length > 0) {
    const primaryPending = pendingList[0];
    return (
      <Dialog open={true} onOpenChange={() => {}}>
        <DialogContent
          className="w-[95vw] max-w-3xl bg-white dark:bg-[#15232D] border-[#DFE8EC] dark:border-[#2A3D48] rounded-3xl p-5 sm:p-7 shadow-2xl max-h-[92vh] flex flex-col"
          onEscapeKeyDown={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => e.preventDefault()}
        >
          <DialogHeader className="pb-3 border-b border-[#DFE8EC] dark:border-[#2A3D48] shrink-0">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#0D9488]/10 text-[#0D9488] dark:text-[#14B8A6] flex items-center justify-center shrink-0 border border-[#0D9488]/20">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <DialogTitle className="text-lg font-bold text-[#172B3A] dark:text-[#E8F0F4]">
                    Mandatory Company Policy Acceptance
                  </DialogTitle>
                  <DialogDescription className="text-xs text-[#64748B] dark:text-[#A6B5C0]">
                    Please carefully read {pendingList.length === 1 ? 'the active company policy' : `all ${pendingList.length} pending company policies`} below before continuing.
                  </DialogDescription>
                </div>
              </div>
              <Badge className="bg-[#0D9488]/10 text-[#0D9488] border border-[#0D9488]/30 text-[11px] shrink-0">
                {pendingList.length} {pendingList.length === 1 ? 'Policy' : 'Policies'} Pending
              </Badge>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto space-y-4 py-3 pr-1">
            {pendingList.map((policy, idx) => (
              <PolicyDocumentCard key={`${policy.policyId}-${policy.version || 1}`} policy={policy} index={idx} />
            ))}

            {/* Mandatory Checkbox */}
            <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#0D9488]/5 border border-[#0D9488]/25 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={acknowledged}
                onChange={(e) => setAcknowledged(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#0D9488] accent-[#0D9488] cursor-pointer shrink-0"
              />
              <span className="text-xs font-medium text-[#172B3A] dark:text-[#E8F0F4] leading-relaxed">
                I have read and understood the above Company Policies. I agree to comply with all applicable company policies.
              </span>
            </label>

            {/* Decline Reason Section */}
            {showDeclineInput && (
              <div className="space-y-2 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 animate-in fade-in duration-200">
                <Label className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                  Reason for Declining ({primaryPending?.title}) *
                </Label>
                <Textarea
                  value={declineReason}
                  onChange={(e) => setDeclineReason(e.target.value)}
                  placeholder="Explain why you are declining this policy (this will be sent to the company owner for review)..."
                  rows={3}
                  className="rounded-xl text-xs bg-card border-amber-500/30"
                />
                <p className="text-[11px] text-amber-800 dark:text-amber-300">
                  Note: Declining pauses your user workspace until the company owner reads your reason and allows you to work forward.
                </p>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[#DFE8EC] dark:border-[#2A3D48] flex flex-col sm:flex-row items-center justify-end gap-2.5 shrink-0">
            {!showDeclineInput ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowDeclineInput(true)}
                  className="w-full sm:w-auto text-xs h-9 rounded-xl border-[#DFE8EC] dark:border-[#2A3D48] text-rose-600 hover:bg-rose-500/10"
                >
                  <XCircle className="w-3.5 h-3.5 mr-1.5" />
                  Decline with Reason
                </Button>
                <Button
                  type="button"
                  onClick={handleAcceptAll}
                  disabled={!acknowledged || acceptAllMutation.isPending}
                  className="w-full sm:w-auto text-xs h-9 rounded-xl bg-[#0D9488] hover:bg-[#0B7A70] text-white font-semibold gap-1.5 shadow-sm disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{acceptAllMutation.isPending ? 'Recording Acceptance...' : 'Agree & Continue'}</span>
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowDeclineInput(false)}
                  className="w-full sm:w-auto text-xs h-9 rounded-xl"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={() => handleDecline(primaryPending.policyId)}
                  disabled={declineMutation.isPending}
                  className="w-full sm:w-auto text-xs h-9 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{declineMutation.isPending ? 'Submitting...' : 'Submit Reason to Owner'}</span>
                </Button>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return null;
}
