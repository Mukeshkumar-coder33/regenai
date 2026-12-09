import { useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Search, Forward, Check, Users, MessageSquare, X, Loader2 } from 'lucide-react';
import { useGetMessengerContacts, useGetMyConversations, useForwardMessages } from '../../hooks/useQueries';
import { toast } from 'sonner';

export default function ForwardMessageModal({
  open,
  onClose,
  sourceMessage,
  sourceType = 'dm',
  canForwardToTeam = true,
  isSuperAdmin = false,
}) {
  const [search, setSearch] = useState('');
  const [selectedUserIds, setSelectedUserIds] = useState([]);
  const [selectedConvoIds, setSelectedConvoIds] = useState([]);
  const [includeTeam, setIncludeTeam] = useState(false);

  const { data: contacts = [] } = useGetMessengerContacts('', { enabled: open });
  const { data: conversations = [] } = useGetMyConversations();
  const forwardMutation = useForwardMessages();

  const filteredContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (Array.isArray(contacts) ? contacts : []).filter((c) => {
      if (!q) return true;
      return (
        String(c.name || '').toLowerCase().includes(q) ||
        String(c.username || '').toLowerCase().includes(q) ||
        String(c.phone || '').toLowerCase().includes(q) ||
        String(c.designation || '').toLowerCase().includes(q) ||
        String(c.company || '').toLowerCase().includes(q)
      );
    });
  }, [contacts, search]);

  const groupOrSupportConvos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (Array.isArray(conversations) ? conversations : []).filter((c) => {
      if (!c.isGroup && c.scope !== 'company_support') return false;
      if (!q) return true;
      return String(c.name || c.companyName || '').toLowerCase().includes(q);
    });
  }, [conversations, search]);

  const toggleUser = (uid) => {
    setSelectedUserIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const toggleConvo = (cid) => {
    setSelectedConvoIds((prev) =>
      prev.includes(cid) ? prev.filter((id) => id !== cid) : [...prev, cid]
    );
  };

  const totalSelected = selectedUserIds.length + selectedConvoIds.length + (includeTeam ? 1 : 0);

  const handleForward = async () => {
    if (!sourceMessage || totalSelected === 0) return;
    try {
      const msgId = sourceMessage._id || sourceMessage.messageId || sourceMessage.id;
      const contentOverride = sourceMessage._decrypted !== undefined
        ? sourceMessage._decrypted
        : sourceMessage.content;

      await forwardMutation.mutateAsync({
        sourceType,
        messageId: msgId,
        targetUserIds: selectedUserIds,
        targetConversationIds: selectedConvoIds,
        includeTeamChannel: includeTeam,
        contentOverride,
        clientForwardId: `fwd-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      });

      toast.success(`Forwarded to ${totalSelected} recipient${totalSelected > 1 ? 's' : ''}`);
      setSelectedUserIds([]);
      setSelectedConvoIds([]);
      setIncludeTeam(false);
      setSearch('');
      onClose();
    } catch (err) {
      toast.error(err?.message || 'Failed to forward message');
    }
  };

  const previewText = sourceMessage?._decrypted || sourceMessage?.content || (
    Array.isArray(sourceMessage?.attachments) && sourceMessage.attachments.length > 0
      ? `Attachment: ${sourceMessage.attachments[0].name || 'Media file'}`
      : 'Message'
  );

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md w-[95vw] p-0 overflow-hidden rounded-2xl">
        <DialogHeader className="px-5 pt-5 pb-3 border-b bg-secondary/30">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Forward className="h-4 w-4 text-primary" />
            Forward Message
          </DialogTitle>
          <p className="text-xs text-muted-foreground truncate mt-1">
            {previewText}
          </p>
        </DialogHeader>

        <div className="p-4 space-y-3">
          <div className="relative">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employees by name, username, or mobile..."
              className="pl-9 h-9 text-sm"
            />
          </div>

          {totalSelected > 0 && (
            <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto py-1">
              {includeTeam && (
                <Badge variant="secondary" className="gap-1 text-xs">
                  Team Channel
                  <button type="button" onClick={() => setIncludeTeam(false)}>
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              )}
              {selectedConvoIds.map((cid) => {
                const c = groupOrSupportConvos.find((x) => String(x._id) === cid);
                return (
                  <Badge key={cid} variant="secondary" className="gap-1 text-xs">
                    {c?.name || 'Group'}
                    <button type="button" onClick={() => toggleConvo(cid)}>
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                );
              })}
              {selectedUserIds.map((uid) => {
                const u = contacts.find((x) => x.userId === uid);
                return (
                  <Badge key={uid} variant="secondary" className="gap-1 text-xs">
                    {u?.name || uid}
                    <button type="button" onClick={() => toggleUser(uid)}>
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                );
              })}
            </div>
          )}

          <div className="max-h-72 overflow-y-auto space-y-1 pr-1">
            {canForwardToTeam && !isSuperAdmin && (
              <button
                type="button"
                onClick={() => setIncludeTeam((v) => !v)}
                className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-left transition-colors ${
                  includeTeam ? 'bg-primary/10 border-primary/40' : 'hover:bg-secondary/50 border-border/60'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-8 rounded-full bg-primary/15 flex items-center justify-center text-primary">
                    <Users className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-medium">Team Channel</div>
                    <div className="text-[11px] text-muted-foreground">Company-wide team chat</div>
                  </div>
                </div>
                {includeTeam && <Check className="h-4 w-4 text-primary" />}
              </button>
            )}

            {groupOrSupportConvos.map((c) => {
              const cid = String(c._id);
              const checked = selectedConvoIds.includes(cid);
              return (
                <button
                  key={cid}
                  type="button"
                  onClick={() => toggleConvo(cid)}
                  className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-left transition-colors ${
                    checked ? 'bg-primary/10 border-primary/40' : 'hover:bg-secondary/50 border-border/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-8 w-8 rounded-full bg-emerald-500/15 flex items-center justify-center text-emerald-700 shrink-0">
                      <MessageSquare className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{c.name || c.companyName || 'Support Thread'}</div>
                      <div className="text-[11px] text-muted-foreground truncate">
                        {c.scope === 'company_support' ? 'ReGen Support Channel' : 'Group Conversation'}
                      </div>
                    </div>
                  </div>
                  {checked && <Check className="h-4 w-4 text-primary shrink-0" />}
                </button>
              );
            })}

            {filteredContacts.map((c) => {
              const checked = selectedUserIds.includes(c.userId);
              return (
                <button
                  key={c.userId}
                  type="button"
                  onClick={() => toggleUser(c.userId)}
                  className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-left transition-colors ${
                    checked ? 'bg-primary/10 border-primary/40' : 'hover:bg-secondary/50 border-border/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-8 w-8 rounded-full bg-primary/15 flex items-center justify-center text-xs font-bold text-primary shrink-0">
                      {(c.name || c.username || '?').slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{c.name || c.username}</div>
                      <div className="text-[11px] text-muted-foreground truncate">
                        {[c.designation || c.role, c.phone, c.company].filter(Boolean).join(' • ')}
                      </div>
                    </div>
                  </div>
                  {checked && <Check className="h-4 w-4 text-primary shrink-0" />}
                </button>
              );
            })}

            {filteredContacts.length === 0 && groupOrSupportConvos.length === 0 && (
              <div className="text-center py-6 text-xs text-muted-foreground">
                No matching recipients found.
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="px-5 py-3 border-t bg-secondary/20 flex items-center justify-between gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={totalSelected === 0 || forwardMutation.isPending}
            onClick={handleForward}
            className="gap-1.5"
          >
            {forwardMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Forward className="h-4 w-4" />
            )}
            Forward ({totalSelected})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
