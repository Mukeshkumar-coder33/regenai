import React, { useEffect, useState, useCallback } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  BarChart,
  Bar,
} from 'recharts';
import { TrendingUp, Users, IndianRupee, Building2, RefreshCw } from 'lucide-react';
import { saGet, formatInr } from './superAdminApi';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

export default function SuperAdminAnalyticsModule() {
  const [selectedYear, setSelectedYear] = useState(Math.max(2027, new Date().getFullYear()));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState('all');

  const loadAnalytics = useCallback(async (yr = selectedYear) => {
    try {
      setLoading(true);
      const res = await saGet('/api/superadmin/subscriptions/analytics', { year: yr });
      setData(res);
    } catch (e) {
      toast.error(e.message || 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  }, [selectedYear]);

  useEffect(() => {
    loadAnalytics(selectedYear);
  }, [selectedYear, loadAnalytics]);

  const empMonths = data?.employeeGrowth || [];
  const revMonths = data?.revenueAnalytics?.months || [];
  const revMeta = data?.revenueAnalytics || {};
  const categories = data?.companyCategories?.categories || [];
  const filteredCategories =
    categoryFilter === 'all' ? categories : categories.filter((c) => c.category === categoryFilter);

  const years = data?.availableYears || [2027];

  return (
    <div className="space-y-6 pb-10">
      {/* Year Selector Bar */}
      <div className="rounded-2xl border border-border bg-card p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-foreground flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-[#15966A]" />
            Platform Growth & Financial Analytics
          </h2>
          <p className="text-xs text-muted-foreground">
            Historical & annual analysis starting January 2027 (Employees only · Verified net revenue)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold text-foreground"
            aria-label="Analytics Year"
          >
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          <Button variant="outline" size="sm" onClick={() => loadAnalytics(selectedYear)} disabled={loading} className="gap-1.5 rounded-xl">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* A. User Growth Analytics */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <Users className="w-4 h-4 text-[#15966A]" />
              Employee Growth ({selectedYear})
            </h3>
            <p className="text-xs text-muted-foreground">
              Monthly new employee registrations vs cumulative total employees (excludes owners & Super Admin).
            </p>
          </div>
          {empMonths.length > 0 && (
            <span className="text-xs font-bold text-[#087A57] dark:text-[#45CFC0]">
              End of {selectedYear}: {empMonths[empMonths.length - 1]?.totalEmployees ?? 0} employees
            </span>
          )}
        </div>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={empMonths} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
              <XAxis dataKey="shortLabel" tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey="totalEmployees" name="Cumulative Employees" stroke="#096544" strokeWidth={2.5} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="newEmployees" name="Monthly New Registrations" stroke="#3186C8" strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* B. Revenue Analytics */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <IndianRupee className="w-4 h-4 text-[#15966A]" />
              Subscription Revenue Analytics ({selectedYear})
            </h3>
            <p className="text-xs text-muted-foreground">
              Verified collected revenue net of refunds (new subscriptions vs renewals).
            </p>
          </div>
          <div className="flex flex-wrap gap-3 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-[#15966A]/10 text-[#087A57] dark:text-[#45CFC0] font-bold">
              Annual: {formatInr(revMeta.totalAnnualRevenue || 0)}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-muted text-foreground">
              Highest: {revMeta.highestMonth?.label || '—'} ({formatInr(revMeta.highestMonth?.revenue || 0)})
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-muted text-foreground">
              Lowest: {revMeta.lowestMonth?.label || '—'} ({formatInr(revMeta.lowestMonth?.revenue || 0)})
            </span>
          </div>
        </div>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={revMonths} margin={{ top: 10, right: 16, left: 8, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
              <XAxis dataKey="shortLabel" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip formatter={(val) => formatInr(val)} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey="revenue" name="Total Net Revenue" stroke="#096544" strokeWidth={2.5} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="newRevenue" name="New Subscriptions" stroke="#15966A" strokeWidth={1.8} strokeDasharray="4 4" />
              <Line type="monotone" dataKey="renewalRevenue" name="Renewals" stroke="#D9822B" strokeWidth={1.8} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* C. Company Category Analytics */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#15966A]" />
              Company Category Distribution ({data?.companyCategories?.totalCompanies ?? 0} companies)
            </h3>
            <p className="text-xs text-muted-foreground">Actual company categories stored in MongoDB.</p>
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.category} value={c.category}>{c.category}</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-center">
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={filteredCategories} margin={{ top: 10, right: 10, left: 0, bottom: 10 }}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
                <XAxis dataKey="category" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Companies" fill="#096544" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="py-2 px-3">Category</th>
                  <th className="py-2 px-3">Companies</th>
                  <th className="py-2 px-3">Share (%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {filteredCategories.map((c) => (
                  <tr key={c.category}>
                    <td className="py-2 px-3 font-semibold text-foreground">{c.category}</td>
                    <td className="py-2 px-3">{c.count}</td>
                    <td className="py-2 px-3 font-medium text-[#087A57] dark:text-[#45CFC0]">{c.percentage}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
