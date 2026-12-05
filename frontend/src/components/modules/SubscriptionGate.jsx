import { useState } from 'react';
import {
  CreditCard,
  ShieldAlert,
  Sparkles,
  CheckCircle2,
  Clock,
  AlertTriangle,
  LogOut,
  Users,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { hasUserRole } from '@/lib/utils';
import {
  useGetSubscriptionStatus,
  useActivateFreeTrial,
  useCreateSubscriptionOrder,
  useVerifySubscriptionPayment,
  useRecordPaymentFailure,
} from '../../hooks/useQueries';

export async function launchRazorpayCheckout({
  orderData,
  company,
  onSuccess,
  onFailure,
}) {
  if (typeof window === 'undefined') return;
  if (!window.Razorpay) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = resolve;
      script.onerror = () => reject(new Error('Failed to load Razorpay Checkout SDK'));
      document.body.appendChild(script);
    });
  }

  const options = {
    key: orderData.keyId,
    amount: orderData.order.amount,
    currency: orderData.order.currency || 'INR',
    name: 'ReGen Workforce Management',
    description: `${orderData.transaction.planName} (${orderData.transaction.invoiceNumber})`,
    order_id: orderData.order.id,
    prefill: {
      name: company?.name || '',
      email: company?.email || '',
      contact: company?.phoneNumber || '',
    },
    theme: { color: '#0D9488' },
    handler: async (response) => {
      await onSuccess({
        razorpayOrderId: response.razorpay_order_id,
        razorpayPaymentId: response.razorpay_payment_id,
        razorpaySignature: response.razorpay_signature,
      });
    },
  };

  const rzp = new window.Razorpay(options);
  rzp.on('payment.failed', async (resp) => {
    await onFailure({
      razorpayOrderId: orderData.order.id,
      razorpayPaymentId: resp?.error?.metadata?.payment_id || '',
      reason: resp?.error?.description || 'Payment failed',
    });
  });
  rzp.open();
}

export function SubscriptionPlansGrid({
  state,
  showTrial,
  onSelectTrial,
  onSelectPaid,
  busyPlan,
}) {
  const quote = state?.monthlyQuote || {};
  const razorpayConfigured = state?.razorpay?.configured === true;

  const cards = [
    ...(showTrial
      ? [
          {
            code: 'trial',
            title: 'Free Trial',
            price: '₹0',
            duration: '30 Days',
            highlight: true,
            points: [
              'One-time per company',
              'All employees included (₹0/emp)',
              'Full access to all ReGen modules',
              'Starts only when you confirm below',
            ],
            cta: 'OK, Continue with Free Trial',
          },
        ]
      : []),
    {
      code: 'monthly',
      title: 'Monthly Plan',
      price: `₹${Number(quote.totalAmount || 1000).toLocaleString('en-IN')}`,
      duration: 'Per Month',
      points: [
        `Base fee: ₹1,000 + ₹30 × ${quote.employeeCount || 0} employees`,
        'Minimum 1 enrolled employee (owner excluded)',
        'Immutable monthly billing snapshot',
        'All ReGen modules included',
      ],
      cta: quote.eligible === false ? 'Requires ≥ 1 Employee' : 'Pay & Activate Monthly',
      disabled: quote.eligible === false,
    },
    {
      code: 'yearly',
      title: 'Yearly Plan',
      price: '₹20,000',
      duration: '365 Days',
      points: [
        'Unlimited employees',
        'No per-employee charges',
        'All ReGen modules included',
      ],
      cta: 'Pay & Activate Yearly',
    },
    {
      code: 'three_year',
      title: 'Three-Year Plan',
      price: '₹60,000',
      duration: '3 Years',
      points: [
        'Unlimited employees for 3 calendar years',
        'No per-employee charges',
        'All ReGen modules included',
      ],
      cta: 'Pay & Activate 3-Year',
    },
  ];

  return (
    <div className="space-y-4">
      {!razorpayConfigured && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            Razorpay payment gateway credentials are not configured yet. Paid plans cannot be activated until Razorpay keys are configured on the server.
          </span>
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((plan) => (
          <Card
            key={plan.code}
            className={`rounded-2xl flex flex-col justify-between border ${
              plan.highlight
                ? 'border-[#0D9488] ring-2 ring-[#0D9488]/20'
                : 'border-border'
            }`}
          >
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-bold">{plan.title}</CardTitle>
                <Badge variant="outline" className="text-[11px]">
                  {plan.duration}
                </Badge>
              </div>
              <div className="text-2xl font-extrabold text-[#0D9488] mt-2">
                {plan.price}
              </div>
            </CardHeader>
            <CardContent className="space-y-4 flex-1 flex flex-col justify-between">
              <ul className="space-y-2 text-xs text-muted-foreground">
                {plan.points.map((p) => (
                  <li key={p} className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#0D9488] shrink-0 mt-0.5" />
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
              <Button
                disabled={Boolean(busyPlan) || plan.disabled || (plan.code !== 'trial' && !razorpayConfigured)}
                onClick={() =>
                  plan.code === 'trial' ? onSelectTrial() : onSelectPaid(plan.code)
                }
                className={`w-full rounded-xl font-semibold ${
                  plan.code === 'trial'
                    ? 'bg-[#0D9488] hover:bg-[#0F766E] text-white'
                    : ''
                }`}
              >
                {busyPlan === plan.code ? (
                  <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                ) : null}
                {plan.code !== 'trial' && !razorpayConfigured
                  ? 'Payment Not Configured'
                  : plan.cta}
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export default function SubscriptionGate({ userProfile, onNavigate, onLogout }) {
  const isSuperAdmin = hasUserRole(userProfile, 'param');
  const isCompanyAdmin =
    hasUserRole(userProfile, 'owner') || hasUserRole(userProfile, 'admin');

  const { data: state, isLoading } = useGetSubscriptionStatus({
    enabled: Boolean(userProfile) && !isSuperAdmin,
  });
  const activateTrial = useActivateFreeTrial();
  const createOrder = useCreateSubscriptionOrder();
  const verifyPayment = useVerifySubscriptionPayment();
  const recordFailure = useRecordPaymentFailure();
  const [busyPlan, setBusyPlan] = useState(null);

  if (isSuperAdmin || isLoading || !state?.subscription) return null;

  const sub = state.subscription;

  const handleActivateTrial = async () => {
    try {
      setBusyPlan('trial');
      await activateTrial.mutateAsync();
      toast.success('30-day Free Trial activated!');
    } catch (err) {
      toast.error(err.message || 'Could not activate Free Trial');
    } finally {
      setBusyPlan(null);
    }
  };

  const handlePaidPlan = async (planCode) => {
    try {
      setBusyPlan(planCode);
      const orderData = await createOrder.mutateAsync({ planCode });
      await launchRazorpayCheckout({
        orderData,
        company: state.company,
        onSuccess: async (resp) => {
          await verifyPayment.mutateAsync(resp);
          toast.success('Payment verified and subscription activated!');
        },
        onFailure: async (fail) => {
          await recordFailure.mutateAsync(fail);
          toast.error(fail.reason || 'Payment failed');
        },
      });
    } catch (err) {
      toast.error(err.message || 'Unable to start payment');
    } finally {
      setBusyPlan(null);
    }
  };

  // Non-dismissible full-screen gate when subscription is not entitled
  if (!sub.isEntitled) {
    const showTrial = sub.needsInitialSetup && !sub.trialUsed;
    return (
      <div className="fixed inset-0 z-50 bg-background/95 backdrop-blur-sm overflow-y-auto flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-5xl rounded-3xl border border-border bg-card shadow-2xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-[#0D9488]/10 text-[#0D9488] flex items-center justify-center">
                {showTrial ? (
                  <Sparkles className="w-6 h-6" />
                ) : (
                  <ShieldAlert className="w-6 h-6 text-destructive" />
                )}
              </div>
              <div>
                <h2 className="text-xl sm:text-2xl font-bold text-foreground">
                  {showTrial
                    ? 'Choose Your ReGen Subscription Plan'
                    : 'Company Subscription Expired'}
                </h2>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  {state.company?.name} •{' '}
                  {showTrial
                    ? 'Activate your 30-day Free Trial or select a paid plan to begin.'
                    : 'Your trial or subscription has ended. Select a paid plan to restore access.'}
                </p>
              </div>
            </div>
            {onLogout && (
              <Button variant="outline" size="sm" onClick={onLogout} className="gap-1.5 self-start">
                <LogOut className="w-4 h-4" />
                Sign Out
              </Button>
            )}
          </div>

          {!isCompanyAdmin ? (
            <Card className="rounded-2xl border-border bg-secondary/30">
              <CardContent className="p-8 text-center space-y-2">
                <Users className="w-10 h-10 mx-auto text-muted-foreground" />
                <h3 className="font-bold text-base">
                  {showTrial ? 'Subscription Not Activated Yet' : 'Subscription Expired'}
                </h3>
                <p className="text-sm text-muted-foreground max-w-md mx-auto">
                  Your company administrator or owner must activate or renew the company subscription before employees can access workspace modules.
                </p>
              </CardContent>
            </Card>
          ) : (
            <SubscriptionPlansGrid
              state={state}
              showTrial={showTrial}
              onSelectTrial={handleActivateTrial}
              onSelectPaid={handlePaidPlan}
              busyPlan={busyPlan}
            />
          )}
        </div>
      </div>
    );
  }

  // 7-day expiry warning banner
  if (sub.showExpiryWarning && isCompanyAdmin) {
    return (
      <div className="mb-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
          <Clock className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Your <strong>{sub.activePlanName}</strong> expires in{' '}
            <strong>
              {sub.remainingDays} {sub.remainingDays === 1 ? 'day' : 'days'}
            </strong>
            . Renew or upgrade now to avoid interruption.
          </span>
        </div>
        <Button
          size="sm"
          onClick={() => onNavigate?.('subscription')}
          className="bg-[#0D9488] hover:bg-[#0F766E] text-white rounded-xl text-xs shrink-0"
        >
          <CreditCard className="w-3.5 h-3.5 mr-1.5" />
          Manage Subscription
        </Button>
      </div>
    );
  }

  return null;
}
