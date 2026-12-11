import { useState, useMemo, useRef, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import {
  Search, Building2, Users, Phone, Video, MessageSquare, Megaphone,
  Paperclip, X, Send, Loader2, ShieldCheck, Mic, Square, Trash2, ChevronUp, ChevronDown
} from 'lucide-react';
import { toast } from 'sonner';
import {
  useGetSupportDirectory,
  useGetOrCreateCompanySupport,
  useBroadcastSupport,
} from '../../hooks/useQueries';
import { resolveMediaUrl } from '../../lib/backendConfig';
import { getSocket } from '../../hooks/useSocket';
import { stopMediaStream, parseMediaError } from '../../lib/mediaUtils';
import VideoRecordDialog from '../VideoRecordDialog';
import PrivateChatModule from './PrivateChatModule';

export default function SuperAdminSupportModule({ userProfile }) {
  const [search, setSearch] = useState('');
  const [showDirectory, setShowDirectory] = useState(true);
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [audienceMode, setAudienceMode] = useState('all'); // 'all' | 'selected'
  const [ownerOnly, setOwnerOnly] = useState(false);
  const [companyPickerSearch, setCompanyPickerSearch] = useState('');
  const [selectedCompanyIds, setSelectedCompanyIds] = useState([]);
  const [broadcastText, setBroadcastText] = useState('');
  const [broadcastAttachments, setBroadcastAttachments] = useState([]);
  const [videoRecOpen, setVideoRecOpen] = useState(false);

  // Voice recording state
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [voiceDuration, setVoiceDuration] = useState(0);
  const mediaRecorderRef = useRef(null);
  const voiceStreamRef = useRef(null);
  const voiceChunksRef = useRef([]);
  const voiceTimerRef = useRef(null);

  const { data: directoryData, isLoading, isError, error, refetch } = useGetSupportDirectory(search);
  const openCompanySupport = useGetOrCreateCompanySupport();
  const broadcastMutation = useBroadcastSupport();

  const companies = useMemo(
    () => (Array.isArray(directoryData?.companies) ? directoryData.companies : []),
    [directoryData]
  );

  const pickerCompanies = useMemo(() => {
    const q = companyPickerSearch.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter((c) =>
      c.companyName.toLowerCase().includes(q) ||
      (c.owner?.name || '').toLowerCase().includes(q)
    );
  }, [companies, companyPickerSearch]);

  const targetCompanies = useMemo(() => {
    if (audienceMode === 'all') return companies;
    return companies.filter((c) => selectedCompanyIds.includes(c.companyId));
  }, [audienceMode, companies, selectedCompanyIds]);

  const estimatedRecipients = useMemo(
    () => targetCompanies.reduce((sum, c) => sum + (ownerOnly ? (c.owner ? 1 : 0) : (c.employeeCount || 0)), 0),
    [targetCompanies, ownerOnly]
  );

  useEffect(() => {
    return () => {
      if (voiceTimerRef.current) clearInterval(voiceTimerRef.current);
      if (voiceStreamRef.current) stopMediaStream(voiceStreamRef.current);
    };
  }, []);

  const handleOpenOwnerChat = (comp) => {
    if (!comp.owner?.userId) {
      toast.error('No active owner account found for this company');
      return;
    }
    window.dispatchEvent(new CustomEvent('open-conversation', {
      detail: {
        conversationId: comp.ownerConversationId || undefined,
        recipientId: comp.owner.userId,
      },
    }));
  };

  const handleOpenCompanySupport = async (comp) => {
    try {
      const convo = await openCompanySupport.mutateAsync(comp.companyId);
      if (convo?._id) {
        window.dispatchEvent(new CustomEvent('open-conversation', {
          detail: { conversationId: convo._id },
        }));
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to open company support thread');
    }
  };

  const handleCallOwner = (comp, mediaType) => {
    if (!comp.owner?.userId) {
      toast.error('Owner account unavailable for calling');
      return;
    }
    window.dispatchEvent(new CustomEvent('start-direct-call', {
      detail: {
        recipientId: comp.owner.userId,
        recipientName: `${comp.owner.name} (${comp.companyName})`,
        mediaType,
      },
    }));
  };

  const handleCompanyGroupCall = async (comp, mediaType) => {
    const socket = getSocket();
    if (!socket) {
      toast.error('Real-time call server not connected');
      return;
    }
    try {
      const convo = await openCompanySupport.mutateAsync(comp.companyId);
      const meetingId = `mtg-sa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const title = `${comp.companyName} — REGEN-SUPPORT`;
      socket.emit('meeting:start', {
        meetingId,
        title,
        mediaType,
        companyId: comp.companyId,
        conversationId: convo?._id,
      });
      window.dispatchEvent(new CustomEvent('join-team-meeting', {
        detail: {
          meetingId,
          title,
          mediaType,
          hostName: 'REGEN-SUPPORT',
          isHost: true,
        },
      }));
    } catch (err) {
      toast.error(err?.message || 'Failed to start group call');
    }
  };

  const handleBroadcastFileSelect = async (e) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    for (const f of picked) {
      if (f.size > 20 * 1024 * 1024) {
        toast.error(`${f.name} exceeds 20MB limit`);
        continue;
      }
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(f);
      });
      setBroadcastAttachments((prev) => [
        ...prev,
        { name: f.name, type: f.type, size: f.size, data: dataUrl },
      ]);
    }
  };

  const startVoiceRecord = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceStreamRef.current = stream;
      voiceChunksRef.current = [];
      const mr = new MediaRecorder(stream);
      mediaRecorderRef.current = mr;
      mr.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) voiceChunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        const blob = new Blob(voiceChunksRef.current, { type: mr.mimeType || 'audio/webm' });
        stopMediaStream(stream);
        voiceStreamRef.current = null;
        if (blob.size > 0) {
          const dataUrl = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.readAsDataURL(blob);
          });
          setBroadcastAttachments((prev) => [
            ...prev,
            {
              name: `voice-${Date.now()}.webm`,
              type: blob.type || 'audio/webm',
              size: blob.size,
              data: dataUrl,
              isVoice: true,
              duration: voiceDuration,
            },
          ]);
        }
      };
      mr.start();
      setVoiceDuration(0);
      setIsRecordingVoice(true);
      voiceTimerRef.current = setInterval(() => setVoiceDuration((d) => d + 1), 1000);
    } catch (err) {
      toast.error(parseMediaError(err));
    }
  };

  const stopVoiceRecord = () => {
    if (voiceTimerRef.current) clearInterval(voiceTimerRef.current);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecordingVoice(false);
  };

  const handleSendRecordedVideo = (videoData) => {
    if (!videoData) return;
    setBroadcastAttachments((prev) => [
      ...prev,
      {
        name: videoData.name || `video-${Date.now()}.webm`,
        type: videoData.type || 'video/webm',
        size: videoData.size || 0,
        data: videoData.data || videoData.dataUrl,
      },
    ]);
    setVideoRecOpen(false);
  };

  const toggleCompanySelection = (cid) => {
    setSelectedCompanyIds((prev) =>
      prev.includes(cid) ? prev.filter((id) => id !== cid) : [...prev, cid]
    );
  };

  const handleSendBroadcast = async () => {
    if (audienceMode === 'selected' && selectedCompanyIds.length === 0) {
      toast.error('Select at least one company');
      return;
    }
    if (!broadcastText.trim() && broadcastAttachments.length === 0) {
      toast.error('Enter a message or attach media to broadcast');
      return;
    }
    if (!window.confirm(`Send as REGEN-SUPPORT to ${targetCompanies.length} companies (${estimatedRecipients} recipients)?`)) {
      return;
    }
    try {
      const res = await broadcastMutation.mutateAsync({
        content: broadcastText.trim(),
        attachments: broadcastAttachments,
        companyIds: audienceMode === 'selected' ? selectedCompanyIds : [],
        ownerOnly,
        targetScope: ownerOnly ? 'owner_only' : 'company_wide',
        clientBroadcastId: `sa-bcast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      });
      toast.success(`REGEN-SUPPORT delivered to ${res?.deliveredCompanies || 0} companies`);
      setBroadcastText('');
      setBroadcastAttachments([]);
      setBroadcastOpen(false);
    } catch (err) {
      toast.error(err?.message || 'Broadcast failed');
    }
  };

  return (
    <div className="space-y-4">
      <Card className="border-[#D5E5D7] dark:border-[#203A42] bg-card shadow-xs rounded-2xl overflow-hidden">
        <CardHeader className="py-3.5 px-4 sm:px-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 bg-gradient-to-r from-[#087B55]/[0.06] via-transparent to-transparent dark:from-[#142E35]/60">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#087B55]/10 dark:bg-[#142E35] text-[#087B55] dark:text-[#45CFC0] border border-[#087B55]/20 dark:border-[#203A42] flex items-center justify-center shrink-0">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-base sm:text-lg font-bold tracking-tight">
                  REGEN-SUPPORT Messenger
                </CardTitle>
                <Badge variant="secondary" className="text-[11px] font-semibold bg-[#087B55]/10 text-[#087B55] dark:bg-[#142E35] dark:text-[#45CFC0] border-0">
                  {companies.length} {companies.length === 1 ? 'Company' : 'Companies'}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5 truncate">
                All messages and broadcasts appear to recipients as REGEN-SUPPORT in isolated conversations.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-9 gap-1.5 rounded-xl border-[#D5E5D7] dark:border-[#203A42] text-xs font-semibold"
              onClick={() => setShowDirectory((prev) => !prev)}
            >
              <Building2 className="h-3.5 w-3.5 text-[#087B55] dark:text-[#45CFC0]" />
              {showDirectory ? 'Hide Directory' : 'Show Directory'}
              {showDirectory ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </Button>
            <Button
              size="sm"
              className="h-9 gap-1.5 rounded-xl bg-[#087B55] hover:bg-[#075B43] text-white font-semibold shadow-xs"
              onClick={() => setBroadcastOpen(true)}
            >
              <Megaphone className="h-4 w-4" />
              Broadcast Composer
            </Button>
          </div>
        </CardHeader>

        {showDirectory && (
          <CardContent className="pt-3 pb-4 px-4 sm:px-6 space-y-3 border-t border-border/50">
            <div className="relative">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search companies, owners, phone, email, or city..."
                className="pl-10 pr-9 h-9.5 text-sm rounded-xl bg-background border-[#D5E5D7] dark:border-[#203A42]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {isLoading ? (
              <div className="py-6 text-center text-xs text-muted-foreground">Loading registered companies...</div>
            ) : isError ? (
              <div className="py-4 px-4 rounded-xl border border-destructive/30 bg-destructive/5 flex items-center justify-between gap-3">
                <span className="text-xs text-destructive font-medium">
                  {error?.message || 'Failed to load company directory'}
                </span>
                <Button size="sm" variant="outline" onClick={() => refetch()}>
                  Retry
                </Button>
              </div>
            ) : companies.length === 0 ? (
              <div className="py-6 text-center text-xs text-muted-foreground">No matching companies found.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 max-h-64 overflow-y-auto pr-1">
                {companies.map((comp) => (
                  <div
                    key={comp.companyId}
                    className="rounded-xl border border-[#D5E5D7]/80 dark:border-[#203A42] bg-background/60 dark:bg-[#0B1B22]/60 p-3 flex flex-col justify-between gap-2.5 hover:border-[#087B55]/50 hover:shadow-xs transition-all"
                  >
                    <div className="flex items-start gap-2.5">
                      <Avatar className="h-10 w-10 border border-border shrink-0">
                        {comp.companyLogo ? (
                          <AvatarImage src={resolveMediaUrl(comp.companyLogo)} alt={comp.companyName} />
                        ) : null}
                        <AvatarFallback className="bg-[#087B55]/10 text-[#087B55] dark:bg-[#142E35] dark:text-[#45CFC0] text-xs font-bold">
                          {comp.companyName.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-semibold text-sm truncate">{comp.companyName}</span>
                          <Badge variant="outline" className="text-[10px] shrink-0 gap-1 rounded-md">
                            <Users className="h-2.5 w-2.5" />
                            {comp.employeeCount}
                          </Badge>
                        </div>
                        <div className="text-xs text-muted-foreground truncate mt-0.5 flex items-center gap-1.5">
                          {comp.owner ? (
                            <>
                              <span
                                className={`h-2 w-2 rounded-full shrink-0 ${
                                  comp.owner.online ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                                }`}
                              />
                              <span className="truncate">Owner: {comp.owner.name}</span>
                            </>
                          ) : (
                            <span>No active owner</span>
                          )}
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate">
                          {[comp.owner?.phone || comp.companyPhone, comp.owner?.email || comp.companyEmail]
                            .filter(Boolean)
                            .join(' • ')}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border/50">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7.5 px-2 text-xs gap-1 flex-1 rounded-lg"
                        onClick={() => handleOpenOwnerChat(comp)}
                        disabled={!comp.owner}
                      >
                        <MessageSquare className="h-3 w-3" />
                        Owner
                        {comp.ownerUnreadCount > 0 && (
                          <Badge className="h-4 px-1 text-[10px] bg-[#087B55] text-white">{comp.ownerUnreadCount}</Badge>
                        )}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7.5 px-2 text-xs gap-1 flex-1 rounded-lg"
                        onClick={() => handleOpenCompanySupport(comp)}
                      >
                        <Building2 className="h-3 w-3" />
                        Company
                        {comp.supportUnreadCount > 0 && (
                          <Badge className="h-4 px-1 text-[10px] bg-[#087B55] text-white">{comp.supportUnreadCount}</Badge>
                        )}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7.5 w-7.5 p-0 rounded-lg"
                        title="Voice Call Owner"
                        disabled={!comp.owner}
                        onClick={() => handleCallOwner(comp, 'voice')}
                      >
                        <Phone className="h-3.5 w-3.5 text-[#087B55] dark:text-[#45CFC0]" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7.5 w-7.5 p-0 rounded-lg"
                        title="Video Call Owner"
                        disabled={!comp.owner}
                        onClick={() => handleCallOwner(comp, 'video')}
                      >
                        <Video className="h-3.5 w-3.5 text-[#087B55] dark:text-[#45CFC0]" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7.5 px-1.5 text-[11px] gap-1 rounded-lg"
                        title="Group Video Call Company"
                        onClick={() => handleCompanyGroupCall(comp, 'video')}
                      >
                        <Users className="h-3 w-3 text-[#087B55] dark:text-[#45CFC0]" />
                        Call
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        )}
      </Card>

      <PrivateChatModule userProfile={userProfile} />

      <Dialog open={broadcastOpen} onOpenChange={setBroadcastOpen}>
        <DialogContent className="max-w-xl w-[95vw] rounded-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Badge className="bg-emerald-600 text-white">REGEN-SUPPORT</Badge>
              WhatsApp-Style Broadcast Composer
            </DialogTitle>
            <p className="text-xs text-muted-foreground">
              Delivered as REGEN-SUPPORT into each company&apos;s isolated conversation.
            </p>
          </DialogHeader>

          <div className="space-y-3">
            <div className="text-xs font-medium text-muted-foreground">
              Available companies: <span className="text-foreground font-semibold">{companies.length}</span> • Selected:{' '}
              <span className="text-foreground font-semibold">{targetCompanies.length}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant={audienceMode === 'all' ? 'default' : 'outline'}
                onClick={() => setAudienceMode('all')}
              >
                All Companies ({companies.length})
              </Button>
              <Button
                type="button"
                size="sm"
                variant={audienceMode === 'selected' ? 'default' : 'outline'}
                onClick={() => setAudienceMode('selected')}
              >
                Selected Companies ({selectedCompanyIds.length})
              </Button>
              <label className="ml-auto flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={ownerOnly}
                  onChange={(e) => setOwnerOnly(e.target.checked)}
                />
                Owners Only (Private)
              </label>
            </div>

            {audienceMode === 'selected' && (
              <div className="border rounded-xl p-2.5 space-y-2 bg-secondary/20">
                <Input
                  value={companyPickerSearch}
                  onChange={(e) => setCompanyPickerSearch(e.target.value)}
                  placeholder="Search companies to include..."
                  className="h-8 text-xs"
                />
                <div className="max-h-36 overflow-y-auto space-y-1">
                  {pickerCompanies.map((c) => {
                    const checked = selectedCompanyIds.includes(c.companyId);
                    return (
                      <label
                        key={c.companyId}
                        className="flex items-center justify-between px-2 py-1 rounded hover:bg-secondary cursor-pointer text-xs"
                      >
                        <span className="flex items-center gap-2 truncate">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCompanySelection(c.companyId)}
                          />
                          <span className="font-medium truncate">{c.companyName}</span>
                        </span>
                        <span className="text-muted-foreground shrink-0">{c.employeeCount} team</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <Textarea
              rows={4}
              value={broadcastText}
              onChange={(e) => setBroadcastText(e.target.value)}
              placeholder="Write message as REGEN-SUPPORT..."
            />

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer hover:bg-secondary">
                <Paperclip className="h-3.5 w-3.5" />
                Images / Docs / Audio / Video
                <input
                  type="file"
                  multiple
                  accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.txt"
                  className="hidden"
                  onChange={handleBroadcastFileSelect}
                />
              </label>

              {!isRecordingVoice ? (
                <Button type="button" size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={startVoiceRecord}>
                  <Mic className="h-3.5 w-3.5 text-emerald-700" />
                  Record Voice
                </Button>
              ) : (
                <Button type="button" size="sm" variant="destructive" className="h-8 text-xs gap-1" onClick={stopVoiceRecord}>
                  <Square className="h-3 w-3" />
                  Stop ({voiceDuration}s)
                </Button>
              )}

              <Button type="button" size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => setVideoRecOpen(true)}>
                <Video className="h-3.5 w-3.5 text-emerald-700" />
                Record Video
              </Button>
            </div>

            {broadcastAttachments.length > 0 && (
              <div className="space-y-1.5">
                {broadcastAttachments.map((att, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2 p-2 rounded-lg border text-xs bg-secondary/20">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="truncate font-medium">{att.name}</span>
                      {att.type?.startsWith('audio') && att.data && (
                        <audio controls className="h-7 max-w-[180px]" src={att.data} />
                      )}
                    </div>
                    <button
                      type="button"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => setBroadcastAttachments((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setBroadcastOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={broadcastMutation.isPending || (!broadcastText.trim() && broadcastAttachments.length === 0)}
              onClick={handleSendBroadcast}
              className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {broadcastMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Send ({targetCompanies.length} companies • {estimatedRecipients} recipients)
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <VideoRecordDialog
        isOpen={videoRecOpen}
        onClose={() => setVideoRecOpen(false)}
        onSendVideo={handleSendRecordedVideo}
        title="Record REGEN-SUPPORT Video"
        isPending={false}
      />
    </div>
  );
}
