import { useMemo, useState } from 'react';
import {
  FileText,
  Plus,
  Pencil,
  CheckCircle2,
  Archive,
  Send,
  Calendar,
  Tag,
  ShieldCheck,
  History,
  Trash2,
  Printer,
  Clock,
  BookOpen,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
} from '@/components/ui/dialog';
import {
  useGetCompanyPolicies,
  useGetPublishedPolicies,
  useGetEmployeePolicyStatus,
  useCreateCompanyPolicy,
  useUpdateCompanyPolicy,
  usePublishCompanyPolicy,
  useDeleteCompanyPolicy,
} from '../../hooks/useQueries';

const DEFAULT_CATEGORIES = [
  'Code of Conduct',
  'Attendance & Punctuality',
  'Leave & Holiday',
  'Remote Work',
  'IT & Data Security',
  'HR & Workplace',
  'Payroll & Expenses',
  'General Compliance',
];

function emptySection() {
  return { heading: '', body: '', bulletsText: '' };
}

function normalizeSectionsForForm(policy) {
  if (Array.isArray(policy?.sections) && policy.sections.length > 0) {
    return policy.sections.map((s) => ({
      heading: s.heading || '',
      body: s.body || '',
      bulletsText: Array.isArray(s.bullets) ? s.bullets.join('\n') : '',
    }));
  }
  if (policy?.content) {
    return [{ heading: 'Overview', body: policy.content, bulletsText: '' }];
  }
  return [emptySection()];
}

function buildPayloadFromForm(form) {
  const sections = (form.sections || [])
    .map((s) => ({
      heading: (s.heading || '').trim(),
      body: (s.body || '').trim(),
      bullets: (s.bulletsText || '')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
    }))
    .filter((s) => s.heading || s.body || s.bullets.length > 0);

  const compiledContent = sections
    .map((s, idx) => {
      const parts = [];
      if (s.heading) parts.push(`${idx + 1}. ${s.heading}`);
      if (s.body) parts.push(s.body);
      if (s.bullets.length) parts.push(s.bullets.map((b) => `• ${b}`).join('\n'));
      return parts.join('\n');
    })
    .join('\n\n');

  const category =
    form.category === '__custom__'
      ? (form.customCategory || '').trim() || 'general'
      : form.category;

  return {
    policyTitle: form.title.trim(),
    policyCategory: category,
    versionLabel: (form.versionLabel || '').trim() || undefined,
    effectiveDate: form.effectiveDate || undefined,
    requiresAcceptance: Boolean(form.requiresAcceptance),
    sections,
    policyContent: compiledContent || form.content?.trim() || form.title.trim(),
  };
}

function PolicyFormalDocument({ policy, acceptedInfo }) {
  const sections = Array.isArray(policy?.sections) ? policy.sections : [];
  const category = policy.policyCategory || policy.category || 'general';
  const content = policy.policyContent || policy.content || '';
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/70">
        <div className="flex flex-wrap items-center gap-1.5">
          {category && (
            <Badge
              variant="outline"
              className="text-[10px] bg-[#0D9488]/10 text-[#0D9488] border-[#0D9488]/30 gap-1"
            >
              <Tag className="w-2.5 h-2.5" />
              {category}
            </Badge>
          )}
          <Badge variant="outline" className="text-[10px]">
            Version {policy.versionLabel || policy.version || 1}
          </Badge>
          {policy.effectiveDate && (
            <Badge variant="outline" className="text-[10px] gap-1 text-muted-foreground">
              <Calendar className="w-2.5 h-2.5" />
              Effective: {String(policy.effectiveDate).slice(0, 10)}
            </Badge>
          )}
        </div>
        {acceptedInfo && (
          <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[10px] gap-1">
            <CheckCircle2 className="w-3 h-3" />
            Accepted v{acceptedInfo.policyVersion || policy.version || 1}
            {acceptedInfo.acceptedAt
              ? ` · ${new Date(acceptedInfo.acceptedAt).toLocaleDateString()}`
              : ''}
          </Badge>
        )}
      </div>

      {sections.length > 0 ? (
        <div className="space-y-4">
          {sections.map((sec, idx) => (
            <div key={idx} className="space-y-1.5">
              {sec.heading && (
                <h4 className="text-sm font-bold text-foreground">
                  {idx + 1}. {sec.heading}
                </h4>
              )}
              {sec.body && (
                <p className="text-xs sm:text-sm text-muted-foreground whitespace-pre-wrap leading-relaxed">
                  {sec.body}
                </p>
              )}
              {Array.isArray(sec.bullets) && sec.bullets.length > 0 && (
                <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm text-muted-foreground">
                  {sec.bullets.map((b, bIdx) => (
                    <li key={bIdx}>{b}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="text-xs sm:text-sm text-muted-foreground whitespace-pre-wrap leading-relaxed">
          {content}
        </div>
      )}
    </div>
  );
}

export default function CompanyPolicyModule({ isManager = false, companyName = 'Company' }) {
  const { data: manageData, isLoading: loadingAll } = useGetCompanyPolicies(isManager);
  const { data: pubData, isLoading: loadingPub } = useGetPublishedPolicies(!isManager);
  const { data: employeeStatus } = useGetEmployeePolicyStatus();

  const createMutation = useCreateCompanyPolicy();
  const updateMutation = useUpdateCompanyPolicy();
  const publishMutation = usePublishCompanyPolicy();
  const deleteMutation = useDeleteCompanyPolicy();

  const [statusFilter, setStatusFilter] = useState('all');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPolicy, setEditingPolicy] = useState(null);
  const [viewerPolicy, setViewerPolicy] = useState(null);
  const [historyPolicy, setHistoryPolicy] = useState(null);

  const [form, setForm] = useState({
    title: '',
    category: DEFAULT_CATEGORIES[0],
    customCategory: '',
    versionLabel: '1.0',
    effectiveDate: new Date().toISOString().slice(0, 10),
    requiresAcceptance: true,
    sections: [emptySection()],
    content: '',
  });

  const policies = useMemo(() => {
    const raw = isManager ? manageData : pubData;
    if (Array.isArray(raw)) return raw;
    if (Array.isArray(raw?.policies)) return raw.policies;
    return [];
  }, [isManager, manageData, pubData]);
  const isLoading = isManager ? loadingAll : loadingPub;

  const filteredPolicies = useMemo(() => {
    if (!isManager || statusFilter === 'all') return policies;
    return policies.filter((p) => (p.status || 'draft') === statusFilter);
  }, [policies, isManager, statusFilter]);

  const acceptedMap = useMemo(() => {
    const map = new Map();
    (employeeStatus?.acceptedPolicies || []).forEach((a) => {
      if (a.policyId) map.set(String(a.policyId), a);
    });
    return map;
  }, [employeeStatus?.acceptedPolicies]);

  const openCreateModal = () => {
    setEditingPolicy(null);
    setForm({
      title: '',
      category: DEFAULT_CATEGORIES[0],
      customCategory: '',
      versionLabel: '1.0',
      effectiveDate: new Date().toISOString().slice(0, 10),
      requiresAcceptance: true,
      sections: [emptySection()],
      content: '',
    });
    setEditorOpen(true);
  };

  const openEditModal = (policy) => {
    const existingCat = policy.policyCategory || policy.category || DEFAULT_CATEGORIES[0];
    const isPreset = DEFAULT_CATEGORIES.includes(existingCat);
    const nextVersionNum = Number(policy.version || 1) + (policy.status === 'published' ? 1 : 0);
    setEditingPolicy(policy);
    setForm({
      title: policy.policyTitle || policy.title || '',
      category: isPreset ? existingCat : '__custom__',
      customCategory: isPreset ? '' : existingCat,
      versionLabel:
        policy.status === 'published'
          ? `${nextVersionNum}.0`
          : policy.versionLabel || `${policy.version || 1}.0`,
      effectiveDate: policy.effectiveDate
        ? String(policy.effectiveDate).slice(0, 10)
        : new Date().toISOString().slice(0, 10),
      requiresAcceptance: policy.requiresAcceptance !== false,
      sections: normalizeSectionsForForm({
        ...policy,
        content: policy.policyContent || policy.content,
      }),
      content: policy.policyContent || policy.content || '',
    });
    setEditorOpen(true);
  };

  const handleSave = async (publishAfterSave = false) => {
    if (!form.title.trim()) {
      toast.error('Policy title is required');
      return;
    }
    const payload = buildPayloadFromForm(form);
    if (!payload.policyContent && (!payload.sections || payload.sections.length === 0)) {
      toast.error('Add at least one policy section or content block');
      return;
    }

    try {
      let savedResp;
      if (editingPolicy?.policyId || editingPolicy?._id) {
        savedResp = await updateMutation.mutateAsync({
          policyId: editingPolicy.policyId || editingPolicy._id,
          ...payload,
          publish: publishAfterSave,
        });
      } else {
        savedResp = await createMutation.mutateAsync({
          ...payload,
          status: publishAfterSave ? 'published' : 'draft',
        });
      }

      const savedPolicy = savedResp?.policy || savedResp;
      if (publishAfterSave && savedPolicy?.policyId && savedPolicy.status !== 'published') {
        await publishMutation.mutateAsync({ policyId: savedPolicy.policyId, bumpVersion: false });
      }

      toast.success(
        publishAfterSave
          ? 'Policy published! Employees will be prompted to accept the latest version.'
          : editingPolicy
          ? 'Policy draft updated.'
          : 'Policy draft created.'
      );
      setEditorOpen(false);
      setEditingPolicy(null);
    } catch (err) {
      toast.error(err.message || 'Failed to save policy');
    }
  };

  const handlePublish = async (policy) => {
    try {
      await publishMutation.mutateAsync({
        policyId: policy.policyId || policy._id,
        bumpVersion: policy.status === 'published',
      });
      toast.success(`"${policy.policyTitle || policy.title}" published. Employees must accept this version.`);
    } catch (err) {
      toast.error(err.message || 'Failed to publish policy');
    }
  };

  const handleArchive = async (policy) => {
    try {
      await updateMutation.mutateAsync({
        policyId: policy.policyId || policy._id,
        status: 'archived',
      });
      toast.success(`"${policy.policyTitle || policy.title}" archived.`);
    } catch (err) {
      toast.error(err.message || 'Failed to archive policy');
    }
  };

  const handleDelete = async (policy) => {
    const label = policy.policyTitle || policy.title || 'this policy';
    if (!window.confirm(`Delete "${label}"? Employees will be required to re-agree to remaining active policies.`)) {
      return;
    }
    try {
      await deleteMutation.mutateAsync(policy.policyId || policy._id);
      toast.success(`"${label}" deleted.`);
    } catch (err) {
      toast.error(err.message || 'Failed to delete policy');
    }
  };

  const handlePrintPolicy = (policy) => {
    const win = window.open('', '_blank', 'width=820,height=900');
    if (!win) return;
    const sectionsHtml = (policy.sections?.length
      ? policy.sections
          .map(
            (s, i) => `
          <div style="margin-bottom:16px;">
            ${s.heading ? `<h3 style="margin:0 0 6px;font-size:15px;">${i + 1}. ${s.heading}</h3>` : ''}
            ${s.body ? `<p style="margin:0 0 6px;font-size:13px;line-height:1.6;white-space:pre-wrap;">${s.body}</p>` : ''}
            ${
              s.bullets?.length
                ? `<ul style="margin:4px 0 0 18px;font-size:13px;line-height:1.6;">${s.bullets
                    .map((b) => `<li>${b}</li>`)
                    .join('')}</ul>`
                : ''
            }
          </div>`
          )
          .join('')
      : `<p style="font-size:13px;line-height:1.6;white-space:pre-wrap;">${policy.content || ''}</p>`);

    win.document.write(`
      <html>
        <head><title>${policy.title} — ${companyName}</title></head>
        <body style="font-family:Arial,sans-serif;padding:36px;color:#172B3A;">
          <div style="border-bottom:2px solid #0D9488;padding-bottom:12px;margin-bottom:20px;">
            <div style="font-size:12px;color:#0D9488;font-weight:700;text-transform:uppercase;">${companyName} · Official Policy Document</div>
            <h1 style="margin:6px 0 4px;font-size:22px;">${policy.title}</h1>
            <div style="font-size:12px;color:#64748B;">
              Category: ${policy.category || 'General'} · Version: ${policy.versionLabel || policy.version || 1}
              ${policy.effectiveDate ? ` · Effective: ${String(policy.effectiveDate).slice(0, 10)}` : ''}
            </div>
          </div>
          ${sectionsHtml}
        </body>
      </html>
    `);
    win.document.close();
    win.print();
  };

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[#0D9488]" />
            <span>Company Policy Manual</span>
          </h3>
          <p className="text-xs text-muted-foreground">
            {isManager
              ? 'Author structured versioned policies. Publishing a new or updated policy requires mandatory employee acceptance.'
              : 'Read official published company policies and verify your accepted policy versions.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isManager && (
            <>
              <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-xl border border-border">
                {['all', 'published', 'draft', 'archived'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold capitalize transition-all ${
                      statusFilter === st
                        ? 'bg-[#0D9488] text-white'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
              <Button
                size="sm"
                onClick={openCreateModal}
                className="bg-[#0D9488] hover:bg-[#0B7A70] text-white font-semibold rounded-xl h-9 px-4 gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Create Policy</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Policies Grid */}
      {isLoading ? (
        <Card className="rounded-2xl border-border">
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            Loading company policies...
          </CardContent>
        </Card>
      ) : filteredPolicies.length === 0 ? (
        <Card className="rounded-2xl border-border">
          <CardContent className="py-12 text-center text-muted-foreground">
            <FileText className="mx-auto h-10 w-10 mb-3 text-[#0D9488]/40" />
            <p className="text-sm font-medium">No policies found in this view.</p>
            {isManager && (
              <p className="text-xs mt-1">
                Click &ldquo;Create Policy&rdquo; to publish a structured compliance policy for your team.
              </p>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredPolicies.map((policy) => {
            const pid = policy.policyId || policy._id;
            const pTitle = policy.policyTitle || policy.title || 'Company Policy';
            const pCategory = policy.policyCategory || policy.category || 'General Compliance';
            const acceptedInfo = acceptedMap.get(String(pid));
            const statusColor =
              policy.status === 'published'
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                : policy.status === 'archived'
                ? 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/30'
                : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30';

            return (
              <Card
                key={pid}
                className="rounded-2xl border-border bg-card overflow-hidden hover:border-[#0D9488]/40 transition-colors"
              >
                <CardHeader className="px-5 py-4 border-b border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-base font-bold text-foreground">
                        {pTitle}
                      </CardTitle>
                      <Badge variant="outline" className={`text-[10px] uppercase ${statusColor}`}>
                        {policy.status || 'draft'}
                      </Badge>
                      <Badge variant="outline" className="text-[10px]">
                        v{policy.versionLabel || policy.version || 1}
                      </Badge>
                      {policy.requiresAcceptance !== false && (
                        <Badge
                          variant="outline"
                          className="text-[10px] bg-[#0D9488]/10 text-[#0D9488] border-[#0D9488]/30 gap-1"
                        >
                          <ShieldCheck className="w-2.5 h-2.5" />
                          Mandatory
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span>{pCategory}</span>
                      {policy.effectiveDate && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          Effective {String(policy.effectiveDate).slice(0, 10)}
                        </span>
                      )}
                      {policy.sections?.length > 0 && (
                        <span>{policy.sections.length} structured sections</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setViewerPolicy(policy)}
                      className="rounded-xl text-xs h-8 gap-1"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Read</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handlePrintPolicy(policy)}
                      className="rounded-xl text-xs h-8 gap-1"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print / PDF</span>
                    </Button>

                    {isManager && (
                      <>
                        {policy.previousVersions?.length > 0 && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setHistoryPolicy(policy)}
                            className="rounded-xl text-xs h-8 gap-1"
                          >
                            <History className="w-3.5 h-3.5" />
                            <span>History ({policy.previousVersions.length})</span>
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openEditModal(policy)}
                          className="rounded-xl text-xs h-8 gap-1"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </Button>
                        {policy.status !== 'published' && (
                          <Button
                            size="sm"
                            onClick={() => handlePublish(policy)}
                            disabled={publishMutation.isPending}
                            className="rounded-xl text-xs h-8 bg-[#0D9488] hover:bg-[#0B7A70] text-white gap-1"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Publish</span>
                          </Button>
                        )}
                        {policy.status !== 'archived' && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleArchive(policy)}
                            className="rounded-xl text-xs h-8 text-muted-foreground gap-1"
                          >
                            <Archive className="w-3.5 h-3.5" />
                            <span>Archive</span>
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={deleteMutation.isPending}
                          onClick={() => handleDelete(policy)}
                          className="rounded-xl text-xs h-8 text-rose-600 border-rose-500/30 hover:bg-rose-500/10 gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </Button>
                      </>
                    )}

                    {!isManager && (
                      acceptedInfo ? (
                        <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[11px] gap-1 py-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Accepted
                        </Badge>
                      ) : (
                        <Badge className="bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[11px] gap-1 py-1">
                          <Clock className="w-3.5 h-3.5" />
                          Pending Review
                        </Badge>
                      )
                    )}
                  </div>
                </CardHeader>

                <CardContent className="p-5">
                  <PolicyFormalDocument policy={policy} acceptedInfo={acceptedInfo} />
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Structured Policy Editor Modal */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="w-[95vw] max-w-3xl max-h-[92vh] overflow-y-auto rounded-3xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">
              {editingPolicy ? `Edit Policy: ${editingPolicy.title}` : 'Create New Company Policy'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {editingPolicy?.status === 'published'
                ? 'Updating a published policy creates a new version and requires employees to re-accept.'
                : 'Structure your policy using numbered sections and bullet points.'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Policy Title *</Label>
                <Input
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. Attendance & Workplace Conduct Policy"
                  className="rounded-xl"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Category</Label>
                <select
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  className="w-full h-10 rounded-xl border border-input bg-background px-3 text-sm"
                >
                  {DEFAULT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  <option value="__custom__">Custom Category...</option>
                </select>
              </div>
            </div>

            {form.category === '__custom__' && (
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Custom Category Name *</Label>
                <Input
                  value={form.customCategory}
                  onChange={(e) => setForm((f) => ({ ...f, customCategory: e.target.value }))}
                  placeholder="Enter custom category"
                  className="rounded-xl"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Version Label</Label>
                <Input
                  value={form.versionLabel}
                  onChange={(e) => setForm((f) => ({ ...f, versionLabel: e.target.value }))}
                  placeholder="e.g. 1.0, 2.0"
                  className="rounded-xl"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Effective Date</Label>
                <Input
                  type="date"
                  value={form.effectiveDate}
                  onChange={(e) => setForm((f) => ({ ...f, effectiveDate: e.target.value }))}
                  className="rounded-xl"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 p-3 rounded-xl bg-muted/40 border border-border cursor-pointer select-none">
              <input
                type="checkbox"
                checked={form.requiresAcceptance}
                onChange={(e) =>
                  setForm((f) => ({ ...f, requiresAcceptance: e.target.checked }))
                }
                className="h-4 w-4 rounded border-[#0D9488] accent-[#0D9488] cursor-pointer shrink-0"
              />
              <span className="text-xs font-medium">
                Require mandatory employee reading &amp; acceptance before workspace access
              </span>
            </label>

            {/* Structured Sections */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Policy Sections
                </Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setForm((f) => ({ ...f, sections: [...f.sections, emptySection()] }))
                  }
                  className="rounded-xl text-xs h-8 gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Section
                </Button>
              </div>

              {form.sections.map((sec, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-2xl border border-border bg-muted/20 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0D9488]">Section {idx + 1}</span>
                    {form.sections.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            sections: f.sections.filter((_, i) => i !== idx),
                          }))
                        }
                        className="h-7 px-2 text-rose-600 hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>

                  <Input
                    value={sec.heading}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((f) => ({
                        ...f,
                        sections: f.sections.map((s, i) => (i === idx ? { ...s, heading: val } : s)),
                      }));
                    }}
                    placeholder="Section heading (e.g. Working Hours & Punctuality)"
                    className="rounded-xl bg-background"
                  />

                  <Textarea
                    value={sec.body}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((f) => ({
                        ...f,
                        sections: f.sections.map((s, i) => (i === idx ? { ...s, body: val } : s)),
                      }));
                    }}
                    placeholder="Section body paragraphs..."
                    rows={3}
                    className="rounded-xl bg-background text-xs"
                  />

                  <Textarea
                    value={sec.bulletsText}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((f) => ({
                        ...f,
                        sections: f.sections.map((s, i) =>
                          i === idx ? { ...s, bulletsText: val } : s
                        ),
                      }));
                    }}
                    placeholder="Bullet points (one per line, optional)"
                    rows={2}
                    className="rounded-xl bg-background text-xs"
                  />
                </div>
              ))}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-border">
              <Button variant="ghost" onClick={() => setEditorOpen(false)} className="rounded-xl">
                <X className="w-4 h-4 mr-1" /> Cancel
              </Button>
              <Button
                variant="outline"
                disabled={createMutation.isPending || updateMutation.isPending}
                onClick={() => handleSave(false)}
                className="rounded-xl"
              >
                Save Draft
              </Button>
              <Button
                disabled={
                  createMutation.isPending || updateMutation.isPending || publishMutation.isPending
                }
                onClick={() => handleSave(true)}
                className="rounded-xl bg-[#0D9488] hover:bg-[#0B7A70] text-white gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                Save &amp; Publish
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Formal Reader Modal */}
      <Dialog open={Boolean(viewerPolicy)} onOpenChange={() => setViewerPolicy(null)}>
        <DialogContent className="w-[95vw] max-w-2xl max-h-[88vh] overflow-y-auto rounded-3xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">{viewerPolicy?.title}</DialogTitle>
            <DialogDescription className="text-xs">
              {companyName} · Official Company Policy
            </DialogDescription>
          </DialogHeader>
          {viewerPolicy && (
            <PolicyFormalDocument
              policy={viewerPolicy}
              acceptedInfo={acceptedMap.get(String(viewerPolicy.policyId || viewerPolicy._id))}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Version History Modal */}
      <Dialog open={Boolean(historyPolicy)} onOpenChange={() => setHistoryPolicy(null)}>
        <DialogContent className="w-[95vw] max-w-xl max-h-[85vh] overflow-y-auto rounded-3xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <History className="w-4 h-4 text-[#0D9488]" />
              Version History: {historyPolicy?.title}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Current version: v{historyPolicy?.versionLabel || historyPolicy?.version || 1}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 pt-2">
            {(historyPolicy?.previousVersions || []).map((prev, idx) => (
              <div key={idx} className="p-3.5 rounded-2xl border border-border bg-muted/30 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>Version {prev.version}</span>
                  <span className="text-muted-foreground">
                    {prev.updatedAt ? new Date(prev.updatedAt).toLocaleString() : ''}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground whitespace-pre-wrap">{prev.content}</p>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
