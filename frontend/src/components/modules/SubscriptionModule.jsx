import { useState } from 'react';
import {
  CreditCard,
  Calendar,
  Users,
  Receipt,
  History,
  FileText,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  useGetSubscriptionStatus,
  useActivateFreeTrial,
  useCreateSubscriptionOrder,
  useVerifySubscriptionPayment,
  useRecordPaymentFailure,
  useGetSubscriptionHistory,
  useGetSubscriptionTransactions,
  useGetSubscriptionInvoices,
  useGetSubscriptionBillingCycles,
} from '../../hooks/useQueries';
import { SubscriptionPlansGrid, launchRazorpayCheckout } from './SubscriptionGate';

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export default function SubscriptionModule() {
  const { data: state, isLoading } = useGetSubscriptionStatus();
  const { data: historyData } = useGetSubscriptionHistory();
  const { data: txData } = useGetSubscriptionTransactions(1, 50);
  const { data: invData } = useGetSubscriptionInvoices(1, 50);
  const { data: cycleData } = useGetSubscriptionBillingCycles();

  const activateTrial = useActivateFreeTrial();
  const createOrder = useCreateSubscriptionOrder();
  const verifyPayment = useVerifySubscriptionPayment();
  const recordFailure = useRecordPaymentFailure();
  const [busyPlan, setBusyPlan] = useState(null);

  if (isLoading) {
    return <div className="p-8 text-center text-sm text-muted-foreground">Loading subscription details...</div>;
  }

  const sub = state?.subscription || {};
  const quote = state?.monthlyQuote || {};

  const handleTrial = async () => {
    try {
      setBusyPlan('trial');
      await activateTrial.mutateAsync();
      toast.success('30-day Free Trial activated!');
    } catch (err) {
      toast.error(err.message || 'Failed to activate trial');
    } finally {
      setBusyPlan(null);
    }
  };

  const handlePaid = async (planCode) => {
    try {
      setBusyPlan(planCode);
      const orderData = await createOrder.mutateAsync({ planCode });
      await launchRazorpayCheckout({
        orderData,
        company: state?.company,
        onSuccess: async (resp) => {
          await verifyPayment.mutateAsync(resp);
          toast.success('Payment verified and subscription upgraded!');
        },
        onFailure: async (fail) => {
          await recordFailure.mutateAsync(fail);
          toast.error(fail.reason || 'Payment failed');
        },
      });
    } catch (err) {
      toast.error(err.message || 'Payment initiation failed');
    } finally {
      setBusyPlan(null);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-[#0D9488]/10 text-[#0D9488] flex items-center justify-center border border-[#0D9488]/20">
            <CreditCard className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-foreground">Company Subscription & Billing</h1>
              <Badge
                className={
                  sub.isEntitled
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                    : 'bg-destructive/15 text-destructive border-destructive/30'
                }
              >
                {(sub.status || 'none').toUpperCase()}
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Manage your active ReGen plan, monthly employee billing, upgrades, payments, and invoices.
            </p>
          </div>
        </div>
      </div>

      {/* Current Plan Overview KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="rounded-2xl border-border">
          <CardContent className="p-5 space-y-1">
            <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium">
              <CheckCircle2 className="w-4 h-4 text-[#0D9488]" />
              Current Plan
            </div>
            <div className="text-xl font-bold text-foreground">
              {sub.activePlanName || 'Not Activated'}
            </div>
            <div className="text-xs text-muted-foreground">
              Activated: {fmtDate(sub.currentPeriodStart)}
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border">
          <CardContent className="p-5 space-y-1">
            <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium">
              <Clock className="w-4 h-4 text-[#0D9488]" />
              Validity & Expiry
            </div>
            <div className="text-xl font-bold text-foreground">
              {sub.remainingDays ?? 0} Days Left
            </div>
            <div className="text-xs text-muted-foreground">
              Expires: {fmtDate(sub.currentPeriodEnd)}
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border">
          <CardContent className="p-5 space-y-1">
            <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium">
              <Users className="w-4 h-4 text-[#0D9488]" />
              Enrolled Employees
            </div>
            <div className="text-xl font-bold text-foreground">
              {quote.employeeCount ?? 0} Active Staff
            </div>
            <div className="text-xs text-muted-foreground">
              Company owner excluded from count
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border">
          <CardContent className="p-5 space-y-1">
            <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium">
              <Calendar className="w-4 h-4 text-[#0D9488]" />
              Monthly Quote Breakdown
            </div>
            <div className="text-xl font-bold text-[#0D9488]">
              ₹{Number(quote.totalAmount || 1000).toLocaleString('en-IN')}
            </div>
            <div className="text-xs text-muted-foreground">
              Base ₹1,000 + Employee ₹{Number(quote.employeeCharge || 0).toLocaleString('en-IN')}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Upgrade / Plan Selection */}
      <Card className="rounded-2xl border-border">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-bold">
            {sub.isEntitled ? 'Upgrade or Renew Plan' : 'Activate a Subscription Plan'}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <SubscriptionPlansGrid
            state={state}
            showTrial={!sub.trialUsed && sub.status === 'none'}
            onSelectTrial={handleTrial}
            onSelectPaid={handlePaid}
            busyPlan={busyPlan}
          />
        </CardContent>
      </Card>

      {/* History, Transactions, Invoices, Billing Cycles */}
      <Tabs defaultValue="transactions" className="w-full">
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4 bg-secondary/60 p-1 rounded-2xl border border-border h-auto">
          <TabsTrigger value="transactions" className="rounded-xl text-xs sm:text-sm py-2 gap-1.5">
            <Receipt className="w-4 h-4" />
            Payment History
          </TabsTrigger>
          <TabsTrigger value="invoices" className="rounded-xl text-xs sm:text-sm py-2 gap-1.5">
            <FileText className="w-4 h-4" />
            Invoices
          </TabsTrigger>
          <TabsTrigger value="history" className="rounded-xl text-xs sm:text-sm py-2 gap-1.5">
            <History className="w-4 h-4" />
            Subscription History
          </TabsTrigger>
          <TabsTrigger value="cycles" className="rounded-xl text-xs sm:text-sm py-2 gap-1.5">
            <Calendar className="w-4 h-4" />
            Billing Cycles
          </TabsTrigger>
        </TabsList>

        <TabsContent value="transactions" className="mt-4">
          <Card className="rounded-2xl border-border overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-secondary/40 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="text-left px-4 py-3">Transaction ID</th>
                    <th className="text-left px-4 py-3">Plan</th>
                    <th className="text-right px-4 py-3">Employees</th>
                    <th className="text-right px-4 py-3">Amount</th>
                    <th className="text-left px-4 py-3">Date</th>
                    <th className="text-left px-4 py-3">Status</th>
                    <th className="text-left px-4 py-3">Invoice</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(txData?.transactions || []).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                        No payment transactions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    txData.transactions.map((tx) => (
                      <tr key={tx.transactionId}>
                        <td className="px-4 py-3 font-mono text-xs">{tx.transactionId}</td>
                        <td className="px-4 py-3 font-medium">{tx.planName}</td>
                        <td className="px-4 py-3 text-right">{tx.employeeCountAtPurchase}</td>
                        <td className="px-4 py-3 text-right font-bold">
                          ₹{Number(tx.totalAmount || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-3 text-xs">{fmtDate(tx.transactionAt)}</td>
                        <td className="px-4 py-3">
                          <Badge variant="outline" className="text-xs uppercase">
                            {tx.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">{tx.invoiceNumber || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="invoices" className="mt-4">
          <Card className="rounded-2xl border-border overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-secondary/40 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="text-left px-4 py-3">Invoice #</th>
                    <th className="text-left px-4 py-3">Plan</th>
                    <th className="text-right px-4 py-3">Total</th>
                    <th className="text-right px-4 py-3">Paid</th>
                    <th className="text-left px-4 py-3">Date</th>
                    <th className="text-left px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(invData?.invoices || []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                        No invoices generated yet.
                      </td>
                    </tr>
                  ) : (
                    invData.invoices.map((inv) => (
                      <tr key={inv.transactionId}>
                        <td className="px-4 py-3 font-mono text-xs">{inv.invoiceNumber}</td>
                        <td className="px-4 py-3 font-medium">{inv.planName}</td>
                        <td className="px-4 py-3 text-right">₹{Number(inv.totalAmount || 0).toLocaleString('en-IN')}</td>
                        <td className="px-4 py-3 text-right font-bold text-emerald-600">
                          ₹{Number(inv.totalPaid || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-3 text-xs">{fmtDate(inv.invoiceCreatedAt)}</td>
                        <td className="px-4 py-3">
                          <Badge variant="outline" className="text-xs uppercase">{inv.invoiceStatus}</Badge>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="history" className="mt-4">
          <Card className="rounded-2xl border-border overflow-hidden">
            <div className="divide-y divide-border">
              {(historyData?.records || []).length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  No subscription history yet.
                </div>
              ) : (
                historyData.records.map((rec) => (
                  <div key={rec._id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm">{rec.planName} ({rec.durationLabel})</div>
                      <div className="text-xs text-muted-foreground">
                        {fmtDate(rec.startDate)} → {fmtDate(rec.expiryDate)} • Employees: {rec.employeeCountAtPurchase}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm">₹{Number(rec.totalAmount || 0).toLocaleString('en-IN')}</span>
                      <Badge variant="outline" className="text-xs uppercase">{rec.status}</Badge>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="cycles" className="mt-4">
          <Card className="rounded-2xl border-border overflow-hidden">
            <div className="divide-y divide-border">
              {(cycleData?.cycles || []).length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  No monthly billing cycles recorded yet.
                </div>
              ) : (
                cycleData.cycles.map((c) => (
                  <div key={c._id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm">Cycle {c.cycleKey} • {c.invoiceNumber}</div>
                      <div className="text-xs text-muted-foreground">
                        {c.enrolledEmployeeCount} employees × ₹{c.perEmployeeFee} + Base ₹{c.baseFee}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm">₹{Number(c.totalAmount || 0).toLocaleString('en-IN')}</span>
                      <Badge variant="outline" className="text-xs uppercase">{c.invoiceStatus}</Badge>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
