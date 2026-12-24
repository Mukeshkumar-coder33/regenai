import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useActor } from './useActor';
import { Principal } from '@dfinity/principal';
import { authFetch } from '../lib/utils';
import { getIsOnline } from './useOnlineStatus';
import {
  getActiveCacheScope,
  getDmConversationsCache,
  getDmMessagesCache,
  getTeamMessagesCache,
  replaceDmConversationsCache,
  upsertDmMessagesCache,
  upsertTeamMessagesCache,
} from '../lib/offlineCache';

// Helper to scope query keys by active portal view
export function getQueryPortalScope() {
  if (typeof window === 'undefined') return 'company';
  const isSuperAdminPath = window.location.pathname.startsWith('/superadmin');
  if (isSuperAdminPath) return 'superadmin';
  const isEmsView = window.location.search.includes('view=ems') || sessionStorage.getItem('portal_view') === 'ems';
  return isEmsView ? 'ems' : 'company';
}

// User Profile Queries
export function useGetCallerUserProfile() {
  const { actor, isFetching: actorFetching } = useActor();
  const currentUser = typeof window !== 'undefined' ? localStorage.getItem('current_user') : null;
  const token = typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null;

  const query = useQuery({
    queryKey: ['currentUserProfile', currentUser, token],
    queryFn: async () => {
      if (!actor) return null;
      return actor.getCallerUserProfile();
    },
    enabled: !!actor && !actorFetching && !!token,
    retry: (failureCount, error) => {
      const msg = String(error?.message || '').toLowerCase();
      if (msg.includes('invalid session') || msg.includes('unauthorized') || error?.status === 401) {
        return false;
      }
      return failureCount < 3;
    },
    retryDelay: 1200,
  });

  return {
    ...query,
    isLoading: actorFetching || (!!token && query.isLoading),
    isFetched: !actorFetching && (!actor || !token || query.isFetched),
  };
}

export function useSaveCallerUserProfile() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (profile) => {
      if (!actor) throw new Error('Actor not available');
      return actor.saveCallerUserProfile(profile);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['currentUserProfile'] });
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

// User Management Queries
export function useGetAllUsers() {
  const { actor, isFetching } = useActor();
  const portalScope = getQueryPortalScope();

  return useQuery({
    queryKey: ['users', portalScope],
    queryFn: async () => {
      if (!actor) return [];
      return actor.getAllUsers();
    },
    enabled: !!actor && !isFetching,
  });
}

export function useGetCallerProfile() {
  const { actor, isFetching } = useActor();

  return useQuery({
    queryKey: ['callerProfile'],
    queryFn: async () => {
      if (!actor) return null;
      return actor.getCallerProfile();
    },
    enabled: !!actor && !isFetching,
  });
}

export function useCreateUser() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (user) => {
      if (!actor) throw new Error('Actor not available');
      return actor.createUser(user);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

export function useUpdateUser() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (user) => {
      if (!actor) throw new Error('Actor not available');
      return actor.updateUser(user);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

export function useDeleteUser() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload) => {
      if (!actor) throw new Error('Actor not available');
      const id = typeof payload === 'object' ? payload.id : payload;
      const reason = typeof payload === 'object' ? payload.reason : '';
      return actor.deleteUser(id, reason);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

// Task Queries
export function useGetAllTasks() {
  const { actor, isFetching } = useActor();

  return useQuery({
    queryKey: ['tasks'],
    queryFn: async () => {
      if (!actor) return [];
      return actor.getAllTasks();
    },
    enabled: !!actor && !isFetching,
    refetchInterval: () => (getIsOnline() ? 3000 : false),
    refetchIntervalInBackground: false,
  });
}

// Notifications
export function useGetUserNotifications(userId) {
  const { actor, isFetching } = useActor();
  const userIdStr = typeof userId === 'string' ? userId : (userId?.toText ? userId.toText() : (userId ? String(userId) : ''));
  return useQuery({
    queryKey: ['notifications', userIdStr],
    queryFn: async () => {
      if (!actor || !userIdStr) return [];
      return actor.getUserNotifications(userIdStr);
    },
    enabled: !!actor && !isFetching && !!userIdStr,
  });
}

export function useMarkNotificationRead() {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      if (!actor) throw new Error('Actor not available');
      return actor.markNotificationRead(id);
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      queryClient.setQueriesData({ queryKey: ['notifications'] }, (old) => {
        if (!Array.isArray(old)) return old;
        return old.map((n) => (n.id === id || n._id === id ? { ...n, read: true } : n));
      });
    },
    onSuccess: (updatedNotif, id) => {
      queryClient.setQueriesData({ queryKey: ['notifications'] }, (old) => {
        if (!Array.isArray(old)) return old;
        return old.map((n) => (n.id === id || n.id === updatedNotif?.id ? { ...n, read: true } : n));
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useMarkAllNotificationsRead() {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (userId) => {
      if (!actor) throw new Error('Actor not available');
      return actor.markAllNotificationsRead(userId);
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      queryClient.setQueriesData({ queryKey: ['notifications'] }, (old) => {
        if (!Array.isArray(old)) return old;
        return old.map((n) => ({ ...n, read: true }));
      });
    },
    onSuccess: () => {
      queryClient.setQueriesData({ queryKey: ['notifications'] }, (old) => {
        if (!Array.isArray(old)) return old;
        return old.map((n) => ({ ...n, read: true }));
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useUpdateNotificationAction() {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, actionStatus }) => {
      if (!actor) throw new Error('Actor not available');
      return actor.updateNotificationAction(id, actionStatus);
    },
    onMutate: async ({ id, actionStatus }) => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      queryClient.setQueriesData({ queryKey: ['notifications'] }, (old) => {
        if (!Array.isArray(old)) return old;
        return old.map((n) => (n.id === id ? { ...n, actionStatus, read: true } : n));
      });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useDeleteNotification() {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      if (!actor) throw new Error('Actor not available');
      return actor.deleteNotification(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useClearAllNotifications() {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (userId) => {
      if (!actor) throw new Error('Actor not available');
      return actor.clearAllNotifications(userId);
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      queryClient.setQueriesData({ queryKey: ['notifications'] }, () => []);
    },
    onSuccess: () => {
      queryClient.setQueriesData({ queryKey: ['notifications'] }, () => []);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}



// Task Progress Updates
export function useGetTaskUpdatesForTask(taskId) {
  const { actor, isFetching } = useActor();

  return useQuery({
    queryKey: ['taskUpdates', taskId],
    queryFn: async () => {
      if (!actor || !taskId) return [];
      return actor.getTaskUpdatesForTask(taskId);
    },
    enabled: !!actor && !isFetching && !!taskId,
  });
}

export function useGetAllTaskUpdates() {
  const { actor, isFetching } = useActor();

  return useQuery({
    queryKey: ['taskUpdates', 'all'],
    queryFn: async () => {
      if (!actor) return [];
      return actor.getAllTaskUpdates();
    },
    enabled: !!actor && !isFetching,
  });
}

export function useAddTaskUpdate() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (update) => {
      if (!actor) throw new Error('Actor not available');
      return actor.addTaskUpdate(update);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['taskUpdates'] });
    },
  });
}

export function useCreateTask() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (task) => {
      if (!actor) throw new Error('Actor not available');
      return actor.createTask(task);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
  });
}

export function useUpdateTask() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (task) => {
      if (!actor) throw new Error('Actor not available');
      return actor.updateTask(task);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
  });
}

export function useDeleteTask() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id) => {
      if (!actor) throw new Error('Actor not available');
      return actor.deleteTask(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
  });
}

// Attendance Queries
export function useGetAllAttendance() {
  const { actor, isFetching } = useActor();
  const portalScope = getQueryPortalScope();

  return useQuery({
    queryKey: ['attendance', portalScope],
    queryFn: async () => {
      if (!actor) return [];
      return actor.getAllAttendance();
    },
    enabled: !!actor && !isFetching,
    refetchInterval: () => (getIsOnline() ? 5000 : false), // 5s dynamic auto-sync
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });
}

// Leave Requests
export function useGetAllLeaveRequests() {
  const { actor, isFetching } = useActor();
  const portalScope = getQueryPortalScope();
  return useQuery({
    queryKey: ['leaves', 'all', portalScope],
    queryFn: async () => {
      if (!actor) return [];
      return actor.getAllLeaveRequests();
    },
    enabled: !!actor && !isFetching,
  });
}

export function useGetUserLeaveRequests(userId) {
  const { actor, isFetching } = useActor();
  const userIdStr = typeof userId === 'string' ? userId : (userId?.toText ? userId.toText() : (userId?.toString ? userId.toString() : String(userId || '')));
  return useQuery({
    queryKey: ['leaves', userIdStr],
    queryFn: async () => {
      if (!actor || !userId) return [];
      return actor.getUserLeaveRequests(userId);
    },
    enabled: !!actor && !isFetching && !!userId,
  });
}

export function useApplyLeave() {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (leave) => {
      if (!actor) throw new Error('Actor not available');
      return actor.applyLeave(leave);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leaves'] });
    },
  });
}

export function useUpdateLeaveRequest() {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }) => {
      if (!actor) throw new Error('Actor not available');
      return actor.updateLeaveRequest(id, status);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        predicate: (q) => Array.isArray(q.queryKey) && q.queryKey[0] === 'leaves'
      });
    },
  });
}

export function useGetUserAttendance(userId) {
  const { actor, isFetching } = useActor();
  const userIdStr = typeof userId === 'string' ? userId : (userId?.toText ? userId.toText() : (userId?.toString ? userId.toString() : String(userId || '')));

  return useQuery({
    queryKey: ['attendance', userIdStr],
    queryFn: async () => {
      if (!actor || !userId) return [];
      return actor.getUserAttendance(userId);
    },
    enabled: !!actor && !isFetching && !!userId,
    refetchInterval: () => (getIsOnline() ? 5000 : false), // 5s dynamic auto-sync
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });
}

export function useRecordAttendance() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (attendance) => {
      if (!actor) throw new Error('Actor not available');
      return actor.recordAttendance(attendance);
    },
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({
        predicate: (q) => Array.isArray(q.queryKey) && q.queryKey[0] === 'attendance',
        refetchType: 'all',
      });
      queryClient.refetchQueries({
        predicate: (q) => Array.isArray(q.queryKey) && q.queryKey[0] === 'attendance',
      });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('attendance:updated', { detail: { action: 'record', attendance: variables } }));
      }
    },
  });
}

export function useUpdateAttendance() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (attendance) => {
      if (!actor) throw new Error('Actor not available');
      return actor.updateAttendance(attendance);
    },
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({
        predicate: (q) => Array.isArray(q.queryKey) && q.queryKey[0] === 'attendance',
        refetchType: 'all',
      });
      queryClient.refetchQueries({
        predicate: (q) => Array.isArray(q.queryKey) && q.queryKey[0] === 'attendance',
      });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('attendance:updated', { detail: { action: 'update', attendance: variables } }));
      }
    },
  });
}

// Message Queries
export function useGetAllMessages({ limit = 50 } = {}) {
  const { actor, isFetching } = useActor();
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: ['messages'],
    queryFn: async () => {
      const scope = getActiveCacheScope();
      if (scope && !queryClient.getQueryData(['messages'])) {
        const cached = await getTeamMessagesCache(scope, { limit });
        if (cached.length > 0 && !getIsOnline()) {
          return cached;
        }
      }
      if (!actor) return [];
      try {
        const msgs = await actor.getAllMessages({ limit });
        if (scope && Array.isArray(msgs) && msgs.length > 0) {
          void upsertTeamMessagesCache(scope, msgs);
        }
        return msgs;
      } catch (err) {
        if (scope) {
          const cached = await getTeamMessagesCache(scope, { limit });
          if (cached.length > 0) return cached;
        }
        throw err;
      }
    },
    enabled: !!actor && !isFetching,
  });
}

export function useSendMessage() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (message) => {
      if (!actor) throw new Error('Actor not available');
      return actor.sendMessage(message);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['messages'] });
    },
  });
}

export function useDeleteMessage() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id) => {
      if (!actor) throw new Error('Actor not available');
      return actor.deleteMessage(id);
    },
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ['messages'] });
      const previous = queryClient.getQueryData(['messages']);
      queryClient.setQueryData(['messages'], (old = []) =>
        old.filter(m => ((m._id ?? m.messageId ?? m.id)) !== id)
      );
      return { previous };
    },
    onError: (_err, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['messages'], context.previous);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['messages'] });
    }
  });
}

export function useEditMessage() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, content }) => {
      if (!actor) throw new Error('Actor not available');
      return actor.editMessage(id, content);
    },
    onMutate: async ({ id, content }) => {
      await queryClient.cancelQueries({ queryKey: ['messages'] });
      const previous = queryClient.getQueryData(['messages']);
      queryClient.setQueryData(['messages'], (old = []) =>
        old.map(m => {
          const mid = m._id ?? m.messageId ?? m.id;
          if (mid === id) return { ...m, content, editedAt: new Date().toISOString() };
          return m;
        })
      );
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['messages'], context.previous);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['messages'] });
    }
  });
}

// ─── Direct Message (Private Chat) Queries ──────────────────────
export function useGetMyConversations() {
  const { actor } = useActor();
  const portalScope = getQueryPortalScope();
  return useQuery({
    queryKey: ['dm-conversations', portalScope],
    queryFn: async () => {
      const scope = getActiveCacheScope();
      if (!getIsOnline() && scope) {
        const cached = await getDmConversationsCache(scope);
        if (cached.length > 0) return cached;
      }
      if (!actor) return [];
      try {
        const convos = await actor.getMyConversations();
        if (scope && Array.isArray(convos)) {
          void replaceDmConversationsCache(scope, convos);
        }
        return convos;
      } catch (err) {
        if (scope) {
          const cached = await getDmConversationsCache(scope);
          if (cached.length > 0) return cached;
        }
        throw err;
      }
    },
    enabled: !!actor,
  });
}

export function useGetConversationMessages(conversationId, { limit = 40 } = {}) {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ['dm-messages', conversationId],
    queryFn: async () => {
      if (!conversationId) return [];
      const scope = getActiveCacheScope();
      if (scope && !queryClient.getQueryData(['dm-messages', conversationId])) {
        const cached = await getDmMessagesCache(scope, conversationId, { limit });
        if (cached.length > 0) {
          queryClient.setQueryData(['dm-messages', conversationId], cached);
          if (!getIsOnline()) return cached;
        }
      }
      if (!actor) return [];
      try {
        const msgs = await actor.getConversationMessages(conversationId, { limit });
        if (scope && Array.isArray(msgs) && msgs.length > 0) {
          void upsertDmMessagesCache(scope, conversationId, msgs);
        }
        const existing = queryClient.getQueryData(['dm-messages', conversationId]);
        if (Array.isArray(existing) && existing.length > msgs.length) {
          const mergedMap = new Map();
          for (const m of existing) {
            const id = String(m?._id || m?.id || m?.clientMessageId || '');
            if (id) mergedMap.set(id, m);
          }
          for (const m of msgs) {
            const id = String(m?._id || m?.id || m?.clientMessageId || '');
            if (id) mergedMap.set(id, m);
          }
          return Array.from(mergedMap.values()).sort(
            (a, b) => new Date(a.createdAt || a.timestamp || 0) - new Date(b.createdAt || b.timestamp || 0)
          );
        }
        return msgs;
      } catch (err) {
        if (scope) {
          const cached = await getDmMessagesCache(scope, conversationId, { limit });
          if (cached.length > 0) return cached;
        }
        throw err;
      }
    },
    enabled: !!actor && !!conversationId,
  });
}

export function useLoadOlderConversationMessages() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return async (conversationId, beforeIso, limit = 40) => {
    if (!actor || !conversationId || !beforeIso || !getIsOnline()) return [];
    const older = await actor.getConversationMessages(conversationId, { limit, before: beforeIso });
    const scope = getActiveCacheScope();
    if (scope && Array.isArray(older) && older.length > 0) {
      void upsertDmMessagesCache(scope, conversationId, older);
    }
    if (Array.isArray(older) && older.length > 0) {
      queryClient.setQueryData(['dm-messages', conversationId], (prev = []) => {
        const mergedMap = new Map();
        for (const m of older) {
          const id = String(m?._id || m?.id || m?.clientMessageId || '');
          if (id) mergedMap.set(id, m);
        }
        for (const m of prev) {
          const id = String(m?._id || m?.id || m?.clientMessageId || '');
          if (id) mergedMap.set(id, m);
        }
        return Array.from(mergedMap.values()).sort(
          (a, b) => new Date(a.createdAt || a.timestamp || 0) - new Date(b.createdAt || b.timestamp || 0)
        );
      });
    }
    return older;
  };
}

export function useGetOrCreateConversation() {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (recipientId) => {
      if (!actor) throw new Error('Actor not available');
      return actor.getOrCreateConversation(recipientId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dm-conversations'] });
    },
  });
}

export function useSendDirectMessage() {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (args) => {
      if (!actor) throw new Error('Actor not available');
      const { conversationId, message, ...rest } = args || {};
      const payload = message || rest;
      return actor.sendDirectMessage(conversationId, payload);
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['dm-messages', variables.conversationId] });
      queryClient.invalidateQueries({ queryKey: ['dm-conversations'] });
    },
  });
}

export function useMarkConversationRead() {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (conversationId) => {
      if (!actor) throw new Error('Actor not available');
      return actor.markConversationRead(conversationId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dm-conversations'] });
    },
  });
}

export function useStorePublicKey() {
  const { actor } = useActor();
  return useMutation({
    mutationFn: async ({ conversationId, publicKey }) => {
      if (!actor) throw new Error('Actor not available');
      return actor.storePublicKey(conversationId, publicKey);
    },
  });
}

export function useEditDirectMessage() {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ messageId, payload }) => {
      if (!actor) throw new Error('Actor not available');
      return actor.editDirectMessage(messageId, payload);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['dm-messages'] });
    },
  });
}

export function useDeleteDirectMessage() {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (messageId) => {
      if (!actor) throw new Error('Actor not available');
      return actor.deleteDirectMessage(messageId);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['dm-messages'] });
      queryClient.invalidateQueries({ queryKey: ['dm-conversations'] });
    },
  });
}

export function useGetMessengerContacts(q = '', options = {}) {
  const { actor, isFetching } = useActor();
  const portalScope = getQueryPortalScope();
  return useQuery({
    queryKey: ['dm-contacts', portalScope, q],
    queryFn: async () => {
      if (!actor) return [];
      return actor.getMessengerContacts(q);
    },
    enabled: !!actor && !isFetching && (options.enabled !== false),
    staleTime: 15000,
  });
}

export function useForwardMessages() {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload) => {
      if (!actor) throw new Error('Actor not available');
      return actor.forwardMessages(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dm-messages'] });
      queryClient.invalidateQueries({ queryKey: ['dm-conversations'] });
      queryClient.invalidateQueries({ queryKey: ['messages'] });
    },
  });
}

export function useGetSupportDirectory(q = '', options = {}) {
  const { actor, isFetching } = useActor();
  return useQuery({
    queryKey: ['support-directory', q],
    queryFn: async () => {
      if (!actor) return { supportIdentity: 'ReGen Support', companies: [] };
      return actor.getSupportDirectory(q);
    },
    enabled: !!actor && !isFetching && (options.enabled !== false),
    refetchInterval: () => (getIsOnline() ? 20000 : false),
  });
}

export function useGetOrCreateCompanySupport() {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (companyId) => {
      if (!actor) throw new Error('Actor not available');
      return actor.getOrCreateCompanySupport(companyId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dm-conversations'] });
      queryClient.invalidateQueries({ queryKey: ['support-directory'] });
    },
  });
}

export function useBroadcastSupport() {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload) => {
      if (!actor) throw new Error('Actor not available');
      return actor.broadcastSupportToAllCompanies(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dm-conversations'] });
      queryClient.invalidateQueries({ queryKey: ['support-directory'] });
      queryClient.invalidateQueries({ queryKey: ['dm-messages'] });
    },
  });
}

// Meeting Notes Queries
export function useGetAllMeetingNotes() {
  const { actor, isFetching } = useActor();

  return useQuery({
    queryKey: ['meetingNotes'],
    queryFn: async () => {
      if (!actor) return [];
      return actor.getAllMeetingNotes();
    },
    enabled: !!actor && !isFetching,
  });
}

export function useAddMeetingNote() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (note) => {
      if (!actor) throw new Error('Actor not available');
      return actor.addMeetingNote(note);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meetingNotes'] });
    },
  });
}

export function useUpdateMeetingNote() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (note) => {
      if (!actor) throw new Error('Actor not available');
      return actor.updateMeetingNote(note);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meetingNotes'] });
    },
  });
}

export function useDeleteMeetingNote() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id) => {
      if (!actor) throw new Error('Actor not available');
      return actor.deleteMeetingNote(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['meetingNotes'] });
    },
  });
}

// Scrum Notes Queries
export function useGetUserScrumNotes(userId) {
  const { actor, isFetching } = useActor();

  return useQuery({
    queryKey: ['scrumNotes', userId?.toString()],
    queryFn: async () => {
      if (!actor || !userId) return [];
      return actor.getUserScrumNotes(userId);
    },
    enabled: !!actor && !isFetching && !!userId,
  });
}

export function useGetAllScrumNotes() {
  const { actor, isFetching } = useActor();

  return useQuery({
    queryKey: ['scrumNotes', 'all'],
    queryFn: async () => {
      if (!actor) return [];
      return actor.getAllScrumNotes();
    },
    enabled: !!actor && !isFetching,
  });
}

export function useAddScrumNote() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (note) => {
      if (!actor) throw new Error('Actor not available');
      return actor.addScrumNote(note);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['scrumNotes'] });
    },
  });
}

export function useUpdateScrumNote() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (note) => {
      if (!actor) throw new Error('Actor not available');
      return actor.updateScrumNote(note);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['scrumNotes'] });
    },
  });
}

// Event Queries
export function useGetAllEvents() {
  const { actor, isFetching } = useActor();
  const portalScope = getQueryPortalScope();

  return useQuery({
    queryKey: ['events', portalScope],
    queryFn: async () => {
      if (!actor) return [];
      return actor.getAllEvents();
    },
    enabled: !!actor && !isFetching,
  });
}

export function useAddEvent() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (event) => {
      if (!actor) throw new Error('Actor not available');
      return actor.addEvent(event);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['payrolls'] });
    },
  });
}

export function useUpdateEvent() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (event) => {
      if (!actor) throw new Error('Actor not available');
      return actor.updateEvent(event);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['payrolls'] });
    },
  });
}

export function useDeleteEvent() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id) => {
      if (!actor) throw new Error('Actor not available');
      return actor.deleteEvent(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['payrolls'] });
    },
  });
}

// Holiday Queries
export function useGetAllHolidays() {
  const { actor, isFetching } = useActor();
  const portalScope = getQueryPortalScope();

  return useQuery({
    queryKey: ['holidays', portalScope],
    queryFn: async () => {
      if (!actor) return [];
      return actor.getAllHolidays();
    },
    enabled: !!actor && !isFetching,
  });
}

export function useAddHoliday() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (holiday) => {
      if (!actor) throw new Error('Actor not available');
      return actor.addHoliday(holiday);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['holidays'] });
    },
  });
}

export function useUpdateHoliday() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (holiday) => {
      if (!actor) throw new Error('Actor not available');
      return actor.updateHoliday(holiday);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['holidays'] });
    },
  });
}

export function useDeleteHoliday() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id) => {
      if (!actor) throw new Error('Actor not available');
      return actor.deleteHoliday(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['holidays'] });
    },
  });
}


// Payment Queries
export function useGetAllPayments() {
  const { actor, isFetching } = useActor();

  return useQuery({
    queryKey: ['payments'],
    queryFn: async () => {
      if (!actor) return [];
      return actor.getAllPayments();
    },
    enabled: !!actor && !isFetching,
  });
}

export function useGetUserPayments(userId) {
  const { actor, isFetching } = useActor();

  return useQuery({
    queryKey: ['payments', userId?.toString()],
    queryFn: async () => {
      if (!actor || !userId) return [];
      return actor.getUserPayments(userId);
    },
    enabled: !!actor && !isFetching && !!userId,
  });
}

export function useRecordPayment() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payment) => {
      if (!actor) throw new Error('Actor not available');
      return actor.recordPayment(payment);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payments'] });
    },
  });
}

export function useUpdatePayment() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payment) => {
      if (!actor) throw new Error('Actor not available');
      return actor.updatePayment(payment);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payments'] });
    },
  });
}

export function useDeletePayment() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id) => {
      if (!actor) throw new Error('Actor not available');
      return actor.deletePayment(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payments'] });
    },
  });
}

// Company Info Queries
export function useGetCompanyInfo() {
  const { actor, isFetching } = useActor();

  return useQuery({
    queryKey: ['companyInfo'],
    queryFn: async () => {
      if (!actor) return null;
      return actor.getCompanyInfo();
    },
    enabled: !!actor && !isFetching,
  });
}

export function useCreateCompany() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (info) => {
      if (!actor) throw new Error('Actor not available');
      return actor.createCompany(info);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['companyInfo'] });
      queryClient.invalidateQueries({ queryKey: ['companies'] });
    },
  });
}

export function useUpdateCompany() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, info }) => {
      if (!actor) throw new Error('Actor not available');
      return actor.updateCompany(id, info);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['companyInfo'] });
      queryClient.invalidateQueries({ queryKey: ['companies'] });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['currentUserProfile'] });
    },
  });
}

export function useUpdateCompanyOfficeLocation() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ companyId, ...data }) => {
      if (!actor) throw new Error('Actor not available');
      return actor.updateCompanyOfficeLocation(companyId, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['companyInfo'] });
      queryClient.invalidateQueries({ queryKey: ['companies'] });
      queryClient.invalidateQueries({ queryKey: ['currentUserProfile'] });
      queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
  });
}

export function useGetAllCompanies() {
  const { actor, isFetching } = useActor();

  return useQuery({
    queryKey: ['companies'],
    queryFn: async () => {
      if (!actor) return [];
      return actor.getAllCompanies();
    },
    enabled: !!actor && !isFetching,
  });
}

// Check if caller is admin
export function useIsCallerAdmin() {
  const { actor, isFetching } = useActor();

  return useQuery({
    queryKey: ['isAdmin'],
    queryFn: async () => {
      if (!actor) return false;
      return actor.isCallerAdmin();
    },
    enabled: !!actor && !isFetching,
  });
}

// ==========================================
// Dynamic Payroll & Payment Management Queries
// ==========================================

export function useGetPayrollSettings(options = {}) {
  return useQuery({
    queryKey: ['payroll', 'settings'],
    queryFn: async () => {
      const res = await authFetch('/api/payroll/settings');
      if (!res.ok) {
        return {
          checkInTime: '09:30',
          checkOutTime: '18:30',
          workingHoursPerDay: 8,
          workingDaysPerWeek: 5,
        };
      }
      const data = await res.json();
      return data?.settings && typeof data.settings === 'object' ? { ...data.settings, leavePolicy: data.leavePolicy } : data;
    },
    staleTime: 0,
    refetchOnMount: 'always',
    retry: false,
    ...options,
  });
}

export function useUpdatePayrollSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (settings) => {
      const res = await authFetch('/api/payroll/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to update payroll settings');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payroll'] });
      queryClient.invalidateQueries({ queryKey: ['companyInfo'] });
      queryClient.invalidateQueries({ queryKey: ['holidays'] });
      queryClient.invalidateQueries({ queryKey: ['attendance'] });
      queryClient.invalidateQueries({ queryKey: ['policies'] });
    },
  });
}

export function useGetPayrollSummary(month, filters = {}, options = {}) {
  const params = new URLSearchParams();
  if (month) params.set('month', month);
  if (filters.search) params.set('search', filters.search);
  if (filters.department && filters.department !== 'all') params.set('department', filters.department);
  if (filters.statusTab && filters.statusTab !== 'all') params.set('statusTab', filters.statusTab);

  return useQuery({
    queryKey: ['payroll', 'summary', month, filters.search, filters.department, filters.statusTab],
    queryFn: async () => {
      const res = await authFetch(`/api/payroll/summary?${params.toString()}`);
      if (!res.ok) return { summary: [], totalGross: 0, totalNet: 0, count: 0 };
      return res.json();
    },
    enabled: !!month && (options.enabled !== undefined ? !!options.enabled : true),
    retry: false,
    ...options,
  });
}

export function useGetEmployeePayrollPreview(userId, month, options = {}) {
  return useQuery({
    queryKey: ['payroll', 'preview', userId, month],
    queryFn: async () => {
      const res = await authFetch(`/api/payroll/preview?userId=${encodeURIComponent(userId)}&month=${encodeURIComponent(month)}`);
      if (!res.ok) throw new Error('Failed to fetch payroll preview');
      return res.json();
    },
    enabled: !!userId && !!month && (options.enabled !== undefined ? !!options.enabled : true),
    retry: false,
    ...options,
  });
}

export function useFinalizePayroll() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, month, notes }) => {
      const res = await authFetch('/api/payroll/finalize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, month, notes }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to finalize payroll');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payroll'] });
      queryClient.invalidateQueries({ queryKey: ['companyInfo'] });
      queryClient.invalidateQueries({ queryKey: ['holidays'] });
      queryClient.invalidateQueries({ queryKey: ['attendance'] });
      queryClient.invalidateQueries({ queryKey: ['policies'] });
    },
  });
}

export function useProcessPayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (paymentData) => {
      const res = await authFetch('/api/payroll/pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(paymentData),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to process payment');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payroll'] });
      queryClient.invalidateQueries({ queryKey: ['payments'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useGetRecentTransactions(filters = {}, options = {}) {
  const params = new URLSearchParams();
  if (filters.month) params.set('month', filters.month);
  if (filters.year) params.set('year', filters.year);
  if (filters.search) params.set('search', filters.search);
  if (filters.page) params.set('page', filters.page);
  if (filters.limit) params.set('limit', filters.limit);

  return useQuery({
    queryKey: ['payroll', 'transactions', filters.month, filters.year, filters.search, filters.page, filters.limit],
    queryFn: async () => {
      const res = await authFetch(`/api/payroll/transactions?${params.toString()}`);
      if (!res.ok) return { transactions: [], total: 0 };
      return res.json();
    },
    enabled: options.enabled !== undefined ? !!options.enabled : true,
    retry: false,
    ...options,
  });
}

export function useGetEmployeeMyPayroll(month) {
  return useQuery({
    queryKey: ['payroll', 'my-records', month],
    queryFn: async () => {
      const res = await authFetch(`/api/payroll/my-records?month=${encodeURIComponent(month || '')}`);
      if (!res.ok) return { records: [] };
      return res.json();
    },
  });
}

export function useAddPayrollAdjustment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (adjustmentData) => {
      const res = await authFetch('/api/payroll/adjustment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(adjustmentData),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to add adjustment');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payroll'] });
      queryClient.invalidateQueries({ queryKey: ['companyInfo'] });
      queryClient.invalidateQueries({ queryKey: ['holidays'] });
      queryClient.invalidateQueries({ queryKey: ['attendance'] });
      queryClient.invalidateQueries({ queryKey: ['policies'] });
    },
  });
}

export function useGetPayrollAdjustments(month, userId) {
  const params = new URLSearchParams();
  if (month) params.set('month', month);
  if (userId) params.set('userId', userId);

  return useQuery({
    queryKey: ['payroll', 'adjustments', month, userId],
    queryFn: async () => {
      const res = await authFetch(`/api/payroll/adjustments?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to fetch adjustments');
      return res.json();
    },
  });
}

export function useDeletePayrollAdjustment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (adjustmentId) => {
      const res = await authFetch(`/api/payroll/adjustment/${adjustmentId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to delete adjustment');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payroll'] });
      queryClient.invalidateQueries({ queryKey: ['companyInfo'] });
      queryClient.invalidateQueries({ queryKey: ['holidays'] });
      queryClient.invalidateQueries({ queryKey: ['attendance'] });
      queryClient.invalidateQueries({ queryKey: ['policies'] });
    },
  });
}

// ==========================================
// Attendance Report Queries & Email Dispatch
// ==========================================

export function useGetAttendanceReport(filters = {}, enabled = true) {
  const params = new URLSearchParams();
  if (filters.period) params.set('period', filters.period);
  if (filters.date) params.set('date', filters.date);
  if (filters.startDate) params.set('startDate', filters.startDate);
  if (filters.endDate) params.set('endDate', filters.endDate);
  if (filters.month) params.set('month', filters.month);
  if (filters.year) params.set('year', filters.year);
  if (filters.department && filters.department !== 'all') params.set('department', filters.department);
  if (filters.employeeId && filters.employeeId !== 'all') params.set('employeeId', filters.employeeId);
  if (filters.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters.search) params.set('search', filters.search);
  if (filters.page) params.set('page', String(filters.page));
  if (filters.limit) params.set('limit', String(filters.limit));

  return useQuery({
    queryKey: ['attendance', 'report', filters],
    queryFn: async () => {
      const res = await authFetch(`/api/attendance/report?${params.toString()}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to fetch attendance report');
      }
      return res.json();
    },
    enabled: enabled,
  });
}

export function useSendAttendanceReport() {
  return useMutation({
    mutationFn: async (payload) => {
      const res = await authFetch('/api/attendance/send-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to send attendance report');
      }
      return res.json();
    },
  });
}

export function usePreviewClearCompanyReports() {
  return useMutation({
    mutationFn: async (payload) => {
      const res = await authFetch('/api/company/reports/clear/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to preview report records');
      }
      return res.json();
    },
  });
}

export function useClearCompanyReports() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload) => {
      const res = await authFetch('/api/company/reports/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to clear report records');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['attendance', 'report'] });
      queryClient.invalidateQueries({ queryKey: ['payroll', 'report'] });
      queryClient.invalidateQueries({ queryKey: ['schedules', 'report'] });
      queryClient.invalidateQueries({ queryKey: ['projects', 'report'] });
      queryClient.invalidateQueries({ queryKey: ['sales', 'company'] });
    },
  });
}

// ==========================================
// Payment & Payroll Report Queries & Email Dispatch
// ==========================================

export function useGetPayrollReport(filters = {}, enabled = true) {
  const params = new URLSearchParams();
  if (filters.period) params.set('period', filters.period);
  if (filters.date) params.set('date', filters.date);
  if (filters.startDate) params.set('startDate', filters.startDate);
  if (filters.endDate) params.set('endDate', filters.endDate);
  if (filters.month) params.set('month', filters.month);
  if (filters.year) params.set('year', filters.year);
  if (filters.department && filters.department !== 'all') params.set('department', filters.department);
  if (filters.employeeId && filters.employeeId !== 'all') params.set('employeeId', filters.employeeId);
  if (filters.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters.search) params.set('search', filters.search);
  if (filters.page) params.set('page', String(filters.page));
  if (filters.limit) params.set('limit', String(filters.limit));

  return useQuery({
    queryKey: ['payroll', 'report', filters],
    queryFn: async () => {
      const res = await authFetch(`/api/payroll/report?${params.toString()}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to fetch payroll report');
      }
      return res.json();
    },
    enabled: enabled,
  });
}

export function useSendPayrollReport() {
  return useMutation({
    mutationFn: async (payload) => {
      const res = await authFetch('/api/payroll/send-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to send payroll report');
      }
      return res.json();
    },
  });
}

// ==========================================
// Schedules & Tasks Report Hooks
// ==========================================

export function useGetSchedulesReport(filters = {}, enabled = true) {
  const params = new URLSearchParams();
  if (filters.period) params.set('period', filters.period);
  if (filters.date) params.set('date', filters.date);
  if (filters.startDate) params.set('startDate', filters.startDate);
  if (filters.endDate) params.set('endDate', filters.endDate);
  if (filters.month) params.set('month', filters.month);
  if (filters.year) params.set('year', filters.year);
  if (filters.scope) params.set('scope', filters.scope);
  if (filters.department && filters.department !== 'all') params.set('department', filters.department);
  if (filters.employeeId && filters.employeeId !== 'all') params.set('employeeId', filters.employeeId);
  if (filters.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters.search) params.set('search', filters.search);
  if (filters.page) params.set('page', String(filters.page));
  if (filters.limit) params.set('limit', String(filters.limit));

  return useQuery({
    queryKey: ['tasks', 'report', filters],
    queryFn: async () => {
      const res = await authFetch(`/api/tasks/report?${params.toString()}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to fetch schedules report');
      }
      return res.json();
    },
    enabled: enabled,
  });
}

export function useGetProjectReport(filters = {}, enabled = true) {
  const params = new URLSearchParams();
  if (filters.period) params.set('period', filters.period);
  if (filters.date) params.set('date', filters.date);
  if (filters.startDate) params.set('startDate', filters.startDate);
  if (filters.endDate) params.set('endDate', filters.endDate);
  if (filters.month) params.set('month', filters.month);
  if (filters.year) params.set('year', filters.year);
  if (filters.department && filters.department !== 'all') params.set('department', filters.department);
  if (filters.employeeId && filters.employeeId !== 'all') params.set('employeeId', filters.employeeId);
  if (filters.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters.search) params.set('search', filters.search);
  if (filters.page) params.set('page', String(filters.page));
  if (filters.limit) params.set('limit', String(filters.limit));

  return useQuery({
    queryKey: ['projects', 'report', filters],
    queryFn: async () => {
      const res = await authFetch(`/api/projects/report?${params.toString()}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to fetch project report');
      }
      return res.json();
    },
    enabled: enabled,
  });
}

export function useSendProjectReport() {
  return useMutation({
    mutationFn: async (payload) => {
      const res = await authFetch('/api/projects/send-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to send project report');
      }
      return res.json();
    },
  });
}

export async function downloadCompanyReportExcel(reportType, filters = {}) {
  const endpointMap = {
    attendance: '/api/attendance/report',
    payments: '/api/payroll/report',
    payroll: '/api/payroll/report',
    schedules: '/api/tasks/report',
    tasks: '/api/tasks/report',
    projects: '/api/projects/report',
  };
  const endpoint = endpointMap[reportType] || '/api/attendance/report';
  const params = new URLSearchParams();
  params.set('format', 'xlsx');
  params.set('limit', 'all');
  if (filters.period) params.set('period', filters.period);
  if (filters.date) params.set('date', filters.date);
  if (filters.startDate) params.set('startDate', filters.startDate);
  if (filters.endDate) params.set('endDate', filters.endDate);
  if (filters.month) params.set('month', filters.month);
  if (filters.year) params.set('year', filters.year);
  if (filters.scope) params.set('scope', filters.scope);
  if (filters.department && filters.department !== 'all') params.set('department', filters.department);
  if (filters.employeeId && filters.employeeId !== 'all') params.set('employeeId', filters.employeeId);
  if (filters.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters.search) params.set('search', filters.search);

  const res = await authFetch(`${endpoint}?${params.toString()}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Failed to download Excel report');
  }
  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') || '';
  const match = /filename="?([^"]+)"?/i.exec(disposition);
  const filename = match?.[1] || `ReGen_${reportType}_Report.xlsx`;

  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
  return filename;
}

export function useSendSchedulesReport() {
  return useMutation({
    mutationFn: async (payload) => {
      const res = await authFetch('/api/tasks/send-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to send schedules report');
      }
      return res.json();
    },
  });
}

// ==========================================
// Policy Compliance & Acknowledgment Hooks
// ==========================================

export function useGetEmployeePolicyStatus() {
  const hasToken =
    typeof window !== 'undefined' && !!localStorage.getItem('auth_token');
  return useQuery({
    queryKey: ['policies', 'employee-status'],
    queryFn: async () => {
      const res = await authFetch('/api/policies/employee-status');
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to fetch policy status');
      }
      return res.json();
    },
    enabled: hasToken,
    retry: (failureCount, error) => {
      const msg = String(error?.message || '').toLowerCase();
      if (msg.includes('unauthorized') || msg.includes('token') || msg.includes('401')) {
        return false;
      }
      return failureCount < 2;
    },
    refetchInterval: () =>
      getIsOnline() &&
      typeof window !== 'undefined' &&
      !!localStorage.getItem('auth_token')
        ? 10000
        : false,
  });
}

export function useAcceptPolicy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (policyId) => {
      const res = await authFetch(`/api/policies/${policyId}/accept`, {
        method: 'POST',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to accept policy');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['policies'] });
    },
  });
}

export function useAcceptAllPolicies() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await authFetch('/api/policies/accept-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agreed: true }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to accept policies');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['policies'] });
    },
  });
}

export function useGetCompanyPolicies(enabled = true) {
  return useQuery({
    queryKey: ['policies', 'manage'],
    queryFn: async () => {
      const res = await authFetch('/api/policies');
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to load company policies');
      }
      return res.json();
    },
    enabled,
  });
}

export function useGetPublishedPolicies(enabled = true) {
  return useQuery({
    queryKey: ['policies', 'published'],
    queryFn: async () => {
      const res = await authFetch('/api/policies/published');
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to load published policies');
      }
      return res.json();
    },
    enabled,
  });
}

export function useCreateCompanyPolicy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload) => {
      const res = await authFetch('/api/policies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to create policy');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['policies'] });
    },
  });
}

export function useUpdateCompanyPolicy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ policyId, ...payload }) => {
      const res = await authFetch(`/api/policies/${policyId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to update policy');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['policies'] });
    },
  });
}

export function usePublishCompanyPolicy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ policyId, bumpVersion = false }) => {
      const res = await authFetch(`/api/policies/${policyId}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bumpVersion }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to publish policy');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['policies'] });
    },
  });
}

export function useDeleteCompanyPolicy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (policyId) => {
      const res = await authFetch(`/api/policies/${policyId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to delete policy');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['policies'] });
    },
  });
}

export function useDeclinePolicy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ policyId, reason }) => {
      const res = await authFetch(`/api/policies/${policyId}/decline`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to decline policy');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['policies'] });
    },
  });
}

export function useGetCompanyPolicyReviews() {
  return useQuery({
    queryKey: ['policies', 'reviews'],
    queryFn: async () => {
      const res = await authFetch('/api/policies/reviews');
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to fetch policy reviews');
      }
      return res.json();
    },
  });
}

export function useAllowEmployeeWorkForward() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ ackId, notes }) => {
      const res = await authFetch(`/api/policies/acknowledgments/${ackId}/allow`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to allow employee to work forward');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['policies'] });
    },
  });
}

// ==========================================
// Project Hooks (Company Schedule Segment)
// ==========================================

export function useGetProjects() {
  return useQuery({
    queryKey: ['projects'],
    queryFn: async () => {
      const res = await authFetch('/api/projects');
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to fetch projects');
      }
      return res.json();
    },
  });
}

export function useCreateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload) => {
      const res = await authFetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to create project');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useUpdateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...payload }) => {
      const res = await authFetch(`/api/projects/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to update project');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
  });
}

export function useDeleteProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const res = await authFetch(`/api/projects/${id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to delete project');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
  });
}

export function useCreateProjectTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ projectId, ...payload }) => {
      const res = await authFetch(`/api/projects/${projectId}/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to create project task');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

// ==========================================
// Sales Management Queries & Mutations
// ==========================================

export function useGetSalesSettings(options = {}) {
  return useQuery({
    queryKey: ['sales', 'settings'],
    queryFn: async () => {
      const res = await authFetch('/api/company/settings/sales');
      if (!res.ok) {
        return { enabled: false, allowEmployeeEdit: true, timezone: 'Asia/Kolkata' };
      }
      return res.json();
    },
    staleTime: 30 * 1000,
    ...options,
  });
}

export function useUpdateSalesSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload) => {
      const res = await authFetch('/api/company/settings/sales', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to update sales settings');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      queryClient.invalidateQueries({ queryKey: ['companyInfo'] });
    },
  });
}

export function useGetMySales({ month, year, page = 1, limit = 200 } = {}, options = {}) {
  return useQuery({
    queryKey: ['sales', 'my-sales', month, year, page, limit],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (month) params.set('month', String(month));
      if (year) params.set('year', String(year));
      params.set('page', String(page));
      params.set('limit', String(limit));
      const res = await authFetch(`/api/sales/my-sales?${params.toString()}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to fetch my sales');
      }
      return res.json();
    },
    ...options,
  });
}

export function useCreateSalesEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload) => {
      const res = await authFetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to create sales entry');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sales'] });
    },
  });
}

export function useUpdateSalesEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...payload }) => {
      const res = await authFetch(`/api/sales/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to update sales entry');
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sales'] });
    },
  });
}

export function useGetCompanySalesEmployees({ month, year, page = 1, limit = 100 } = {}, options = {}) {
  return useQuery({
    queryKey: ['sales', 'company-employees', month, year, page, limit],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (month) params.set('month', String(month));
      if (year) params.set('year', String(year));
      params.set('page', String(page));
      params.set('limit', String(limit));
      const res = await authFetch(`/api/sales/company/employees?${params.toString()}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to fetch company sales');
      }
      return res.json();
    },
    ...options,
  });
}

export function useGetCompanyEmployeeSales(employeeId, { month, year, page = 1, limit = 200 } = {}, options = {}) {
  return useQuery({
    queryKey: ['sales', 'company-employee-detail', employeeId, month, year, page, limit],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (month) params.set('month', String(month));
      if (year) params.set('year', String(year));
      params.set('page', String(page));
      params.set('limit', String(limit));
      const res = await authFetch(`/api/sales/company/employee/${encodeURIComponent(employeeId)}?${params.toString()}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to fetch employee sales');
      }
      return res.json();
    },
    enabled: Boolean(employeeId) && (options.enabled !== undefined ? options.enabled : true),
  });
}

export function useGetCompanySalesReports(filters = {}, options = {}) {
  const params = new URLSearchParams();
  if (filters.period) params.set('period', filters.period);
  if (filters.allTime || filters.period === 'all') {
    params.set('allTime', 'true');
  } else if (filters.fullYear || filters.period === 'year') {
    params.set('fullYear', 'true');
    if (filters.year) params.set('year', String(filters.year));
  } else {
    if (filters.date) params.set('date', filters.date);
    if (filters.startDate) params.set('startDate', filters.startDate);
    if (filters.endDate) params.set('endDate', filters.endDate);
    if (filters.month) params.set('month', String(filters.month));
    if (filters.year) params.set('year', String(filters.year));
  }
  if (filters.employeeId && filters.employeeId !== 'all') params.set('employeeId', filters.employeeId);
  if (filters.department && filters.department !== 'all') params.set('department', filters.department);
  if (filters.search) params.set('search', filters.search);
  if (filters.productName) params.set('productName', filters.productName);
  params.set('page', String(filters.page || 1));
  params.set('limit', String(filters.limit || 100));

  return useQuery({
    queryKey: ['sales', 'company-reports', filters],
    queryFn: async () => {
      const res = await authFetch(`/api/sales/company/reports?${params.toString()}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to fetch sales report');
      }
      return res.json();
    },
    ...options,
  });
}

export async function downloadCompanySalesExcel(filters = {}) {
  const params = new URLSearchParams();
  if (filters.period) params.set('period', filters.period);
  if (filters.allTime || filters.period === 'all') {
    params.set('allTime', 'true');
  } else if (filters.fullYear || filters.period === 'year') {
    params.set('fullYear', 'true');
    if (filters.year) params.set('year', String(filters.year));
  } else {
    if (filters.date) params.set('date', filters.date);
    if (filters.startDate) params.set('startDate', filters.startDate);
    if (filters.endDate) params.set('endDate', filters.endDate);
    if (filters.month) params.set('month', String(filters.month));
    if (filters.year) params.set('year', String(filters.year));
  }
  if (filters.employeeId && filters.employeeId !== 'all') params.set('employeeId', filters.employeeId);
  if (filters.department && filters.department !== 'all') params.set('department', filters.department);
  if (filters.search) params.set('search', filters.search);
  if (filters.productName) params.set('productName', filters.productName);

  const res = await authFetch(`/api/sales/company/export?${params.toString()}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Failed to export sales Excel');
  }
  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') || '';
  const match = /filename="?([^"]+)"?/i.exec(disposition);
  const filename = match?.[1] || 'ReGen_Sales_Report.xlsx';

  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
  return filename;
}

// ==========================================
// Subscription, Billing & Super Admin Ledger
// ==========================================

export function useGetSubscriptionStatus(options = {}) {
  return useQuery({
    queryKey: ['subscription', 'status'],
    queryFn: async () => {
      const res = await authFetch('/api/subscription/status');
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to load subscription status');
      }
      return res.json();
    },
    staleTime: 30 * 1000,
    ...options,
  });
}

export function useActivateFreeTrial() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await authFetch('/api/subscription/activate-trial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to activate free trial');
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['subscription'] });
    },
  });
}

export function useCreateSubscriptionOrder() {
  return useMutation({
    mutationFn: async ({ planCode }) => {
      const res = await authFetch('/api/subscription/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to create payment order');
      return data;
    },
  });
}

export function useVerifySubscriptionPayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload) => {
      const res = await authFetch('/api/subscription/verify-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Payment verification failed');
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['subscription'] });
    },
  });
}

export function useRecordPaymentFailure() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload) => {
      const res = await authFetch('/api/subscription/payment-failed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return res.json().catch(() => ({}));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['subscription'] });
    },
  });
}

export function useGetSubscriptionHistory(options = {}) {
  return useQuery({
    queryKey: ['subscription', 'history'],
    queryFn: async () => {
      const res = await authFetch('/api/subscription/history');
      if (!res.ok) throw new Error('Failed to load subscription history');
      return res.json();
    },
    ...options,
  });
}

export function useGetSubscriptionTransactions(page = 1, limit = 25, options = {}) {
  return useQuery({
    queryKey: ['subscription', 'transactions', page, limit],
    queryFn: async () => {
      const res = await authFetch(`/api/subscription/transactions?page=${page}&limit=${limit}`);
      if (!res.ok) throw new Error('Failed to load transactions');
      return res.json();
    },
    ...options,
  });
}

export function useGetSubscriptionInvoices(page = 1, limit = 25, options = {}) {
  return useQuery({
    queryKey: ['subscription', 'invoices', page, limit],
    queryFn: async () => {
      const res = await authFetch(`/api/subscription/invoices?page=${page}&limit=${limit}`);
      if (!res.ok) throw new Error('Failed to load invoices');
      return res.json();
    },
    ...options,
  });
}

export function useGetSubscriptionBillingCycles(options = {}) {
  return useQuery({
    queryKey: ['subscription', 'billing-cycles'],
    queryFn: async () => {
      const res = await authFetch('/api/subscription/billing-cycles');
      if (!res.ok) throw new Error('Failed to load billing cycles');
      return res.json();
    },
    ...options,
  });
}

export function useGetSuperAdminSubDashboard(options = {}) {
  return useQuery({
    queryKey: ['superadmin-sub', 'dashboard'],
    queryFn: async () => {
      const res = await authFetch('/api/superadmin/subscriptions/dashboard');
      if (!res.ok) throw new Error('Failed to load Super Admin subscription dashboard');
      return res.json();
    },
    ...options,
  });
}

export function useGetSuperAdminSubCompanies({ page = 1, limit = 25, search = '', status = 'all' } = {}, options = {}) {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (search) params.set('search', search);
  if (status && status !== 'all') params.set('status', status);
  return useQuery({
    queryKey: ['superadmin-sub', 'companies', page, limit, search, status],
    queryFn: async () => {
      const res = await authFetch(`/api/superadmin/subscriptions/companies?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to load company subscriptions');
      return res.json();
    },
    ...options,
  });
}

export function useGetSuperAdminSubTransactions(filters = {}, options = {}) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '' && v !== 'all') {
      params.set(k, String(v));
    }
  });
  return useQuery({
    queryKey: ['superadmin-sub', 'transactions', filters],
    queryFn: async () => {
      const res = await authFetch(`/api/superadmin/subscriptions/transactions?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to load transactions');
      return res.json();
    },
    ...options,
  });
}

export function useGetSuperAdminCompanySubHistory(companyId, options = {}) {
  return useQuery({
    queryKey: ['superadmin-sub', 'company-history', companyId],
    queryFn: async () => {
      const res = await authFetch(`/api/superadmin/subscriptions/company/${encodeURIComponent(companyId)}`);
      if (!res.ok) throw new Error('Failed to load company subscription history');
      return res.json();
    },
    enabled: Boolean(companyId) && (options.enabled !== undefined ? options.enabled : true),
  });
}

export function useGetSuperAdminRevenueReport(granularity = 'monthly', filters = {}, options = {}) {
  const params = new URLSearchParams({ granularity });
  if (filters.startDate) params.set('startDate', filters.startDate);
  if (filters.endDate) params.set('endDate', filters.endDate);
  return useQuery({
    queryKey: ['superadmin-sub', 'revenue', granularity, filters],
    queryFn: async () => {
      const res = await authFetch(`/api/superadmin/subscriptions/reports/revenue?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to load revenue report');
      return res.json();
    },
    ...options,
  });
}

export async function downloadSuperAdminTransactionsExport(filters = {}, format = 'xlsx') {
  const params = new URLSearchParams({ format });
  Object.entries(filters).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '' && v !== 'all') {
      params.set(k, String(v));
    }
  });
  const res = await authFetch(`/api/superadmin/subscriptions/transactions/export?${params.toString()}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Export failed');
  }
  const blob = await res.blob();
  const filename = format === 'csv' ? 'ReGen_Subscription_Transactions.csv' : 'ReGen_Subscription_Transactions.xlsx';
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
  return filename;
}

// === WORK FROM HOME (WFH) HOOKS ===
export function useGetWfhSettings(enabled = true) {
  return useQuery({
    queryKey: ['wfh', 'settings', getQueryPortalScope()],
    enabled,
    queryFn: async () => {
      const res = await authFetch('/api/wfh/settings');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to load WFH settings');
      return data;
    },
    staleTime: 30 * 1000,
  });
}

export function useUpdateWfhSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (enabled) => {
      const res = await authFetch('/api/wfh/settings', {
        method: 'PUT',
        body: JSON.stringify({ enabled: Boolean(enabled) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to update WFH settings');
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['wfh'] });
    },
  });
}

export function useGetMyWfhRequests(enabled = true) {
  return useQuery({
    queryKey: ['wfh', 'my-requests', getQueryPortalScope()],
    enabled,
    queryFn: async () => {
      const res = await authFetch('/api/wfh/my-requests');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to load your WFH requests');
      return data;
    },
    refetchInterval: () => (getIsOnline() ? 30000 : false),
  });
}

export function useGetMyWfhStatus(enabled = true) {
  return useQuery({
    queryKey: ['wfh', 'my-status', getQueryPortalScope()],
    enabled,
    queryFn: async () => {
      const res = await authFetch('/api/wfh/my-status');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to check WFH status');
      return data;
    },
    refetchInterval: () => (getIsOnline() ? 30000 : false),
  });
}

export function useSubmitWfhRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ startDate, endDate, reason }) => {
      const res = await authFetch('/api/wfh/request', {
        method: 'POST',
        body: JSON.stringify({ startDate, endDate, reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to submit WFH request');
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['wfh'] });
    },
  });
}

export function useSubmitWfhExtension() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ requestId, requestedEndDate, reason }) => {
      const res = await authFetch(`/api/wfh/${encodeURIComponent(requestId)}/extension`, {
        method: 'POST',
        body: JSON.stringify({ requestedEndDate, reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to submit WFH extension');
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['wfh'] });
    },
  });
}

export function useGetCompanyWfhRequests(enabled = true) {
  return useQuery({
    queryKey: ['wfh', 'company-requests', getQueryPortalScope()],
    enabled,
    queryFn: async () => {
      const res = await authFetch('/api/wfh/company/requests');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to load company WFH requests');
      return data;
    },
    refetchInterval: () => (getIsOnline() ? 20000 : false),
  });
}

export function useApproveWfhRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (requestId) => {
      const res = await authFetch(`/api/wfh/${encodeURIComponent(requestId)}/approve`, {
        method: 'PUT',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to approve WFH request');
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['wfh'] });
    },
  });
}

export function useRejectWfhRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ requestId, rejectionReason = '' }) => {
      const res = await authFetch(`/api/wfh/${encodeURIComponent(requestId)}/reject`, {
        method: 'PUT',
        body: JSON.stringify({ rejectionReason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to reject WFH request');
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['wfh'] });
    },
  });
}

export function useApproveWfhExtension() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (requestId) => {
      const res = await authFetch(`/api/wfh/${encodeURIComponent(requestId)}/extension/approve`, {
        method: 'PUT',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to approve WFH extension');
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['wfh'] });
    },
  });
}

export function useRejectWfhExtension() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ requestId, rejectionReason = '' }) => {
      const res = await authFetch(`/api/wfh/${encodeURIComponent(requestId)}/extension/reject`, {
        method: 'PUT',
        body: JSON.stringify({ rejectionReason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to reject WFH extension');
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['wfh'] });
    },
  });
}







export function useAssignWfhByOwner() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ employeeId, startDate, endDate, immediate = false, reason = '' }) => {
      const res = await authFetch('/api/wfh/company/assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ employeeId, startDate, endDate, immediate, reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to assign WFH');
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['wfh'] });
    },
  });
}

export function useExtendWfhByOwner() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ requestId, endDate, reason = '' }) => {
      const res = await authFetch(`/api/wfh/${encodeURIComponent(requestId)}/company/extend`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endDate, reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to extend WFH');
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['wfh'] });
    },
  });
}

export function useExtendSuperAdminCompanySubscription() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ companyId, planCode, durationValue, durationUnit, note, idempotencyKey }) => {
      const token =
        (typeof window !== 'undefined' && (localStorage.getItem('sa_auth_token') || localStorage.getItem('auth_token'))) ||
        '';
      const res = await authFetch(`/api/superadmin/subscriptions/companies/${encodeURIComponent(companyId)}/extend`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-portal-view': 'superadmin',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ planCode, durationValue, durationUnit, note, idempotencyKey }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to extend subscription');
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['superadmin'] });
      qc.invalidateQueries({ queryKey: ['companies'] });
    },
  });
}
