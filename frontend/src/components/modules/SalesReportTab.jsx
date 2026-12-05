import { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  TrendingUp,
  Package,
  Users,
  Search,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  useGetCompanySalesReports,
  downloadCompanySalesExcel,
} from '../../hooks/useQueries';

const MONTH_OPTIONS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
];

export default function SalesReportTab() {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const [allTime, setAllTime] = useState(false);
  const [year, setYear] = useState(currentYear);
  const [month, setMonth] = useState(currentMonth);
  const [employeeId, setEmployeeId] = useState('all');
  const [productName, setProductName] = useState('');
  const [downloading, setDownloading] = useState(false);

  const filters = useMemo(
    () => ({
      allTime,
      month,
      year,
      employeeId,
      productName: productName.trim(),
      page: 1,
      limit: 100,
    }),
    [allTime, month, year, employeeId, productName]
  );

  const { data, isLoading, isError, error } = useGetCompanySalesReports(filters);

  const startYear = data?.companyStartYear || currentYear - 2;
  const startMonth = data?.companyStartMonth || 1;

  const yearOptions = useMemo(() => {
    const years = [];
    for (let y = currentYear; y >= startYear; y -= 1) {
      years.push(y);
    }
    return years.length ? years : [currentYear];
  }, [currentYear, startYear]);

  const monthOptions = useMemo(() => {
    const minM = Number(year) === Number(startYear) ? startMonth : 1;
    const maxM = Number(year) === Number(currentYear) ? currentMonth : 12;
    return MONTH_OPTIONS.filter((m) => m.value >= minM && m.value <= maxM);
  }, [year, startYear, startMonth, currentYear, currentMonth]);

  const handleDownloadExcel = async () => {
    try {
      setDownloading(true);
      const filename = await downloadCompanySalesExcel(filters);
      toast.success(`Downloaded ${filename}`);
    } catch (err) {
      toast.error(err.message || 'Excel export failed');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <Card className="rounded-2xl border-[#DFE8EC] dark:border-[#2A3D48]">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 flex-1">
              {/* Period Mode */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">Scope</label>
                <div className="flex rounded-xl border border-border overflow-hidden h-9">
                  <button
                    type="button"
                    onClick={() => setAllTime(false)}
                    className={`flex-1 text-xs font-semibold transition-colors ${
                      !allTime ? 'bg-[#0D9488] text-white' : 'bg-background text-muted-foreground'
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    onClick={() => setAllTime(true)}
                    className={`flex-1 text-xs font-semibold transition-colors ${
                      allTime ? 'bg-[#0D9488] text-white' : 'bg-background text-muted-foreground'
                    }`}
                  >
                    All-Time
                  </button>
                </div>
              </div>

              {/* Year */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">Year</label>
                <select
                  disabled={allTime}
                  value={year}
                  onChange={(e) => {
                    const nextY = Number(e.target.value);
                    setYear(nextY);
                    if (nextY === startYear && month < startMonth) setMonth(startMonth);
                    if (nextY === currentYear && month > currentMonth) setMonth(currentMonth);
                  }}
                  className="w-full h-9 rounded-xl border border-input bg-background px-3 text-sm disabled:opacity-50"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              {/* Month */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">Month</label>
                <select
                  disabled={allTime}
                  value={month}
                  onChange={(e) => setMonth(Number(e.target.value))}
                  className="w-full h-9 rounded-xl border border-input bg-background px-3 text-sm disabled:opacity-50"
                >
                  {monthOptions.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Employee */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">Employee</label>
                <select
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  className="w-full h-9 rounded-xl border border-input bg-background px-3 text-sm"
                >
                  <option value="all">All Employees</option>
                  {(data?.employeeSummary || []).map((emp) => (
                    <option key={emp.employeeId} value={emp.employeeId}>
                      {emp.employeeName} ({emp.employeeId})
                    </option>
                  ))}
                </select>
              </div>

              {/* Product Search */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">Product Name</label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder="Filter product..."
                    className="pl-8 h-9 rounded-xl"
                  />
                </div>
              </div>
            </div>

            <Button
              onClick={handleDownloadExcel}
              disabled={downloading || isLoading}
              className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl gap-2 shrink-0 h-9"
            >
              {downloading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-4 h-4" />
              )}
              <span>{downloading ? 'Exporting...' : 'Download Excel (.xlsx)'}</span>
            </Button>
          </div>

          <p className="text-xs text-muted-foreground">
            Historical range starts from company establishment:{' '}
            <span className="font-semibold text-foreground">
              {MONTH_OPTIONS.find((m) => m.value === startMonth)?.label} {startYear}
            </span>
            . Excel export includes both <span className="font-semibold">Sales Summary</span> and{' '}
            <span className="font-semibold">Detailed Sales</span> worksheets.
          </p>
        </CardContent>
      </Card>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="rounded-2xl border-border">
          <CardContent className="p-5 flex items-center gap-4">
            <div className="p-3 rounded-xl bg-[#0D9488]/10 text-[#0D9488]">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">Selling Employees</p>
              <p className="text-2xl font-bold text-foreground">
                {data?.employeeSummary?.length ?? 0}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-border">
          <CardContent className="p-5 flex items-center gap-4">
            <div className="p-3 rounded-xl bg-emerald-500/10 text-emerald-600">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">Total Sales Entries</p>
              <p className="text-2xl font-bold text-foreground">
                {data?.summary?.totalEntries ?? 0}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-border">
          <CardContent className="p-5 flex items-center gap-4">
            <div className="p-3 rounded-xl bg-teal-500/10 text-teal-600">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">Total Products Sold</p>
              <p className="text-2xl font-bold text-foreground">
                {data?.summary?.totalProducts ?? 0}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-sm text-muted-foreground">Loading Sales Report...</div>
      ) : isError ? (
        <Card className="border-destructive/30 bg-destructive/5">
          <CardContent className="p-6 text-sm text-destructive">
            {error?.message || 'Failed to load sales report.'}
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Employee Summary Table */}
          <Card className="rounded-2xl border-border overflow-hidden">
            <CardHeader className="py-3.5 px-5 border-b border-border">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#0D9488]" />
                Employee Sales Summary ({data?.allTime ? 'All-Time' : `${data?.monthName} ${data?.year}`})
              </CardTitle>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-secondary/40 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="text-left px-4 py-3">Employee ID</th>
                    <th className="text-left px-4 py-3">Employee Name</th>
                    <th className="text-right px-4 py-3">Entries</th>
                    <th className="text-right px-4 py-3">Total Products</th>
                    <th className="text-right px-4 py-3">Total Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(data?.employeeSummary || []).length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                        No sales data found for the selected filters.
                      </td>
                    </tr>
                  ) : (
                    data.employeeSummary.map((row) => (
                      <tr key={row.employeeId} className="hover:bg-secondary/20">
                        <td className="px-4 py-3 font-mono text-xs">{row.employeeId}</td>
                        <td className="px-4 py-3 font-medium">{row.employeeName}</td>
                        <td className="px-4 py-3 text-right">{row.totalEntries}</td>
                        <td className="px-4 py-3 text-right font-bold text-[#0D9488]">
                          {row.totalProducts}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                          ₹{Number(row.totalPrice || 0).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Detailed Sales Table */}
          <Card className="rounded-2xl border-border overflow-hidden">
            <CardHeader className="py-3.5 px-5 border-b border-border flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-bold">Detailed Sales Entries</CardTitle>
              <Badge variant="outline" className="text-xs">
                Showing {data?.entries?.length ?? 0} of {data?.pagination?.total ?? 0}
              </Badge>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-secondary/40 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="text-left px-4 py-3">Date</th>
                    <th className="text-left px-4 py-3">Employee</th>
                    <th className="text-left px-4 py-3">Product</th>
                    <th className="text-left px-4 py-3">Configuration</th>
                    <th className="text-right px-4 py-3">Qty</th>
                    <th className="text-right px-4 py-3">Price</th>
                    <th className="text-left px-4 py-3">Customer</th>
                    <th className="text-left px-4 py-3">Address</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(data?.entries || []).length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                        No detailed sales entries found.
                      </td>
                    </tr>
                  ) : (
                    data.entries.map((e) => (
                      <tr key={e._id} className="hover:bg-secondary/20">
                        <td className="px-4 py-3 whitespace-nowrap font-mono text-xs">{e.salesDate}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-medium">{e.employeeName || e.employeeId}</div>
                          <div className="text-[11px] text-muted-foreground">{e.employeeId}</div>
                        </td>
                        <td className="px-4 py-3 font-semibold">{e.productName}</td>
                        <td className="px-4 py-3 text-muted-foreground">{e.configuration}</td>
                        <td className="px-4 py-3 text-right font-bold">{e.quantity}</td>
                        <td className="px-4 py-3 text-right font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                          ₹{Number(e.price || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-3">{e.customerName}</td>
                        <td className="px-4 py-3 max-w-xs truncate" title={e.customerAddress}>
                          {e.customerAddress}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
