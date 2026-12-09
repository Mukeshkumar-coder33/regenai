import React, { useEffect, useState, useCallback } from 'react';
import {
  Building2,
  Users,
  Sparkles,
  CalendarClock,
  Award,
  Crown,
  RefreshCw,
  ArrowUpRight,
  Clock,
  AlertCircle,
  CreditCard,
  CheckCircle2,
} from 'lucide-react';
import { saGet, formatInr, formatIstDate } from './superAdminApi';
import { Button } from '@/components/ui/button';

export default function SuperAdminHomeModule({ onNavigate, onOpenCompany }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const res = await saGet('/api/superadmin/subscriptions/overview');
      setData(res);
    } catch (e) {
      setError(e.message || 'Failed to load Super Admin overview');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !data) {
    return (
      <div className="space-y-6 pb-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-28 rounded-2xl border border-border bg-card animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-destructive mx-auto" />
        <p className="text-sm font-medium text-foreground">{error}</p>
        <Button onClick={load} variant="outline" size="sm">Retry</Button>
      </div>
    );
  }

  const s = data?.summary || {};
  const cards = [
    {
      label: 'Total Companies',
      value: s.totalCompanies ?? 0,
      sub: `${s.activeCompanies ?? 0} active registered`,
      icon: Building2,
      accent: 'text-[#087A57] bg-[#15966A]/10 dark:text-[#45CFC0] dark:bg-[#123A3C]',
      onClick: () => onNavigate?.('companies'),
    },
    {
      label: 'Total Users (Employees)',
      value: s.totalUsers ?? 0,
      sub: 'Excludes owners & Super Admin',
      icon: Users,
      accent: 'text-emerald-700 bg-emerald-500/10 dark:text-emerald-300',
      onClick: () => onNavigate?.('companies'),
    },
    {
      label: 'Free Trial Companies',
      value: s.freeTrialCompanies ?? 0,
      sub: 'Active trial workspaces',
      icon: Sparkles,
      accent: 'text-sky-700 bg-sky-500/10 dark:text-sky-300',
      onClick: () => onNavigate?.('companies'),
    },
    {
      label: 'Monthly Subscription',
      value: s.monthlyCompanies ?? 0,
      sub: 'Active monthly billing',
      icon: CalendarClock,
      accent: 'text-teal-700 bg-teal-500/10 dark:text-teal-300',
      onClick: () => onNavigate?.('payments'),
    },
    {
      label: 'One-Year Subscription',
      value: s.yearlyCompanies ?? 0,
      sub: 'Active annual plans',
      icon: Award,
      accent: 'text-amber-700 bg-amber-500/10 dark:text-amber-300',
      onClick: () => onNavigate?.('payments'),
    },
    {
      label: 'Three-Year Subscription',
      value: s.threeYearCompanies ?? 0,
      sub: 'Active 3-year plans',
      icon: Crown,
      accent: 'text-purple-700 bg-purple-500/10 dark:text-purple-300',
      onClick: () => onNavigate?.('payments'),
    },
  ];

  const totalPlanBase = Math.max(
    1,
    (s.freeTrialCompanies || 0) +
      (s.monthlyCompanies || 0) +
      (s.yearlyCompanies || 0) +
      (s.threeYearCompanies || 0) +
      (s.expiredCompanies || 0) +
      (s.unsubscribedCompanies || 0)
  );

  return (
    <div className="space-y-6 pb-10">
      {/* Header Banner */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-foreground">Platform Overview</h2>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Live database metrics across registered companies, employees, subscriptions, and payments.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="outline" size="sm" onClick={load} disabled={loading} className="gap-1.5 rounded-xl">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* 6 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <button
              key={c.label}
              type="button"
              onClick={c.onClick}
              className="text-left rounded-2xl border border-border bg-card p-5 shadow-xs hover:border-[#15966A]/40 transition-all group cursor-pointer"
            >
              <div className="flex items-start justify-between gap-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${c.accent}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <ArrowUpRight className="w-4 h-4 text-muted-foreground group-hover:text-[#087A57] transition-colors" />
              </div>
              <div className="mt-4">
                <p className="text-2xl font-bold tracking-tight text-foreground">{c.value}</p>
                <p className="text-sm font-semibold text-foreground/90 mt-0.5">{c.label}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{c.sub}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Subscription Overview Breakdown */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold text-foreground">Subscription Overview</h3>
          <span className="text-xs text-muted-foreground">
            Expired: {s.expiredCompanies ?? 0} · Not Activated: {s.unsubscribedCompanies ?? 0}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { name: 'Free Trial', count: s.freeTrialCompanies || 0, bar: 'bg-sky-500' },
            { name: 'Monthly', count: s.monthlyCompanies || 0, bar: 'bg-[#15966A]' },
            { name: 'One Year', count: s.yearlyCompanies || 0, bar: 'bg-amber-500' },
            { name: 'Three Years', count: s.threeYearCompanies || 0, bar: 'bg-purple-500' },
            { name: 'Expired', count: s.expiredCompanies || 0, bar: 'bg-rose-500' },
            { name: 'Unsubscribed', count: s.unsubscribedCompanies || 0, bar: 'bg-slate-400' },
          ].map((item) => {
            const pct = Math.round((item.count / totalPlanBase) * 100);
            return (
              <div key={item.name} className="rounded-xl border border-border/80 bg-background/60 p-3">
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>{item.name}</span>
                  <span>{pct}%</span>
                </div>
                <p className="text-lg font-bold text-foreground mt-1">{item.count}</p>
                <div className="w-full h-1.5 rounded-full bg-muted mt-2 overflow-hidden">
                  <div className={`h-full rounded-full ${item.bar}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Recent Company Registrations (Home ends cleanly here) */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#15966A]" />
            Recent Company Registrations
          </h3>
          <button
            type="button"
            onClick={() => onNavigate?.('companies')}
            className="text-xs font-semibold text-[#087A57] dark:text-[#45CFC0] hover:underline cursor-pointer"
          >
            View all
          </button>
        </div>
        {(data?.recentRegistrations || []).length === 0 ? (
          <p className="text-xs text-muted-foreground py-6 text-center">No companies registered yet.</p>
        ) : (
          <div className="divide-y divide-border/70">
            {data.recentRegistrations.map((c) => (
              <button
                key={c.companyId}
                type="button"
                onClick={() => onOpenCompany?.(c.companyId)}
                className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-muted/40 rounded-lg px-2 transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground truncate">{c.name}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    Owner: {c.ownerName} · {c.category}
                  </p>
                </div>
                <span className="text-xs text-muted-foreground shrink-0">{formatIstDate(c.createdAt)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
