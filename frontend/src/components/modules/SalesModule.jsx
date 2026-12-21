import { useMemo, useState } from 'react';
import {
  TrendingUp,
  Plus,
  Package,
  Calendar as CalendarIcon,
  User,
  MapPin,
  Edit3,
  ArrowLeft,
  Users,
  Search,
  CheckCircle2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { hasUserRole } from '@/lib/utils';
import {
  useGetSalesSettings,
  useGetMySales,
  useCreateSalesEntry,
  useUpdateSalesEntry,
  useGetCompanySalesEmployees,
  useGetCompanyEmployeeSales,
} from '../../hooks/useQueries';

function SalesFormModal({ open, onClose, initialEntry, defaultDate, onSubmit, isPending }) {
  const [productName, setProductName] = useState(initialEntry?.productName || '');
  const [configuration, setConfiguration] = useState(initialEntry?.configuration || '');
  const [quantity, setQuantity] = useState(initialEntry?.quantity ? String(initialEntry.quantity) : '1');
  const [price, setPrice] = useState(
    initialEntry?.price !== undefined && initialEntry?.price !== null
      ? String(initialEntry.price)
      : ''
  );
  const [customerName, setCustomerName] = useState(initialEntry?.customerName || '');
  const [customerAddress, setCustomerAddress] = useState(initialEntry?.customerAddress || '');
  const [salesDate, setSalesDate] = useState(initialEntry?.salesDate || defaultDate || '');

  if (!open) return null;

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    const qtyNum = parseInt(quantity, 10);
    const priceNum = Number(price);
    if (!productName.trim() || !configuration.trim() || !customerName.trim() || !customerAddress.trim()) {
      toast.error('Please fill in all required sales fields.');
      return;
    }
    if (!Number.isInteger(qtyNum) || qtyNum < 1) {
      toast.error('Quantity must be a whole number of at least 1.');
      return;
    }
    if (String(price).trim() === '' || !Number.isFinite(priceNum) || priceNum < 0) {
      toast.error('Please enter a valid price (0 or more).');
      return;
    }
    await onSubmit({
      productName: productName.trim(),
      configuration: configuration.trim(),
      quantity: qtyNum,
      price: Math.round(priceNum * 100) / 100,
      customerName: customerName.trim(),
      customerAddress: customerAddress.trim(),
      salesDate: salesDate || defaultDate,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-2xl bg-card border border-border shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-secondary/40">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#0D9488]/15 text-[#0D9488] flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-foreground">
                {initialEntry ? 'Edit Sales Entry' : 'Add New Sales Entry'}
              </h3>
              <p className="text-xs text-muted-foreground">
                Record product, quantity, and customer delivery details.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs font-semibold">Product Name *</Label>
              <Input
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="e.g. Solar Inverter 5kW"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Configuration / Model *</Label>
              <Input
                value={configuration}
                onChange={(e) => setConfiguration(e.target.value)}
                placeholder="e.g. 48V Hybrid MPPT"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Quantity *</Label>
              <Input
                type="number"
                min="1"
                step="1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Price (₹) *</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="e.g. 25000"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Sales Date *</Label>
              <Input
                type="date"
                value={salesDate}
                onChange={(e) => setSalesDate(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Customer Name *</Label>
              <Input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Apex Industries"
                required
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs font-semibold">Customer Address *</Label>
              <textarea
                rows={2}
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                placeholder="Full customer delivery / billing address"
                required
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
            <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isPending}
              className="bg-[#0D9488] hover:bg-[#0F766E] text-white"
            >
              {isPending ? 'Saving...' : initialEntry ? 'Save Changes' : 'Submit Sale'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

function EmployeeSalesView({ salesSettings, isCompanyRole = false }) {
  const { data, isLoading, isError, error } = useGetMySales();
  const createMutation = useCreateSalesEntry();
  const updateMutation = useUpdateSalesEntry();

  const [selectedDay, setSelectedDay] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);

  const daysInMonth = data?.daysInMonth || 30;
  const year = data?.year || new Date().getFullYear();
  const month = data?.month || new Date().getMonth() + 1;
  const todayDate = data?.todayDate || new Date().toISOString().slice(0, 10);
  const allowEdit = isCompanyRole || (data?.allowEmployeeEdit ?? salesSettings?.allowEmployeeEdit ?? true);

  const dayTotalsMap = useMemo(() => {
    const map = new Map();
    for (const group of data?.groupedByDate || []) {
      const groupDate = group.date || group.salesDate;
      if (!groupDate) continue;
      map.set(groupDate, {
        count: group.totalEntries,
        qty: group.totalProducts,
        entries: group.entries || [],
      });
    }
    return map;
  }, [data]);

  const pad2 = (n) => String(n).padStart(2, '0');
  const filteredGroups = useMemo(() => {
    const groups = data?.groupedByDate || [];
    if (!selectedDay) return groups;
    const target = `${year}-${pad2(month)}-${pad2(selectedDay)}`;
    return groups.filter((g) => (g.date || g.salesDate) === target);
  }, [data, selectedDay, year, month]);

  const handleSave = async (payload) => {
    try {
      if (editingEntry?._id) {
        await updateMutation.mutateAsync({ id: editingEntry._id, ...payload });
        toast.success('Sales entry updated');
      } else {
        await createMutation.mutateAsync({
          ...payload,
          idempotencyKey: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        });
        toast.success('Sales entry recorded');
      }
      setModalOpen(false);
      setEditingEntry(null);
    } catch (err) {
      toast.error(err.message || 'Failed to save sales entry');
    }
  };

  if (isLoading) {
    return (
      <div className="p-8 text-center text-sm text-muted-foreground">
        Loading your current month sales...
      </div>
    );
  }

  if (isError) {
    return (
      <Card className="border-destructive/30 bg-destructive/5">
        <CardContent className="p-6 text-sm text-destructive">
          {error?.message || 'Unable to load sales data.'}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#0D9488]/10 text-[#0D9488] flex items-center justify-center border border-[#0D9488]/20">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-foreground">
              My Sales — {data?.monthName} {year}
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Daily & current-month product sales tracker.
            </p>
          </div>
        </div>
        <Button
          onClick={() => {
            setEditingEntry(null);
            setModalOpen(true);
          }}
          className="bg-[#0D9488] hover:bg-[#0F766E] text-white rounded-xl gap-2"
        >
          <Plus className="w-4 h-4" />
          Add Sales Entry
        </Button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="rounded-2xl border-border">
          <CardContent className="p-5 flex items-center gap-4">
            <div className="p-3 rounded-xl bg-[#0D9488]/10 text-[#0D9488]">
              <CalendarIcon className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">Current Month</p>
              <p className="text-lg font-bold text-foreground">
                {data?.monthName} {year}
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
              <p className="text-xs text-muted-foreground font-medium">Sales Entries</p>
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

      {/* Current Month Calendar Strip */}
      <Card className="rounded-2xl border-border">
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <CardTitle className="text-sm font-bold flex items-center gap-2">
            <CalendarIcon className="w-4 h-4 text-[#0D9488]" />
            <span>
              {data?.monthName} {year} Calendar (Days 1–{daysInMonth})
            </span>
          </CardTitle>
          {selectedDay && (
            <Button variant="ghost" size="sm" onClick={() => setSelectedDay(null)} className="text-xs h-7">
              Show All Days
            </Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-11 lg:grid-cols-16 gap-1.5">
            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
              const iso = `${year}-${pad2(month)}-${pad2(day)}`;
              const dayInfo = dayTotalsMap.get(iso);
              const isToday = iso === todayDate;
              const isSelected = selectedDay === day;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => setSelectedDay(isSelected ? null : day)}
                  className={`flex flex-col items-center justify-center rounded-xl p-2 border text-xs transition-all ${
                    isSelected
                      ? 'bg-[#0D9488] text-white border-[#0D9488] shadow-sm'
                      : isToday
                        ? 'border-[#0D9488] bg-[#0D9488]/10 text-[#0D9488] font-bold'
                        : dayInfo
                          ? 'border-emerald-500/40 bg-emerald-500/5 text-foreground hover:border-[#0D9488]/50'
                          : 'border-border bg-secondary/20 text-muted-foreground hover:bg-secondary/50'
                  }`}
                >
                  <span className="font-semibold">{day}</span>
                  <span className={`text-[10px] ${isSelected ? 'text-white/90' : 'text-emerald-600 dark:text-emerald-400'}`}>
                    {dayInfo ? `${dayInfo.qty}` : '·'}
                  </span>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Date-grouped Sales Entries */}
      {filteredGroups.length === 0 ? (
        <Card className="rounded-2xl border-border">
          <CardContent className="p-10 text-center space-y-3">
            <Package className="w-10 h-10 mx-auto text-muted-foreground/50" />
            <p className="text-sm font-medium text-muted-foreground">
              {selectedDay
                ? `No sales recorded on ${year}-${pad2(month)}-${pad2(selectedDay)}.`
                : `No sales recorded yet for ${data?.monthName} ${year}.`}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setEditingEntry(null);
                setModalOpen(true);
              }}
            >
              Record Your First Sale
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredGroups.map((group) => {
            const groupDate = group.date || group.salesDate;
            return (
            <Card key={groupDate} className="rounded-2xl border-border overflow-hidden">
              <div className="px-5 py-3 bg-secondary/40 border-b border-border flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CalendarIcon className="w-4 h-4 text-[#0D9488]" />
                  <span className="text-sm font-bold text-foreground">{groupDate}</span>
                  {groupDate === todayDate && (
                    <Badge className="bg-[#0D9488]/15 text-[#0D9488] border-[#0D9488]/30 text-[10px]">
                      Today
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-3 text-xs font-semibold text-muted-foreground">
                  <span>{group.totalEntries} {group.totalEntries === 1 ? 'entry' : 'entries'}</span>
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {group.totalProducts} products sold
                  </span>
                  <span className="text-teal-700 dark:text-teal-300">
                    ₹{Number(group.totalPrice || 0).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
              <CardContent className="divide-y divide-border p-0">
                {(group.entries || []).map((entry) => (
                  <div key={entry._id} className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-foreground">{entry.productName}</span>
                        <Badge variant="outline" className="text-[11px]">
                          {entry.configuration}
                        </Badge>
                        <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[11px]">
                          Qty: {entry.quantity}
                        </Badge>
                        <Badge className="bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30 text-[11px]">
                          ₹{Number(entry.price || 0).toLocaleString('en-IN')}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <User className="w-3.5 h-3.5" />
                          {entry.customerName}
                        </span>
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {entry.customerAddress}
                        </span>
                      </div>
                    </div>
                    {allowEdit && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="rounded-xl gap-1.5 shrink-0 self-start sm:self-center"
                        onClick={() => {
                          setEditingEntry(entry);
                          setModalOpen(true);
                        }}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </Button>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <SalesFormModal
          key={editingEntry?._id || 'new'}
          open={modalOpen}
          onClose={() => {
            setModalOpen(false);
            setEditingEntry(null);
          }}
          initialEntry={editingEntry}
          defaultDate={
            selectedDay
              ? `${year}-${pad2(month)}-${pad2(selectedDay)}`
              : todayDate
          }
          onSubmit={handleSave}
          isPending={createMutation.isPending || updateMutation.isPending}
        />
      )}
    </div>
  );
}

function CompanySalesView() {
  const [search, setSearch] = useState('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(null);

  const { data: listData, isLoading: listLoading, isError, error } = useGetCompanySalesEmployees();
  const { data: detailData, isLoading: detailLoading } = useGetCompanyEmployeeSales(
    selectedEmployeeId,
    {},
    { enabled: Boolean(selectedEmployeeId) }
  );

  const filteredEmployees = useMemo(() => {
    const rows = listData?.employees || [];
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (e) =>
        (e.employeeName || '').toLowerCase().includes(q) ||
        (e.employeeId || '').toLowerCase().includes(q) ||
        (e.department || '').toLowerCase().includes(q)
    );
  }, [listData, search]);

  if (selectedEmployeeId) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSelectedEmployeeId(null)}
            className="rounded-xl gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Employees
          </Button>
          <div>
            <h2 className="text-xl font-bold text-foreground">
              {detailData?.employee?.name || selectedEmployeeId}
            </h2>
            <p className="text-xs text-muted-foreground">
              {detailData?.employee?.employeeId} • {detailData?.monthName} {detailData?.year}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Card className="rounded-2xl border-border">
            <CardContent className="p-5">
              <p className="text-xs text-muted-foreground font-medium">Total Sales Entries</p>
              <p className="text-2xl font-bold text-foreground mt-1">
                {detailData?.summary?.totalEntries ?? 0}
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border-border">
            <CardContent className="p-5">
              <p className="text-xs text-muted-foreground font-medium">Total Products Sold</p>
              <p className="text-2xl font-bold text-[#0D9488] mt-1">
                {detailData?.summary?.totalProducts ?? 0}
              </p>
            </CardContent>
          </Card>
        </div>

        {detailLoading ? (
          <div className="p-8 text-center text-sm text-muted-foreground">Loading employee sales...</div>
        ) : (detailData?.groupedByDate || []).length === 0 ? (
          <Card className="rounded-2xl border-border">
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              No sales recorded by this employee in {detailData?.monthName} {detailData?.year}.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {detailData.groupedByDate.map((group) => {
              const groupDate = group.date || group.salesDate;
              return (
              <Card key={groupDate} className="rounded-2xl border-border overflow-hidden">
                <div className="px-5 py-3 bg-secondary/40 border-b border-border flex items-center justify-between">
                  <span className="text-sm font-bold text-foreground">{groupDate}</span>
                  <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    {group.totalEntries} entries • {group.totalProducts} products • ₹{Number(group.totalPrice || 0).toLocaleString('en-IN')}
                  </span>
                </div>
                <CardContent className="divide-y divide-border p-0">
                  {(group.entries || []).map((entry) => (
                    <div key={entry._id} className="p-4 sm:px-5 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-foreground">{entry.productName}</span>
                        <Badge variant="outline" className="text-[11px]">{entry.configuration}</Badge>
                        <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[11px]">
                          Qty: {entry.quantity}
                        </Badge>
                        <Badge className="bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30 text-[11px]">
                          ₹{Number(entry.price || 0).toLocaleString('en-IN')}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <User className="w-3.5 h-3.5" />
                          {entry.customerName}
                        </span>
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {entry.customerAddress}
                        </span>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (listLoading) {
    return <div className="p-8 text-center text-sm text-muted-foreground">Loading company sales...</div>;
  }

  if (isError) {
    return (
      <Card className="border-destructive/30 bg-destructive/5">
        <CardContent className="p-6 text-sm text-destructive">
          {error?.message || 'Unable to load company sales.'}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#0D9488]/10 text-[#0D9488] flex items-center justify-center border border-[#0D9488]/20">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-foreground">
              Company Sales — {listData?.monthName} {listData?.year}
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Current month employee sales performance. For historical reports & Excel export, visit Report → Sales Report.
            </p>
          </div>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="rounded-2xl border-border">
          <CardContent className="p-5 flex items-center gap-4">
            <div className="p-3 rounded-xl bg-[#0D9488]/10 text-[#0D9488]">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">Employees</p>
              <p className="text-2xl font-bold text-foreground">
                {listData?.summary?.totalEmployees ?? 0}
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
                {listData?.summary?.totalEntries ?? 0}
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
                {listData?.summary?.totalProducts ?? 0}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Employee Search & List */}
      <Card className="rounded-2xl border-border">
        <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <CardTitle className="text-base font-bold">Employee Sales Breakdown</CardTitle>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee..."
              className="pl-9 h-9 rounded-xl"
            />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {filteredEmployees.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              No matching employees found.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {filteredEmployees.map((emp) => (
                <button
                  key={emp.employeeId}
                  type="button"
                  onClick={() => setSelectedEmployeeId(emp.employeeId)}
                  className="w-full text-left px-5 py-4 hover:bg-secondary/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-semibold text-sm text-foreground">{emp.employeeName}</div>
                    <div className="text-xs text-muted-foreground">
                      {emp.employeeId}
                      {emp.department ? ` • ${emp.department}` : ''}
                      {emp.lastSalesDate ? ` • Last Sale: ${emp.lastSalesDate}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge variant="outline" className="text-xs">
                      {emp.totalEntries} {emp.totalEntries === 1 ? 'entry' : 'entries'}
                    </Badge>
                    <Badge className="bg-[#0D9488]/15 text-[#0D9488] border-[#0D9488]/30 text-xs">
                      {emp.totalProducts} products
                    </Badge>
                    <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-xs">
                      ₹{Number(emp.totalPrice || 0).toLocaleString('en-IN')}
                    </Badge>
                  </div>
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function SalesModule({ userProfile }) {
  const { data: salesSettings, isLoading } = useGetSalesSettings();
  const [companyTab, setCompanyTab] = useState('company');
  const isCompanyRole =
    hasUserRole(userProfile, 'owner') ||
    hasUserRole(userProfile, 'admin') ||
    hasUserRole(userProfile, 'param');

  if (isLoading) {
    return <div className="p-8 text-center text-sm text-muted-foreground">Loading Sales module...</div>;
  }

  if (salesSettings && salesSettings.enabled === false) {
    return (
      <Card className="rounded-2xl border-border">
        <CardContent className="p-10 text-center space-y-2">
          <TrendingUp className="w-10 h-10 mx-auto text-muted-foreground/50" />
          <h3 className="text-base font-bold text-foreground">Sales Module Disabled</h3>
          <p className="text-sm text-muted-foreground">
            {isCompanyRole
              ? 'Enable the Sales Module in Company Settings to start tracking employee sales.'
              : 'Your company has not enabled the Sales module.'}
          </p>
        </CardContent>
      </Card>
    );
  }

  if (!isCompanyRole) {
    return <EmployeeSalesView salesSettings={salesSettings} />;
  }

  return (
    <div className="space-y-6">
      <div className="inline-flex rounded-xl border border-border bg-secondary/40 p-1 gap-1">
        <button
          type="button"
          onClick={() => setCompanyTab('company')}
          className={`px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
            companyTab === 'company'
              ? 'bg-[#0D9488] text-white shadow-xs'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          Company Sales
        </button>
        <button
          type="button"
          onClick={() => setCompanyTab('my-sales')}
          className={`px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
            companyTab === 'my-sales'
              ? 'bg-[#0D9488] text-white shadow-xs'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          My Sales &amp; Calendar
        </button>
      </div>

      {companyTab === 'company' ? (
        <CompanySalesView />
      ) : (
        <EmployeeSalesView salesSettings={salesSettings} isCompanyRole={true} />
      )}
    </div>
  );
}
