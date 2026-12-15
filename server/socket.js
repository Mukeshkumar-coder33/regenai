/**
 * Socket.IO server setup for real-time data synchronization & WebRTC signaling.
 *
 * Channels (rooms) are strictly role- & company-scoped:
 *   company:<companyId> — all users in a company get company events
 *   global              — SuperAdmin sees platform monitoring events
 *   user:<userId>       — targeted direct messages, 1:1 calls, notifications (across all user ID aliases)
 *   meeting:<meetingId> — authorized group voice/video call room (WebRTC Mesh)
 */
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from './models/User.js';
import SuperAdmin from './models/SuperAdmin.js';
import Conversation from './models/Conversation.js';
import DirectMessage from './models/DirectMessage.js';
import Message from './models/Message.js';
import Notification from './models/Notification.js';
import CallSession, { TERMINAL_CALL_STATES, isValidCallTransition } from './models/CallSession.js';
import {
  resolveMessengerActor,
  canCommunicate,
  canAccessConversation,
  normalizeId,
} from './utils/messengerAuth.js';
import { sendFcmPushToUsers } from './utils/fcmPush.js';
import { createCorrelationId, logCommEvent } from './utils/commLogger.js';

let io = null;

const CALL_RING_TIMEOUT_MS = 45000;

// In-memory active 1:1 calls cache + timeout handles backed by MongoDB CallSession
const activeCalls = new Map(); // callId -> call object
const callTimeoutHandles = new Map(); // callId -> NodeJS.Timeout

// In-memory active group/team meetings ACL cache for strict room authorization
const activeMeetings = new Map();

// In-memory online user tracking (userId -> Set<socket.id>)
const onlineUserSockets = new Map();

// Per-socket active conversation tracking (socket.id -> { userId, conversationId })
// Prevents one device/tab disconnect from clearing another device's active chat!
const socketActiveConversations = new Map();
const socketActiveTeamChannels = new Map();

/**
 * Return whether any connected socket for [userId] is actively viewing [conversationId].
 */
export function isUserActiveInConversation(userId, conversationId) {
  if (!userId || !conversationId) return false;
  const uid = String(userId).trim().toLowerCase();
  const cid = String(conversationId);
  for (const entry of socketActiveConversations.values()) {
    if (String(entry.userId).trim().toLowerCase() === uid && entry.conversationId === cid) {
      return true;
    }
  }
  return false;
}

/**
 * Return whether any connected socket for [userId] is actively viewing [companyId] Team Channel.
 */
export function isUserActiveInTeamChannel(userId, companyId) {
  if (!userId || !companyId) return false;
  const uid = String(userId).trim().toLowerCase();
  const compId = String(companyId);
  for (const entry of socketActiveTeamChannels.values()) {
    if (String(entry.userId).trim().toLowerCase() === uid && entry.companyId === compId) {
      return true;
    }
  }
  return false;
}

/**
 * Return the set of currently connected userIds.
 */
export function getOnlineUserIds() {
  return new Set(onlineUserSockets.keys());
}

/**
 * Return redacted communication diagnostics for debugging.
 */
export function getSocketDiagnostics() {
  const connectedUsers = {};
  for (const [uid, sockSet] of onlineUserSockets.entries()) {
    connectedUsers[uid] = sockSet.size;
  }
  const activeCallStates = [];
  for (const c of activeCalls.values()) {
    activeCallStates.push({
      callId: c.callId,
      correlationId: c.correlationId,
      state: c.state || c.actionStatus,
      mediaType: c.mediaType,
      startedAt: c.startedAt,
    });
  }
  return {
    initialized: io !== null,
    onlineUserCount: onlineUserSockets.size,
    totalSockets: io ? io.engine.clientsCount : 0,
    connectedUsers,
    activeCallsCount: activeCalls.size,
    activeCalls: activeCallStates,
    activeMeetingsCount: activeMeetings.size,
  };
}

/**
 * Resolve all socket room aliases for a given user identifier (User or SuperAdmin).
 */
async function resolveUserRooms(identifier, options = {}) {
  const rooms = new Set();
  if (!identifier) return rooms;
  const strId = String(identifier).trim();
  const targetRole = String(options?.targetRole || '').trim().toLowerCase();
  const prefix = targetRole === 'param' ? 'sa:' : targetRole === 'user' ? 'usr:' : 'user:';
  rooms.add(`${prefix}${strId}`);
  try {
    const isOid = mongoose.isValidObjectId(strId);
    const queryUser = targetRole !== 'param';
    const querySa = targetRole !== 'user';
    const [u, sa] = await Promise.all([
      queryUser
        ? User.findOne({
            $or: [
              { userId: strId },
              { StaffId: strId },
              { username: strId },
              ...(isOid ? [{ _id: new mongoose.Types.ObjectId(strId) }] : []),
            ],
          }).select('_id userId StaffId username companyId').lean()
        : Promise.resolve(null),
      querySa
        ? SuperAdmin.findOne({
            $or: [
              { adminId: strId },
              { username: strId },
              ...(isOid ? [{ _id: new mongoose.Types.ObjectId(strId) }] : []),
            ],
          }).select('_id adminId username').lean()
        : Promise.resolve(null),
    ]);

    if (u) {
      if (u.userId) rooms.add(`${prefix}${u.userId}`);
      if (u.StaffId) rooms.add(`${prefix}${u.StaffId}`);
      if (u._id) rooms.add(`${prefix}${u._id.toString()}`);
      if (u.username) rooms.add(`${prefix}${u.username}`);
    }
    if (sa) {
      if (sa.adminId) rooms.add(`${prefix}${sa.adminId}`);
      if (sa._id) rooms.add(`${prefix}${sa._id.toString()}`);
      if (sa.username) rooms.add(`${prefix}${sa.username}`);
    }
  } catch (_) {}
  return rooms;
}

/**
 * Broadcast an event to multiple candidate rooms with automatic Socket.IO deduplication.
 */
function broadcastToRooms(roomSet, event, payload) {
  if (!io || !roomSet || roomSet.size === 0) return;
  let broadcaster = io;
  for (const r of roomSet) {
    broadcaster = broadcaster.to(r);
  }
  broadcaster.emit(event, payload);
}

function clearCallTimer(callId) {
  const t = callTimeoutHandles.get(callId);
  if (t) {
    clearTimeout(t);
    callTimeoutHandles.delete(callId);
  }
}

const _callTransitionLocks = new Map();

async function withCallTransitionLock(callId, task) {
  const prev = _callTransitionLocks.get(callId) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  const chained = prev.catch(() => {}).then(() => current);
  _callTransitionLocks.set(callId, chained);
  await prev.catch(() => {});
  try {
    return await task();
  } finally {
    release();
    if (_callTransitionLocks.get(callId) === chained) {
      _callTransitionLocks.delete(callId);
    }
  }
}

async function resolveDirectConversationId(userA, userB, options = {}) {
  try {
    const a = normalizeId(userA);
    const b = normalizeId(userB);
    if (!a || !b || a === b) return '';
    const participants = [a, b].sort();
    const scopeHint = options.scope || ((options.callerRole === 'param' || options.recipientRole === 'param') ? 'superadmin_owners' : '');
    const query = {
      isGroup: { $ne: true },
      participants: { $all: participants, $size: 2 },
      ...(scopeHint ? { scope: scopeHint } : {}),
    };
    const convo = await Conversation.findOne(query)
      .sort({ updatedAt: -1 })
      .select('_id')
      .lean();
    return convo?._id ? convo._id.toString() : '';
  } catch {
    return '';
  }
}

function formatCallDurationLabel(seconds) {
  const secs = Math.max(0, Math.round(Number(seconds) || 0));
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function computeCallDurationSeconds(call) {
  if (!call?.acceptedAt) return 0;
  const start = new Date(call.acceptedAt).getTime();
  const end = call.endedAt ? new Date(call.endedAt).getTime() : Date.now();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.round((end - start) / 1000);
}

/**
 * Persist an idempotent WhatsApp-style call history message in DirectMessage
 * and broadcast `dm:change` to participants.
 */
async function recordDirectCallHistoryMessage(call, status, roomsSet = null) {
  try {
    if (!call?.callId || !call?.callerId || !call?.recipientId) return null;
    const isSaCall = call.callerRole === 'param' || call.recipientRole === 'param';
    const scope = isSaCall ? 'superadmin_owners' : 'company';
    const scopedCompanyId = scope === 'company' ? (call.companyId || null) : null;
    let conversationId = await resolveDirectConversationId(call.callerId, call.recipientId, {
      scope,
      callerRole: call.callerRole,
      recipientRole: call.recipientRole,
    });
    if (!conversationId) {
      const a = normalizeId(call.callerId);
      const b = normalizeId(call.recipientId);
      if (!a || !b || a === b) return null;
      const participants = [a, b].sort();
      const directKey = `${scope}:${scopedCompanyId ? String(scopedCompanyId) : 'global'}:${participants.join('|')}`;
      const upsertedConvo = await Conversation.findOneAndUpdate(
        { directKey },
        {
          $setOnInsert: {
            ...(scopedCompanyId ? { companyId: scopedCompanyId } : {}),
            participants,
            isGroup: false,
            directKey,
            scope,
            createdBy: a,
          },
        },
        { upsert: true, new: true }
      );
      conversationId = upsertedConvo._id.toString();
    }

    const mediaType = call.mediaType === 'video' ? 'video' : 'voice';
    const icon = mediaType === 'video' ? '📹' : '📞';
    const labelBase = mediaType === 'video' ? 'Video call' : 'Voice call';
    const durationSeconds = status === 'ended' ? computeCallDurationSeconds(call) : 0;

    let content = `${icon} ${labelBase}`;
    if (status === 'ended') {
      content = `${icon} ${labelBase} • ${formatCallDurationLabel(durationSeconds)}`;
    } else if (status === 'missed') {
      content = `${icon} Missed ${mediaType} call`;
    } else if (status === 'rejected') {
      content = `${icon} ${labelBase} declined`;
    } else if (status === 'cancelled') {
      content = `${icon} ${labelBase} cancelled`;
    }

    const clientMessageId = `call-event-${call.callId}`;
    const existing = await DirectMessage.findOne({ clientMessageId }).lean();
    if (existing) return existing;

    const upsertRes = await DirectMessage.findOneAndUpdate(
      { clientMessageId },
      {
        $setOnInsert: {
          conversationId,
          companyId: scopedCompanyId,
          senderId: call.callerId,
          senderName: call.callerName || 'Someone',
          content,
          iv: '',
          encrypted: false,
          messageType: 'call',
          callMeta: {
            callId: call.callId,
            mediaType,
            status,
            durationSeconds,
            callerId: call.callerId,
            recipientId: call.recipientId,
            isGroup: false,
          },
          clientMessageId,
          attachments: [],
          readBy: [call.callerId],
        },
      },
      { upsert: true, new: true, includeResultMetadata: true }
    );
    const msg = upsertRes?.value || upsertRes;
    if (upsertRes?.lastErrorObject?.updatedExisting === true) {
      return msg;
    }

    const serializedMsg = msg?.toObject ? msg.toObject() : { ...msg };
    serializedMsg.conversationId = conversationId;
    const payload = { action: 'create', conversationId, message: serializedMsg };
    if (roomsSet && roomsSet.size > 0) {
      broadcastToRooms(roomsSet, 'dm:change', payload);
    } else {
      const [cRooms, rRooms] = await Promise.all([
        resolveUserRooms(call.callerId),
        resolveUserRooms(call.recipientId),
      ]);
      broadcastToRooms(new Set([...cRooms, ...rRooms]), 'dm:change', payload);
    }
    return msg;
  } catch (err) {
    logCommEvent('call:history_record_error', { callId: call?.callId, error: err.message });
    return null;
  }
}

/**
 * Persist an idempotent call history message for group calls / team meetings.
 */
async function recordMeetingHistoryMessage(meeting) {
  try {
    if (!meeting?.meetingId) return null;
    const durationSeconds = meeting.createdAt
      ? Math.max(0, Math.round((Date.now() - Number(meeting.createdAt)) / 1000))
      : 0;
    const mediaType = meeting.mediaType === 'voice' ? 'voice' : 'video';
    const isGroupConvo = Boolean(meeting.conversationId && mongoose.isValidObjectId(meeting.conversationId));
    const titleLabel = meeting.title || (mediaType === 'voice' ? 'Group Voice Call' : 'Team Meeting');
    const content = `👥 ${titleLabel} • ${formatCallDurationLabel(durationSeconds)}`;
    const callMeta = {
      callId: meeting.meetingId,
      meetingId: meeting.meetingId,
      mediaType,
      status: 'ended',
      durationSeconds,
      callerId: meeting.hostId,
      isGroup: true,
    };

    if (isGroupConvo) {
      const clientMessageId = `call-event-${meeting.meetingId}`;
      const existing = await DirectMessage.findOne({ clientMessageId }).lean();
      if (existing) return existing;
      const upsertRes = await DirectMessage.findOneAndUpdate(
        { clientMessageId },
        {
          $setOnInsert: {
            conversationId: meeting.conversationId,
            companyId: meeting.companyId || null,
            senderId: meeting.hostId,
            senderName: meeting.hostName || 'Team Lead',
            content,
            iv: '',
            encrypted: false,
            messageType: 'call',
            callMeta,
            clientMessageId,
            attachments: [],
            readBy: [meeting.hostId],
          },
        },
        { upsert: true, new: true, includeResultMetadata: true }
      );
      const msg = upsertRes?.value || upsertRes;
      if (upsertRes?.lastErrorObject?.updatedExisting === true) {
        return msg;
      }
      const userIds = Array.from(meeting.allowedUserIds || []);
      const roomSets = await Promise.all(userIds.map((uid) => resolveUserRooms(uid)));
      const allRooms = new Set();
      for (const rSet of roomSets) {
        for (const r of rSet) allRooms.add(r);
      }
      const serializedMsg = msg?.toObject ? msg.toObject() : { ...msg };
      serializedMsg.conversationId = meeting.conversationId;
      broadcastToRooms(allRooms, 'dm:change', {
        action: 'create',
        conversationId: meeting.conversationId,
        message: serializedMsg,
      });
      return msg;
    }

    if (meeting.companyId) {
      const messageId = `call-event-${meeting.meetingId}`;
      const existing = await Message.findOne({ messageId }).lean();
      if (existing) return existing;
      const msg = await Message.findOneAndUpdate(
        { messageId },
        {
          $setOnInsert: {
            messageId,
            id: messageId,
            companyId: meeting.companyId,
            senderId: meeting.hostId,
            senderName: meeting.hostName || 'Team Lead',
            content,
            timestamp: new Date().toISOString(),
            messageType: 'call',
            callMeta,
            attachments: [],
          },
        },
        { upsert: true, new: true }
      );
      const serializedMsg = msg?.toObject ? msg.toObject() : { ...msg };
      emitToCompany('message:change', meeting.companyId, { action: 'create', message: serializedMsg });
      return msg;
    }
    return null;
  } catch (err) {
    logCommEvent('meeting:history_record_error', { meetingId: meeting?.meetingId, error: err.message });
    return null;
  }
}

async function transitionCallSession(callId, toState, updates = {}) {
  if (!callId) return { ok: false, reason: 'missing_call_id', call: null };
  return withCallTransitionLock(callId, async () => {
    let memCall = activeCalls.get(callId);
    let dbCall = null;

    if (!memCall) {
      dbCall = await CallSession.findOne({ callId }).lean();
      if (dbCall) {
        memCall = {
          callId: dbCall.callId,
          correlationId: dbCall.correlationId,
          callerId: dbCall.callerId,
          callerName: dbCall.callerName,
          callerRole: dbCall.callerRole || '',
          recipientId: dbCall.recipientId,
          recipientName: dbCall.recipientName,
          recipientRole: dbCall.recipientRole || '',
          companyId: dbCall.companyId,
          mediaType: dbCall.mediaType,
          offer: dbCall.offer,
          answer: dbCall.answer,
          state: dbCall.state,
          actionStatus: dbCall.state === 'accepted' ? 'accepted' : 'pending',
          startedAt: dbCall.initiatedAt ? new Date(dbCall.initiatedAt).getTime() : Date.now(),
          expiresAt: dbCall.expiresAt ? new Date(dbCall.expiresAt).getTime() : Date.now() + CALL_RING_TIMEOUT_MS,
        };
      }
    }

    if (!memCall) {
      return { ok: false, reason: 'not_found', call: null };
    }

    const fromState = memCall.state || 'initiated';
    if (TERMINAL_CALL_STATES.has(fromState) || !isValidCallTransition(fromState, toState)) {
      return { ok: false, reason: `invalid_transition:${fromState}->${toState}`, call: memCall };
    }

    Object.assign(memCall, updates, { state: toState });
    if (toState === 'accepted') {
      memCall.actionStatus = 'accepted';
      memCall.acceptedAt = memCall.acceptedAt || new Date().toISOString();
    }
    if (TERMINAL_CALL_STATES.has(toState)) {
      clearCallTimer(callId);
      activeCalls.delete(callId);
    } else {
      activeCalls.set(callId, memCall);
    }

    const dbSet = {
      state: toState,
      ...updates,
      ...(toState === 'ringing' ? { ringingAt: new Date() } : {}),
      ...(toState === 'accepted' ? { acceptedAt: new Date() } : {}),
      ...(TERMINAL_CALL_STATES.has(toState) ? { endedAt: new Date() } : {}),
    };

    await CallSession.updateOne({ callId }, { $set: dbSet }).catch(() => {});

    logCommEvent('call:state_transition', {
      callId,
      correlationId: memCall.correlationId,
      from: fromState,
      to: toState,
      callerId: memCall.callerId,
      recipientId: memCall.recipientId,
    });

    return { ok: true, call: memCall, previousState: fromState };
  });
}

function scheduleCallTimeout(callId) {
  clearCallTimer(callId);
  const handle = setTimeout(async () => {
    try {
      callTimeoutHandles.delete(callId);
      const res = await transitionCallSession(callId, 'missed', { reason: 'timeout' });
      if (!res.ok || !res.call) return;
      const call = res.call;

      logCommEvent('call:timeout', {
        callId,
        correlationId: call.correlationId,
        callerId: call.callerId,
        recipientId: call.recipientId,
      });

      await Notification.updateOne(
        { id: `call-notif-${callId}` },
        { $set: { actionStatus: 'missed', read: true } }
      ).catch(() => {});

      const [callerRooms, recipientRooms] = await Promise.all([
        resolveUserRooms(call.callerId, call.callerRole ? { targetRole: call.callerRole } : {}),
        resolveUserRooms(call.recipientId, call.recipientRole ? { targetRole: call.recipientRole } : {}),
      ]);
      const allRooms = new Set([...callerRooms, ...recipientRooms]);

      broadcastToRooms(allRooms, 'call:state', {
        callId,
        correlationId: call.correlationId,
        state: 'missed',
        reason: 'timeout',
      });
      broadcastToRooms(allRooms, 'call:cancelled', {
        callId,
        correlationId: call.correlationId,
        callerId: call.callerId,
        reason: 'timeout',
        wasPending: true,
      });
      broadcastToRooms(allRooms, 'call:ended', {
        callId,
        correlationId: call.correlationId,
        endedBy: 'system',
        reason: 'timeout',
        wasPending: true,
      });

      await Promise.all([
        sendFcmPushToUsers({
          userIds: Array.from(recipientRooms).map((r) => r.replace(/^(user|sa|usr):/, '')),
          targetRole: call.recipientRole || undefined,
          dataOnly: true,
          highPriority: true,
          correlationId: call.correlationId,
          ttlSeconds: 30,
          data: {
            type: 'call_cancelled',
            callId,
            reason: 'timeout',
            callerId: call.callerId,
            callerName: call.callerName || 'Someone',
            mediaType: call.mediaType || 'voice',
          },
        }),
      ]);

      const conversationId = await resolveDirectConversationId(call.callerId, call.recipientId);
      const missedNotifId = `missed-${callId}`;
      const missedNotifData = {
        id: missedNotifId,
        companyId: call.companyId || null,
        userId: call.recipientId,
        title: `Missed ${call.mediaType === 'video' ? 'Video' : 'Voice'} Call`,
        message: `${call.callerName || 'Someone'} called you`,
        type: 'missed_call',
        senderId: call.callerId,
        senderName: call.callerName || 'Someone',
        callId,
        conversationId,
        metadata: {
          mediaType: call.mediaType || 'voice',
          callId,
          callerId: call.callerId,
          conversationId,
          reason: 'timeout',
        },
        createdAt: new Date().toISOString(),
        read: false,
      };
      const missedNotif = await Notification.findOneAndUpdate(
        { id: missedNotifId },
        { $setOnInsert: missedNotifData },
        { upsert: true, new: true }
      ).catch(() => new Notification(missedNotifData));
      broadcastToRooms(recipientRooms, 'notification:new', missedNotif);
      void recordDirectCallHistoryMessage(call, 'missed', allRooms);

      await sendFcmPushToUsers({
        userIds: Array.from(recipientRooms).map((r) => r.replace(/^(user|sa|usr):/, '')),
        targetRole: call.recipientRole || undefined,
        title: missedNotifData.title,
        body: missedNotifData.message,
        channelId: 'regen_missed_calls_v2',
        highPriority: true,
        dataOnly: false,
        correlationId: call.correlationId,
        data: {
          type: 'missed_call',
          notificationId: missedNotifId,
          callId,
          callerId: call.callerId,
          callerName: call.callerName || 'Someone',
          mediaType: call.mediaType || 'voice',
          conversationId,
        },
      });
    } catch (err) {
      logCommEvent('call:timeout_error', { callId, error: err.message });
    }
  }, CALL_RING_TIMEOUT_MS);

  if (typeof handle.unref === 'function') handle.unref();
  callTimeoutHandles.set(callId, handle);
}

/**
 * Initialise Socket.IO on an existing HTTP server.
 * Call once from index.js after `app.listen()`.
 */
export function initSocketIO(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
    path: '/ws', // matches website frontend & Flutter
    transports: ['websocket', 'polling'],
    pingInterval: 20000,
    pingTimeout: 20000,
    allowEIO3: true,
    connectionStateRecovery: {
      maxDisconnectionDuration: 2 * 60 * 1000,
      skipMiddlewares: false,
    },
  });

  // ── Auth middleware ──────────────────────────────────────────────
  io.use(async (socket, next) => {
    const corr = createCorrelationId('auth');
    try {
      const token = socket.handshake.auth?.token || socket.handshake.query?.token;
      if (!token) {
        logCommEvent('socket:auth_rejected', { correlationId: corr, reason: 'missing_token' });
        return next(new Error('Authentication required'));
      }

      const secret = process.env.JWT_SECRET;
      if (!secret) return next(new Error('Server misconfigured'));

      const decoded = jwt.verify(token, secret);
      const actor = await resolveMessengerActor(decoded.userId, decoded.role);
      if (!actor) {
        logCommEvent('socket:auth_rejected', { correlationId: corr, userId: decoded.userId, reason: 'invalid_session' });
        return next(new Error('Invalid session'));
      }
      if (actor.role !== 'param' && actor.status === 'inactive') {
        logCommEvent('socket:auth_rejected', { correlationId: corr, userId: actor.userId, reason: 'suspended' });
        return next(new Error('Account suspended'));
      }

      // Enforce tokenVersion check against DB (reject stale JWTs after password change/suspension/logout)
      let currentTokenVersion = 0;
      if (actor.role === 'param') {
        const sa = await SuperAdmin.findOne({ adminId: actor.userId }).select('tokenVersion').lean();
        currentTokenVersion = Number(sa?.tokenVersion || 0);
      } else {
        const dbUser = await User.findOne({ userId: actor.userId }).select('tokenVersion').lean();
        currentTokenVersion = Number(dbUser?.tokenVersion || 0);
      }
      if (Number(decoded.tokenVersion || 0) !== currentTokenVersion) {
        logCommEvent('socket:auth_rejected', { correlationId: corr, userId: actor.userId, reason: 'token_version_mismatch' });
        return next(new Error('Session expired'));
      }

      socket.userRooms = await resolveUserRooms(actor.userId, {
        targetRole: actor.isSuperAdmin ? 'param' : 'user',
      });

      socket.user = {
        userId: actor.userId,
        username: actor.username,
        name: actor.name,
        role: actor.role,
        companyId: actor.companyId,
        isSuperAdmin: actor.isSuperAdmin,
        isOwnerOrAdmin: actor.isOwnerOrAdmin,
        isEmployee: actor.isEmployee,
        status: actor.status,
        deviceId: String(socket.handshake.auth?.deviceId || socket.id),
      };

      next();
    } catch (err) {
      logCommEvent('socket:auth_failed', { correlationId: corr, error: err.message });
      next(new Error('Invalid token'));
    }
  });

  // ── Connection handler ───────────────────────────────────────────
  io.on('connection', (socket) => {
    if (!socket.user || !socket.user.userId) {
      logCommEvent('socket:missing_user_guard', { socketId: socket.id, recovered: socket.recovered === true });
      socket.disconnect(true);
      return;
    }
    const { userId, role, companyId, deviceId } = socket.user;
    const connCorr = createCorrelationId('conn');

    // Join global room for SuperAdmin
    if (role === 'param') {
      socket.join('global');
    }

    // Join role-isolated rooms ONLY:
    // - SuperAdmin (`param`) joins ONLY `sa:<id>` (never `user:<id>` or `usr:<id>`)
    // - Company users join `usr:<id>` + legacy `user:<id>` for backward compatibility
    const isParamRole = String(role || '').toLowerCase() === 'param';
    const myRooms = socket.userRooms instanceof Set
      ? socket.userRooms
      : new Set([`${isParamRole ? 'sa:' : 'usr:'}${userId}`]);
    myRooms.forEach((room) => {
      socket.join(room);
      if (!isParamRole && room.startsWith('usr:')) {
        socket.join(`user:${room.slice(4)}`);
      }
    });

    // Join company room (strictly validated from DB via socket.user.companyId)
    if (companyId) {
      socket.join(`company:${companyId}`);
    }

    // Track online presence per device socket
    if (!onlineUserSockets.has(userId)) {
      onlineUserSockets.set(userId, new Set());
    }
    const userSockets = onlineUserSockets.get(userId);
    const wasOffline = userSockets.size === 0;
    userSockets.add(socket.id);

    logCommEvent('socket:connected', {
      correlationId: connCorr,
      userId,
      role,
      socketId: socket.id,
      deviceId,
      transport: socket.conn?.transport?.name || 'unknown',
      recovered: socket.recovered === true,
      deviceCount: userSockets.size,
      roomsCount: myRooms.size,
    });

    if (wasOffline) {
      const nowIso = new Date().toISOString();
      const presencePayload = { userId, online: true, status: 'online', lastActive: nowIso };
      if (companyId) {
        io.to(`company:${companyId}`).emit('presence:update', presencePayload);
      }
      if (socket.user.isOwnerOrAdmin || socket.user.isSuperAdmin) {
        io.to('global').emit('presence:update', presencePayload);
      }
    }

    // Send live presence snapshot to the newly connected socket so indicators populate immediately
    socket.emit('presence:snapshot', {
      onlineUserIds: Array.from(onlineUserSockets.keys()),
      timestamp: new Date().toISOString(),
    });

    // Helper: push any pending incoming calls targeting this user on connect/reconnect/sync
    const syncPendingCallsToSocket = async () => {
      try {
        const aliasUserIds = Array.from(myRooms).map((r) => r.replace(/^(user|sa|usr):/, ''));
        const pendingCalls = await CallSession.find({
          recipientId: { $in: aliasUserIds },
          recipientRole: isParamRole ? 'param' : { $in: ['user', '', null] },
          state: { $in: ['initiated', 'ringing'] },
          expiresAt: { $gt: new Date() },
        }).sort({ initiatedAt: -1 }).lean();

        for (const call of pendingCalls) {
          if (!activeCalls.has(call.callId)) {
            activeCalls.set(call.callId, {
              ...call,
              startedAt: call.initiatedAt ? new Date(call.initiatedAt).getTime() : Date.now(),
              expiresAt: call.expiresAt ? new Date(call.expiresAt).getTime() : Date.now() + CALL_RING_TIMEOUT_MS,
            });
          }
          if (call.state === 'initiated') {
            await CallSession.updateOne(
              { callId: call.callId, state: 'initiated' },
              { $set: { state: 'ringing', ringingAt: new Date() } }
            ).catch(() => {});
            const cached = activeCalls.get(call.callId);
            if (cached && cached.state === 'initiated') cached.state = 'ringing';
            const callerRooms = await resolveUserRooms(call.callerId);
            broadcastToRooms(callerRooms, 'call:state', {
              callId: call.callId,
              correlationId: call.correlationId,
              state: 'ringing',
              recipientId: userId,
            });
          }
          socket.emit('call:incoming', {
            callId: call.callId,
            correlationId: call.correlationId,
            callerId: call.callerId,
            callerName: call.callerName || 'Someone',
            mediaType: call.mediaType || 'voice',
            offer: call.offer,
            recoveredOnSync: true,
          });
          logCommEvent('call:synced_on_connect', {
            callId: call.callId,
            correlationId: call.correlationId,
            recipientId: userId,
            socketId: socket.id,
          });
        }
      } catch (err) {
        logCommEvent('call:sync_error', { userId, error: err.message });
      }
    };

    // ── Active Conversation Tracking ───────────────────────────────
    socket.on('dm:join-conversation', async (data) => {
      try {
        const convId = data?.conversationId ? String(data.conversationId) : null;
        if (!convId) return;
        const convo = await Conversation.findById(convId).select('participants companyId isGroup scope').lean();
        if (!convo) return;
        const access = canAccessConversation(socket.user, convo);
        if (!access.allowed) return;
        socketActiveTeamChannels.delete(socket.id);
        socketActiveConversations.set(socket.id, { userId: String(userId), conversationId: convId });
        socket.join(`dm:${convId}`);
      } catch (_) {}
    });

    socket.on('dm:leave-conversation', (data) => {
      const convId = data?.conversationId ? String(data.conversationId) : null;
      const current = socketActiveConversations.get(socket.id);
      if (current && (!convId || current.conversationId === convId)) {
        socketActiveConversations.delete(socket.id);
      socketActiveTeamChannels.delete(socket.id);
      }
      if (convId) {
        socket.leave(`dm:${convId}`);
      }
    });

    socket.on('team:join-channel', () => {
      if (companyId) {
        socketActiveConversations.delete(socket.id);
      socketActiveTeamChannels.delete(socket.id);
        socketActiveTeamChannels.set(socket.id, { userId: String(userId), companyId: String(companyId) });
      }
    });

    socket.on('team:leave-channel', () => {
      socketActiveTeamChannels.delete(socket.id);
    });

    socket.on('dm:read', async (data) => {
      try {
        const convId = data?.conversationId ? String(data.conversationId) : null;
        if (!convId) return;
        const convo = await Conversation.findById(convId);
        if (!convo) return;
        const access = canAccessConversation(socket.user, convo);
        if (!access.allowed) return;

        const upd = await DirectMessage.updateMany(
          { conversationId: convo._id, senderId: { $ne: String(userId) }, readBy: { $ne: String(userId) } },
          { $addToSet: { readBy: String(userId) } }
        );
        if (upd?.modifiedCount > 0) {
          await emitToParticipantsAndRoom(convo.participants, `dm:${convo._id.toString()}`, 'dm:change', {
            action: 'read',
            conversationId: convo._id.toString(),
            userId: String(userId),
            readBy: [String(userId)],
          });
        }
      } catch (err) {
        logCommEvent('dm:read_error', { userId, error: err.message });
      }
    });

    // ── Authoritative 1-to-1 WebRTC Call Signaling ─────────────────
    socket.on('call:initiate', async (data, ackCallback) => {
      const correlationId = createCorrelationId('call');
      try {
        const { callId, recipientId, mediaType, offer } = data || {};
        const targetId = normalizeId(recipientId);
        if (!targetId || !callId) {
          if (typeof ackCallback === 'function') ackCallback({ ok: false, reason: 'invalid_payload' });
          return;
        }

        // Idempotency / duplicate protection for existing callId
        const existingDb = await CallSession.findOne({ callId }).lean();
        if (existingDb) {
          if (TERMINAL_CALL_STATES.has(existingDb.state)) {
            socket.emit('call:state', { callId, state: existingDb.state, reason: existingDb.reason || 'expired' });
            if (typeof ackCallback === 'function') ackCallback({ ok: false, state: existingDb.state, reason: 'already_terminal' });
            return;
          }
          if (typeof ackCallback === 'function') ackCallback({ ok: true, callId, state: existingDb.state, deduplicated: true });
          return;
        }

        const targetActor = await resolveMessengerActor(targetId);
        const authCheck = canCommunicate(socket.user, targetActor, { allowEmployeeSupportCall: true });
        if (!authCheck.allowed) {
          logCommEvent('call:unauthorized', { callId, correlationId, callerId: userId, targetId, reason: authCheck.reason });
          socket.emit('call:rejected', {
            callId,
            correlationId,
            recipientId: targetId,
            reason: authCheck.reason || 'unauthorized',
          });
          if (typeof ackCallback === 'function') ackCallback({ ok: false, reason: authCheck.reason || 'unauthorized' });
          return;
        }

        const callerRole = socket.user?.isSuperAdmin ? 'param' : 'user';
        const targetRole = targetActor.isSuperAdmin ? 'param' : 'user';

        // Busy check: if recipient (with matching role identity) already has an active accepted or live ringing call, fail fast with busy
        const busyCall = await CallSession.findOne({
          $or: [
            { state: 'accepted', expiresAt: { $gt: new Date(Date.now() - 3600000) } },
            { state: { $in: ['initiated', 'ringing'] }, expiresAt: { $gt: new Date() } },
          ],
          $and: [
            {
              $or: [
                { callerId: targetActor.userId, callerRole: { $in: [targetRole, ''] } },
                { recipientId: targetActor.userId, recipientRole: { $in: [targetRole, ''] } },
              ],
            },
          ],
        }).lean();

        const callerName = socket.user?.isSuperAdmin
          ? 'REGEN-SUPPORT'
          : (socket.user?.name || socket.user?.username || 'Someone');
        const callMediaType = mediaType === 'video' ? 'video' : 'voice';
        const notifType = callMediaType === 'video' ? 'video_call' : 'voice_call';
        const targetRooms = await resolveUserRooms(targetActor.userId, { targetRole });
        const recipientSocketCount = Array.from(targetRooms).reduce((cnt, roomName) => {
          const room = io?.sockets?.adapter?.rooms?.get(roomName);
          return cnt + (room ? room.size : 0);
        }, 0);

        if (busyCall && busyCall.callId !== callId) {
          logCommEvent('call:recipient_busy', { callId, correlationId, callerId: userId, recipientId: targetActor.userId });
          socket.emit('call:rejected', {
            callId,
            correlationId,
            recipientId: targetActor.userId,
            reason: 'busy',
          });
          if (typeof ackCallback === 'function') ackCallback({ ok: false, reason: 'busy' });
          return;
        }

        const initialState = recipientSocketCount > 0 ? 'ringing' : 'initiated';
        const now = Date.now();
        const expiresAt = new Date(now + CALL_RING_TIMEOUT_MS);

        const callRecord = {
          callId,
          correlationId,
          callerId: userId,
          callerName,
          callerRole,
          recipientId: targetActor.userId,
          recipientName: targetActor.name || targetActor.username || '',
          recipientRole: targetRole,
          companyId: socket.user.companyId || targetActor.companyId || null,
          mediaType: callMediaType,
          offer,
          callerCandidates: [],
          recipientCandidates: [],
          state: initialState,
          actionStatus: 'pending',
          startedAt: now,
          expiresAt: expiresAt.getTime(),
        };

        activeCalls.set(callId, callRecord);
        await CallSession.create({
          callId,
          correlationId,
          callerId: userId,
          callerName,
          callerRole,
          recipientId: targetActor.userId,
          recipientName: callRecord.recipientName,
          recipientRole: targetRole,
          companyId: callRecord.companyId,
          mediaType: callMediaType,
          state: initialState,
          offer,
          callerCandidates: [],
          recipientCandidates: [],
          initiatedAt: new Date(now),
          ...(initialState === 'ringing' ? { ringingAt: new Date(now) } : {}),
          expiresAt,
        }).catch(() => {});

        scheduleCallTimeout(callId);

        // Persist notification for recipient
        const notifId = `call-notif-${callId}`;
        const existingNotif = await Notification.findOne({ id: notifId });
        let notif = existingNotif;
        if (!existingNotif) {
          notif = new Notification({
            id: notifId,
            companyId: callRecord.companyId,
            userId: targetActor.userId,
            targetRole,
            title: callMediaType === 'video' ? 'Incoming Video Call' : 'Incoming Voice Call',
            message: `${callerName} is calling you...`,
            type: notifType,
            senderId: userId,
            senderName: callerName,
            callId,
            actionStatus: 'pending',
            metadata: { mediaType: callMediaType, callerName, callerId: userId, correlationId, targetRole },
            createdAt: new Date().toISOString(),
            read: false,
          });
          await notif.save().catch(() => {});
        }

        const incomingPayload = {
          callId,
          correlationId,
          callerId: userId,
          callerName,
          mediaType: callMediaType,
          offer,
        };

        logCommEvent('call:initiate', {
          callId,
          correlationId,
          callerId: userId,
          recipientId: targetActor.userId,
          mediaType: callMediaType,
          state: initialState,
          recipientOnlineSockets: recipientSocketCount,
        });

        socket.emit('call:state', { callId, correlationId, state: initialState });
        broadcastToRooms(targetRooms, 'notification:new', notif);
        broadcastToRooms(targetRooms, 'call:incoming', incomingPayload);

        // Always dispatch FCM high-priority wakeup fallback (receiver deduplicates by callId if socket already delivered)
        const targetIds = Array.from(targetRooms).map((r) => r.replace(/^(user:|sa:|usr:)/, ''));
        sendFcmPushToUsers({
          userIds: targetIds,
          excludeUserIds: [userId],
          targetRole,
          title: callMediaType === 'video' ? 'Incoming Video Call' : 'Incoming Voice Call',
          body: `${callerName} is calling you...`,
          channelId: 'regen_incoming_calls_v4',
          highPriority: true,
          dataOnly: true,
          ttlSeconds: 45,
          collapseKey: `call_${callId}`,
          correlationId,
          data: {
            type: notifType,
            callId,
            correlationId,
            callerId: userId,
            callerName,
            mediaType: callMediaType,
            targetRole,
            targetUserId: targetActor.userId,
            sentAt: String(now),
          },
        }).then((pushRes) => {
          CallSession.updateOne(
            { callId },
            {
              $set: {
                pushDispatched: pushRes.sentCount > 0,
                pushResult: `sent=${pushRes.sentCount},failed=${pushRes.failedCount},configured=${pushRes.configured}`,
              },
            }
          ).catch(() => {});
        }).catch(() => {});

        if (typeof ackCallback === 'function') {
          ackCallback({ ok: true, callId, correlationId, state: initialState, recipientOnlineSockets: recipientSocketCount });
        }
      } catch (err) {
        logCommEvent('call:initiate_error', { correlationId, error: err.message });
        if (typeof ackCallback === 'function') ackCallback({ ok: false, reason: 'server_error' });
      }
    });

    // Receiver device acknowledges incoming call UI/ringtone started
    socket.on('call:ringing', async (data) => {
      try {
        const { callId } = data || {};
        if (!callId) return;
        const res = await transitionCallSession(callId, 'ringing');
        if (!res.ok || !res.call) return;
        const callerRooms = await resolveUserRooms(res.call.callerId, res.call.callerRole ? { targetRole: res.call.callerRole } : {});
        broadcastToRooms(callerRooms, 'call:state', {
          callId,
          correlationId: res.call.correlationId,
          state: 'ringing',
          recipientId: userId,
        });
      } catch (err) {
        logCommEvent('call:ringing_error', { userId, error: err.message });
      }
    });

    // Client requests offer & authoritative status for active call (or syncs pending calls after reconnect/resume)
    socket.on('call:get-active', async (data, callback) => {
      try {
        const callId = data?.callId;
        if (!callId) {
          if (typeof callback === 'function') callback(null);
          return;
        }
        let call = activeCalls.get(callId);
        if (!call) {
          call = await CallSession.findOne({ callId }).lean();
        }
        if (typeof callback === 'function') {
          const isParticipant =
            call && (call.recipientId === userId || call.callerId === userId);
          if (!isParticipant) {
            callback(null);
            return;
          }
          const isExpired = call.expiresAt && new Date(call.expiresAt).getTime() <= Date.now();
          if (!TERMINAL_CALL_STATES.has(call.state) && !isExpired) {
            callback({ ...call, active: true });
          } else {
            callback({
              active: false,
              terminal: true,
              state: isExpired && !TERMINAL_CALL_STATES.has(call.state) ? 'missed' : call.state,
              callId: call.callId,
            });
          }
        }
      } catch (_) {
        if (typeof callback === 'function') callback(null);
      }
    });

    socket.on('call:sync', async (data, callback) => {
      try {
        await syncPendingCallsToSocket();
        const checkCallId = data?.callId ? String(data.callId) : null;
        let checkState = null;
        let callSnapshot = null;
        if (checkCallId) {
          const mem = activeCalls.get(checkCallId);
          if (mem) {
            checkState = mem.state;
            callSnapshot = mem;
          } else {
            const db = await CallSession.findOne({ callId: checkCallId }).lean();
            checkState = db?.state || 'ended';
            callSnapshot = db || null;
          }
        }
        if (typeof callback === 'function') {
          const isParticipant =
            callSnapshot &&
            (callSnapshot.callerId === userId || callSnapshot.recipientId === userId);
          callback({
            ok: true,
            callId: checkCallId,
            state: checkState,
            ...(isParticipant && callSnapshot
              ? {
                  answer: callSnapshot.answer || null,
                  offer: callSnapshot.offer || null,
                  callerCandidates: callSnapshot.callerCandidates || [],
                  recipientCandidates: callSnapshot.recipientCandidates || [],
                  callerId: callSnapshot.callerId,
                  callerName: callSnapshot.callerName,
                  recipientId: callSnapshot.recipientId,
                  mediaType: callSnapshot.mediaType || 'voice',
                  acceptedAt: callSnapshot.acceptedAt || null,
                }
              : {}),
          });
        }
      } catch (_) {
        if (typeof callback === 'function') callback({ ok: false });
      }
    });

    socket.on('call:accept', async (data, ackCallback) => {
      try {
        const { callId, callerId, answer, deviceId } = data || {};
        if (!callerId || !callId) {
          if (typeof ackCallback === 'function') ackCallback({ ok: false, reason: 'invalid_payload' });
          return;
        }

        const existingDb = activeCalls.get(callId) || (await CallSession.findOne({ callId }).lean());
        if (!existingDb) {
          socket.emit('call:ended', { callId, endedBy: 'system', reason: 'expired' });
          if (typeof ackCallback === 'function') ackCallback({ ok: false, reason: 'expired' });
          return;
        }

        if (existingDb.recipientId !== userId && existingDb.callerId !== userId) {
          if (typeof ackCallback === 'function') ackCallback({ ok: false, reason: 'unauthorized' });
          return;
        }

        if (TERMINAL_CALL_STATES.has(existingDb.state) || (existingDb.expiresAt && new Date(existingDb.expiresAt).getTime() < Date.now())) {
          socket.emit('call:ended', { callId, endedBy: 'system', reason: existingDb.state || 'expired' });
          if (typeof ackCallback === 'function') ackCallback({ ok: false, reason: existingDb.state || 'expired' });
          return;
        }

        const res = await transitionCallSession(callId, 'accepted', { answer });
        if (!res.ok) {
          socket.emit('call:ended', { callId, endedBy: 'system', reason: res.reason });
          if (typeof ackCallback === 'function') ackCallback({ ok: false, reason: res.reason });
          return;
        }

        await Notification.updateOne(
          { id: `call-notif-${callId}` },
          { $set: { actionStatus: 'accepted', read: true } }
        ).catch(() => {});

        const authCallerId = existingDb.callerId || callerId;
        const receiverRole = socket.user?.isSuperAdmin ? 'param' : 'user';
        const [callerRooms, receiverRooms] = await Promise.all([
          resolveUserRooms(authCallerId, res.call.callerRole ? { targetRole: res.call.callerRole } : {}),
          resolveUserRooms(userId, { targetRole: receiverRole }),
        ]);
        const acceptedByDeviceId = String(deviceId || '');

        broadcastToRooms(callerRooms, 'call:accepted', {
          callId,
          correlationId: res.call.correlationId,
          recipientId: userId,
          answer,
          recipientCandidates: res.call.recipientCandidates || [],
          acceptedBySocketId: socket.id,
          acceptedByDeviceId,
        });

        // Broadcast authoritative accepted state + answer to caller and receiver devices
        broadcastToRooms(callerRooms, 'call:state', {
          callId,
          correlationId: res.call.correlationId,
          state: 'accepted',
          recipientId: userId,
          answer,
          recipientCandidates: res.call.recipientCandidates || [],
          acceptedBySocketId: socket.id,
          acceptedByDeviceId,
        });

        broadcastToRooms(receiverRooms, 'call:state', {
          callId,
          correlationId: res.call.correlationId,
          state: 'accepted',
          acceptedBySocketId: socket.id,
          acceptedByDeviceId,
        });

        // Cancel background incoming call notifications on other receiver devices
        sendFcmPushToUsers({
          userIds: Array.from(receiverRooms).map((r) => r.replace(/^(user:|sa:|usr:)/, '')),
          targetRole: receiverRole,
          dataOnly: true,
          highPriority: true,
          ttlSeconds: 15,
          correlationId: res.call.correlationId,
          data: {
            type: 'call_cancelled',
            callId,
            reason: 'accepted_elsewhere',
            targetRole: receiverRole,
            acceptedBySocketId: socket.id,
            acceptedByDeviceId,
          },
        }).catch(() => {});

        if (typeof ackCallback === 'function') ackCallback({ ok: true, callId, state: 'accepted' });
      } catch (err) {
        logCommEvent('call:accept_error', { userId, error: err.message });
        if (typeof ackCallback === 'function') ackCallback({ ok: false, reason: 'server_error' });
      }
    });

    socket.on('call:reject', async (data) => {
      try {
        const { callId, callerId, reason } = data || {};
        if (!callerId || !callId) return;

        const existingCall = activeCalls.get(callId) || (await CallSession.findOne({ callId }).lean());
        if (!existingCall) return;
        if (existingCall.state === 'accepted' || TERMINAL_CALL_STATES.has(existingCall.state)) {
          return; // Never terminate an already accepted or terminal call from duplicate reject packets
        }
        if (existingCall.recipientId !== userId && existingCall.callerId !== userId) {
          return;
        }

        const res = await transitionCallSession(callId, 'rejected', { reason: reason || 'declined' });
        if (!res.ok) return;

        await Notification.updateOne(
          { id: `call-notif-${callId}` },
          { $set: { actionStatus: 'rejected', read: true } }
        ).catch(() => {});

        const receiverRole = isParamRole ? 'param' : 'user';
        const [callerRooms, receiverRooms] = await Promise.all([
          resolveUserRooms(callerId, res.call.callerRole ? { targetRole: res.call.callerRole } : {}),
          resolveUserRooms(userId, { targetRole: receiverRole }),
        ]);
        const allRooms = new Set([...callerRooms, ...receiverRooms]);

        broadcastToRooms(callerRooms, 'call:rejected', {
          callId,
          correlationId: res.call.correlationId,
          recipientId: userId,
          reason: reason || 'declined',
        });
        broadcastToRooms(allRooms, 'call:state', {
          callId,
          correlationId: res.call.correlationId,
          state: 'rejected',
          reason: reason || 'declined',
        });

        sendFcmPushToUsers({
          userIds: Array.from(receiverRooms).map((r) => r.replace(/^(user|sa|usr):/, '')),
          targetRole: receiverRole,
          dataOnly: true,
          highPriority: true,
          ttlSeconds: 15,
          correlationId: res.call.correlationId,
          data: { type: 'call_cancelled', callId, reason: reason || 'declined' },
        }).catch(() => {});

        void recordDirectCallHistoryMessage(res.call, 'rejected', allRooms);
      } catch (err) {
        logCommEvent('call:reject_error', { userId, error: err.message });
      }
    });

    socket.on('call:signal', async (data) => {
      try {
        const { targetUserId, signal, callId } = data || {};
        const targetId = normalizeId(targetUserId);
        if (!targetId || !callId) return;

        // Validate call isn't already terminal (prevent late signaling resurrecting expired calls)
        const existing = activeCalls.get(callId) || (await CallSession.findOne({ callId }).lean());
        if (existing && TERMINAL_CALL_STATES.has(existing.state)) {
          return;
        }

        // Buffer trickle ICE candidates on the call session so waking/reconnecting peers never lose candidates
        if (signal && signal.candidate && existing) {
          const isCallerSignal = String(existing.callerId) === String(userId);
          const candField = isCallerSignal ? 'callerCandidates' : 'recipientCandidates';
          if (Array.isArray(existing[candField])) {
            existing[candField].push(signal.candidate);
          } else {
            existing[candField] = [signal.candidate];
          }
          CallSession.updateOne(
            { callId },
            { $push: { [candField]: signal.candidate } }
          ).catch(() => {});
        }

        const targetActor = await resolveMessengerActor(targetId);
        const authCheck = canCommunicate(socket.user, targetActor, { allowEmployeeSupportCall: true });
        if (!authCheck.allowed) return;

        const targetRooms = await resolveUserRooms(targetActor.userId, {
          targetRole: targetActor.isSuperAdmin ? 'param' : 'user',
        });
        broadcastToRooms(targetRooms, 'call:signal', {
          senderId: userId,
          signal,
          callId,
        });
      } catch (err) {
        logCommEvent('call:signal_error', { userId, error: err.message });
      }
    });

    socket.on('call:end', async (data) => {
      try {
        const { targetUserId, callId, reason } = data || {};
        if (!callId) return;

        const existingCall = activeCalls.get(callId) || (await CallSession.findOne({ callId }).lean());
        if (!existingCall || TERMINAL_CALL_STATES.has(existingCall.state)) {
          return;
        }

        const wasPending = existingCall.state === 'initiated' || existingCall.state === 'ringing';
        const nextState = wasPending ? 'cancelled' : 'ended';
        const res = await transitionCallSession(callId, nextState, { reason: reason || (wasPending ? 'cancelled' : 'hangup') });
        if (!res.ok) return;

        await Notification.updateOne(
          { id: `call-notif-${callId}` },
          { $set: { actionStatus: wasPending ? 'missed' : 'ended', read: true } }
        ).catch(() => {});

        const otherPartyId = normalizeId(targetUserId) || (existingCall.callerId === userId ? existingCall.recipientId : existingCall.callerId);
        const myTargetRole = isParamRole ? 'param' : 'user';
        const otherTargetRole = existingCall.callerId === userId
          ? (existingCall.recipientRole || '')
          : (existingCall.callerRole || '');
        const [otherRooms, myUserRooms] = await Promise.all([
          otherPartyId ? resolveUserRooms(otherPartyId, otherTargetRole ? { targetRole: otherTargetRole } : {}) : Promise.resolve(new Set()),
          resolveUserRooms(userId, { targetRole: myTargetRole }),
        ]);
        const allRooms = new Set([...otherRooms, ...myUserRooms]);

        broadcastToRooms(allRooms, 'call:state', {
          callId,
          correlationId: res.call.correlationId,
          state: nextState,
          endedBy: userId,
          wasPending,
        });
        broadcastToRooms(allRooms, 'call:ended', {
          callId,
          correlationId: res.call.correlationId,
          endedBy: userId,
          wasPending,
          reason: nextState,
        });
        if (wasPending) {
          broadcastToRooms(allRooms, 'call:cancelled', {
            callId,
            correlationId: res.call.correlationId,
            callerId: userId,
            wasPending: true,
            reason: 'cancelled',
          });
        }
        void recordDirectCallHistoryMessage(res.call, nextState, allRooms);

        if (wasPending && otherPartyId) {
          const callerName = socket.user?.name || socket.user?.username || 'Someone';
          const mediaType = existingCall?.mediaType || 'voice';
          const recipientIds = Array.from(otherRooms).map((r) => r.replace(/^(user|sa|usr):/, ''));

          await sendFcmPushToUsers({
            userIds: recipientIds,
            targetRole: otherTargetRole || undefined,
            dataOnly: true,
            highPriority: true,
            ttlSeconds: 20,
            correlationId: res.call.correlationId,
            data: { type: 'call_cancelled', callId, reason: 'cancelled' },
          }).catch(() => {});

          const conversationId = await resolveDirectConversationId(userId, existingCall.recipientId);
          const missedNotifId = `missed-${callId}`;
          const missedNotifData = {
            id: missedNotifId,
            companyId: socket.user.companyId || null,
            userId: existingCall.recipientId,
            title: `Missed ${mediaType === 'video' ? 'Video' : 'Voice'} Call`,
            message: `${callerName} called you`,
            type: 'missed_call',
            senderId: userId,
            senderName: callerName,
            callId,
            conversationId,
            metadata: { mediaType, callId, callerId: userId, conversationId },
            createdAt: new Date().toISOString(),
            read: false,
          };
          const missedNotif = await Notification.findOneAndUpdate(
            { id: missedNotifId },
            { $setOnInsert: missedNotifData },
            { upsert: true, new: true }
          ).catch(() => new Notification(missedNotifData));
          broadcastToRooms(otherRooms, 'notification:new', missedNotif);

          await sendFcmPushToUsers({
            userIds: recipientIds,
            targetRole: otherTargetRole || undefined,
            title: missedNotifData.title,
            body: missedNotifData.message,
            channelId: 'regen_missed_calls_v2',
            highPriority: true,
            dataOnly: false,
            correlationId: res.call.correlationId,
            data: {
              type: 'missed_call',
              notificationId: missedNotifId,
              callId,
              callerId: userId,
              callerName,
              mediaType,
              conversationId,
            },
          }).catch(() => {});
        }
      } catch (err) {
        logCommEvent('call:end_error', { userId, error: err.message });
      }
    });

    // ── Group / Team Voice & Video Meeting Signaling (WebRTC Mesh with ACLs) ──
    socket.on('meeting:start', async (data) => {
      const correlationId = createCorrelationId('mtg');
      try {
        const { meetingId, title, mediaType, conversationId, participantIds, companyId: reqCompanyId } = data || {};
        if (!meetingId) return;

        const hostName = socket.user?.isSuperAdmin
          ? 'REGEN-SUPPORT'
          : (socket.user?.name || socket.user?.username || 'Team Lead');
        const effectiveMediaType = mediaType === 'voice' ? 'voice' : 'video';
        const allowedUserIds = new Set([userId]);
        let invitedActors = [];
        let meetingScope = socket.user.isSuperAdmin ? 'superadmin_owners' : 'company';
        let meetingCompanyId = socket.user.companyId || (socket.user.isSuperAdmin && reqCompanyId ? String(reqCompanyId) : null);

        if (conversationId && mongoose.isValidObjectId(conversationId)) {
          const convo = await Conversation.findById(conversationId).lean();
          const access = canAccessConversation(socket.user, convo);
          if (!access.allowed) {
            socket.emit('meeting:error', { meetingId, message: access.reason || 'Unauthorized' });
            return;
          }
          meetingScope = convo.scope || meetingScope;
          meetingCompanyId = convo.companyId ? convo.companyId.toString() : meetingCompanyId;
          const basePids = new Set((convo.participants || []).map(normalizeId).filter(Boolean));
          if (convo.scope === 'company_support' && convo.companyId) {
            const compUsers = await User.find({ companyId: convo.companyId, status: { $ne: 'inactive' } }).select('userId').lean();
            for (const cu of compUsers) {
              if (cu.userId) basePids.add(cu.userId);
            }
          }
          for (const pNorm of basePids) {
            allowedUserIds.add(pNorm);
            if (pNorm !== userId) {
              const target = await resolveMessengerActor(pNorm);
              if (target && target.status !== 'inactive') invitedActors.push(target);
            }
          }
        } else if (Array.isArray(participantIds) && participantIds.length > 0) {
          for (const rawPid of participantIds) {
            const pid = normalizeId(rawPid);
            if (!pid || pid === userId) continue;
            const target = await resolveMessengerActor(pid);
            const authCheck = canCommunicate(socket.user, target, { allowEmployeeSupportCall: true });
            if (authCheck.allowed) {
              allowedUserIds.add(target.userId);
              invitedActors.push(target);
            }
          }
          if (invitedActors.length === 0) {
            socket.emit('meeting:error', { meetingId, message: 'No authorized participants selected' });
            return;
          }
        } else if (meetingCompanyId) {
          const isOid = mongoose.isValidObjectId(meetingCompanyId);
          const companyFilter = isOid
            ? { $in: [meetingCompanyId, new mongoose.Types.ObjectId(meetingCompanyId)] }
            : meetingCompanyId;

          const members = await User.find({
            companyId: companyFilter,
            userId: { $ne: userId },
            status: { $ne: 'inactive' },
          }).select('userId _id username name companyId').lean();

          for (const m of members) {
            allowedUserIds.add(m.userId);
            invitedActors.push({
              userId: m.userId,
              companyId: m.companyId?.toString() || meetingCompanyId,
            });
          }
        } else {
          socket.emit('meeting:error', { meetingId, message: 'Select participants to start a group call' });
          return;
        }

        const meetingTitle = title || (effectiveMediaType === 'voice' ? 'Group Voice Call' : 'Team Meeting');
        activeMeetings.set(meetingId, {
          meetingId,
          correlationId,
          title: meetingTitle,
          hostId: userId,
          hostName,
          mediaType: effectiveMediaType,
          companyId: meetingCompanyId,
          conversationId: conversationId || null,
          scope: meetingScope,
          allowedUserIds,
          createdAt: Date.now(),
        });

        const meetingPayload = {
          meetingId,
          correlationId,
          title: meetingTitle,
          hostId: userId,
          hostName,
          mediaType: effectiveMediaType,
          companyId: meetingCompanyId,
          conversationId: conversationId || null,
        };

        logCommEvent('meeting:start', {
          meetingId,
          correlationId,
          hostId: userId,
          invitedCount: invitedActors.length,
          mediaType: effectiveMediaType,
        });

        const pushRecipientIds = [];
        for (const m of invitedActors) {
          const mRole = m.isSuperAdmin ? 'param' : 'user';
          pushRecipientIds.push(m.userId);
          const notif = new Notification({
            id: `meeting-notif-${meetingId}-${m.userId}`,
            companyId: meetingCompanyId || m.companyId || null,
            userId: m.userId,
            targetRole: mRole,
            title: effectiveMediaType === 'voice' ? 'Group Voice Call Started' : 'Team Meeting Started',
            message: `${hostName} started ${meetingTitle}`,
            type: 'team_meeting',
            senderId: userId,
            senderName: hostName,
            meetingId,
            conversationId: conversationId || undefined,
            actionStatus: 'pending',
            metadata: {
              title: meetingTitle,
              mediaType: effectiveMediaType,
              hostName,
              hostId: userId,
              conversationId: conversationId || null,
              targetRole: mRole,
            },
            createdAt: new Date().toISOString(),
            read: false,
          });
          await notif.save().catch(() => {});
          const targetRooms = await resolveUserRooms(m.userId, { targetRole: mRole });
          broadcastToRooms(targetRooms, 'notification:new', notif);
          broadcastToRooms(targetRooms, 'meeting:started', meetingPayload);
        }

        if (pushRecipientIds.length > 0) {
          const saPushIds = invitedActors.filter((m) => m.isSuperAdmin).map((m) => m.userId);
          const usrPushIds = invitedActors.filter((m) => !m.isSuperAdmin).map((m) => m.userId);
          const dispatchMeetingPush = (ids, roleTag) => {
            if (!ids.length) return;
            sendFcmPushToUsers({
              userIds: ids,
              excludeUserIds: [userId],
              targetRole: roleTag,
              title: meetingTitle,
              body: `${hostName} started a ${effectiveMediaType === 'voice' ? 'group voice call' : 'team video call'}`,
              channelId: 'regen_incoming_calls_v4',
              highPriority: true,
              dataOnly: true,
              ttlSeconds: 45,
              collapseKey: `call_${meetingId}`,
              correlationId,
              data: {
                type: 'team_meeting',
                meetingId,
                callId: meetingId,
                callerId: userId,
                callerName: hostName,
                title: meetingTitle,
                mediaType: effectiveMediaType,
                conversationId: conversationId || '',
                targetRole: roleTag,
                sentAt: String(Date.now()),
              },
            }).catch(() => {});
          };
          dispatchMeetingPush(saPushIds, 'param');
          dispatchMeetingPush(usrPushIds, 'user');
        }

        if (!conversationId && (!Array.isArray(participantIds) || participantIds.length === 0) && meetingCompanyId) {
          io.to(`company:${meetingCompanyId}`).emit('meeting:started', meetingPayload);
        }
      } catch (err) {
        logCommEvent('meeting:start_error', { correlationId, error: err.message });
      }
    });

    socket.on('meeting:get-active', (data, callback) => {
      try {
        const meetingId = data?.meetingId ? String(data.meetingId) : null;
        if (!meetingId) {
          if (typeof callback === 'function') callback(null);
          return;
        }
        const meeting = activeMeetings.get(meetingId);
        if (!meeting) {
          if (typeof callback === 'function') callback(null);
          return;
        }
        const inAllowList = meeting.allowedUserIds?.has(userId);
        const sameCompanyTeamMeeting =
          meeting.scope === 'company' && companyId && meeting.companyId === companyId;
        if (!inAllowList && !sameCompanyTeamMeeting) {
          if (typeof callback === 'function') callback(null);
          return;
        }
        if (typeof callback === 'function') {
          callback({
            meetingId: meeting.meetingId,
            title: meeting.title,
            hostId: meeting.hostId,
            hostName: meeting.hostName,
            mediaType: meeting.mediaType || 'video',
            companyId: meeting.companyId || null,
            conversationId: meeting.conversationId || null,
          });
        }
      } catch (_) {
        if (typeof callback === 'function') callback(null);
      }
    });

    socket.on('meeting:join', async (data) => {
      try {
        const { meetingId, userInfo } = data || {};
        if (!meetingId) return;

        const meeting = activeMeetings.get(meetingId);
        if (meeting) {
          const inAllowList = meeting.allowedUserIds.has(userId);
          const sameCompanyTeamMeeting =
            meeting.scope === 'company' &&
            !meeting.conversationId &&
            meeting.companyId &&
            socket.user.companyId &&
            String(meeting.companyId) === String(socket.user.companyId);

          if (!inAllowList && !sameCompanyTeamMeeting) {
            socket.emit('meeting:error', {
              meetingId,
              message: 'Access denied: you are not authorized to join this call',
            });
            return;
          }
        }

        socket.join(`meeting:${meetingId}`);

        socket.to(`meeting:${meetingId}`).emit('meeting:user-joined', {
          meetingId,
          userId,
          userInfo: userInfo || {
            userId,
            username: socket.user.name || socket.user.username,
          },
        });

        const socketsInRoom = await io.in(`meeting:${meetingId}`).fetchSockets();
        const seen = new Set();
        const existingUsers = [];
        for (const s of socketsInRoom) {
          if (s.id !== socket.id && s.user?.userId && !seen.has(s.user.userId)) {
            seen.add(s.user.userId);
            existingUsers.push({
              userId: s.user.userId,
              username: s.user.name || s.user.username || 'Colleague',
            });
          }
        }
        socket.emit('meeting:existing-users', {
          meetingId,
          users: existingUsers,
        });
      } catch (err) {
        logCommEvent('meeting:join_error', { userId, error: err.message });
      }
    });

    socket.on('meeting:signal', async (data) => {
      try {
        const { targetUserId, signal, meetingId } = data || {};
        const targetId = normalizeId(targetUserId);
        if (!targetId || !meetingId) return;
        if (!socket.rooms.has(`meeting:${meetingId}`)) return;

        const targetActor = await resolveMessengerActor(targetId);
        const authCheck = canCommunicate(socket.user, targetActor, { allowEmployeeSupportCall: true });
        if (!authCheck.allowed) return;

        const targetRooms = await resolveUserRooms(targetActor.userId);
        broadcastToRooms(targetRooms, 'meeting:signal', {
          fromUserId: userId,
          fromUsername: socket.user?.name || socket.user?.username || 'Colleague',
          signal,
          meetingId,
        });
      } catch (err) {
        logCommEvent('meeting:signal_error', { userId, error: err.message });
      }
    });

    socket.on('meeting:leave', async (data) => {
      const { meetingId } = data || {};
      if (!meetingId) return;
      socket.leave(`meeting:${meetingId}`);
      socket.to(`meeting:${meetingId}`).emit('meeting:user-left', {
        meetingId,
        userId,
      });

      try {
        const remaining = await io.in(`meeting:${meetingId}`).fetchSockets();
        if (remaining.length === 0) {
          const meeting = activeMeetings.get(meetingId);
          activeMeetings.delete(meetingId);
          if (meeting) {
            void recordMeetingHistoryMessage(meeting);
            const otherIds = Array.from(meeting.allowedUserIds || []).filter((id) => id !== meeting.hostId);
            if (otherIds.length > 0) {
              sendFcmPushToUsers({
                userIds: otherIds,
                dataOnly: true,
                highPriority: true,
                ttlSeconds: 20,
                correlationId: meeting.correlationId || '',
                data: { type: 'call_cancelled', callId: meetingId, meetingId, reason: 'ended' },
              }).catch(() => {});
            }
          }
        }
      } catch {}
    });

    socket.on('disconnect', (reason) => {
      // Remove only THIS socket's active conversation tracking (preserves other devices/tabs)
      socketActiveConversations.delete(socket.id);
      socketActiveTeamChannels.delete(socket.id);

      const sockets = onlineUserSockets.get(userId);
      let remainingSockets = 0;
      if (sockets) {
        sockets.delete(socket.id);
        remainingSockets = sockets.size;
        if (sockets.size === 0) {
          onlineUserSockets.delete(userId);
          const nowIso = new Date().toISOString();
          const presencePayload = { userId, online: false, status: 'offline', lastActive: nowIso };
          if (companyId) {
            io.to(`company:${companyId}`).emit('presence:update', presencePayload);
          }
          if (socket.user.isOwnerOrAdmin || socket.user.isSuperAdmin) {
            io.to('global').emit('presence:update', presencePayload);
          }
          // Update persistent lastActive timestamp cleanly
          if (role === 'param') {
            SuperAdmin.updateOne({ adminId: userId }, { $set: { lastActive: new Date() } }).catch(() => {});
          } else {
            User.updateOne({ userId }, { $set: { lastActive: new Date() } }).catch(() => {});
          }
        }
      }

      logCommEvent('socket:disconnected', {
        userId,
        socketId: socket.id,
        reason,
        remainingSockets,
      });
    });

    // Run pending-call sync asynchronously AFTER all socket handlers are registered
    void syncPendingCallsToSocket();
  });

  return io;
}

export function getIO() {
  return io;
}

export function emitToCompany(event, companyId, payload = {}) {
  if (!io) return;
  const targets = [];
  if (companyId) targets.push(`company:${companyId.toString()}`);
  if (!event.startsWith('dm:')) targets.push('global');
  if (targets.length > 0) {
    io.to(targets).emit(event, payload);
  }
}

/**
 * Authoritatively reject an incoming/ringing call on behalf of a recipient user
 * (used by both Socket.IO `call:reject` and REST background-notification Decline).
 */
export async function rejectCallSessionByUser({ callId, userId, reason = 'declined' }) {
  if (!callId || !userId) return { ok: false, status: 400, reason: 'invalid_payload' };
  const actorId = normalizeId(userId);
  const existingCall = activeCalls.get(callId) || (await CallSession.findOne({ callId }).lean());
  if (!existingCall) {
    return { ok: false, status: 404, reason: 'not_found' };
  }
  if (existingCall.recipientId !== actorId && existingCall.callerId !== actorId) {
    return { ok: false, status: 403, reason: 'forbidden' };
  }
  if (existingCall.state === 'accepted' || TERMINAL_CALL_STATES.has(existingCall.state)) {
    return { ok: true, alreadyTerminal: true, state: existingCall.state };
  }

  const res = await transitionCallSession(callId, 'rejected', { reason: reason || 'declined' });
  if (!res.ok) {
    return { ok: false, status: 409, reason: res.reason || 'transition_failed' };
  }

  await Notification.updateOne(
    { id: `call-notif-${callId}` },
    { $set: { actionStatus: 'rejected', read: true } }
  ).catch(() => {});

  const [callerRooms, receiverRooms] = await Promise.all([
    resolveUserRooms(existingCall.callerId),
    resolveUserRooms(existingCall.recipientId),
  ]);
  const allRooms = new Set([...callerRooms, ...receiverRooms]);

  broadcastToRooms(callerRooms, 'call:rejected', {
    callId,
    correlationId: res.call.correlationId,
    recipientId: existingCall.recipientId,
    reason: reason || 'declined',
  });
  broadcastToRooms(allRooms, 'call:state', {
    callId,
    correlationId: res.call.correlationId,
    state: 'rejected',
    reason: reason || 'declined',
  });

  sendFcmPushToUsers({
    userIds: Array.from(receiverRooms).map((r) => r.replace(/^user:/, '')),
    dataOnly: true,
    highPriority: true,
    ttlSeconds: 15,
    correlationId: res.call.correlationId,
    data: { type: 'call_cancelled', callId, reason: reason || 'declined' },
  }).catch(() => {});

  void recordDirectCallHistoryMessage(res.call, 'rejected', allRooms);

  return { ok: true, state: 'rejected', callId };
}

export async function emitToUser(userId, event, payload = {}) {
  if (!io || !userId) return;
  const targetRooms = await resolveUserRooms(userId);
  broadcastToRooms(targetRooms, event, payload);
}

export async function emitToSuperAdmin(userId, event, payload = {}) {
  if (!io || !userId) return;
  const targetRooms = await resolveUserRooms(userId, { targetRole: 'param' });
  broadcastToRooms(targetRooms, event, payload);
}

export async function emitToCompanyUser(userId, event, payload = {}) {
  if (!io || !userId) return;
  const targetRooms = await resolveUserRooms(userId, { targetRole: 'user' });
  broadcastToRooms(targetRooms, event, payload);
}

/**
 * Emit once across all participant user-alias rooms AND an optional conversation room
 * using Socket.IO's multi-room chain so multi-room sockets receive only ONE packet.
 */
export async function emitToParticipantsAndRoom(participants, roomName, event, payload = {}, options = {}) {
  if (!io) return;
  const roomSet = new Set();
  if (roomName) roomSet.add(roomName);
  if (Array.isArray(options?.superAdminIds) || Array.isArray(options?.companyUserIds)) {
    const saIds = Array.from(new Set((options.superAdminIds || []).map(normalizeId).filter(Boolean)));
    const usrIds = Array.from(new Set((options.companyUserIds || []).map(normalizeId).filter(Boolean)));
    const [saRoomSets, usrRoomSets] = await Promise.all([
      Promise.all(saIds.map((id) => resolveUserRooms(id, { targetRole: 'param' }))),
      Promise.all(usrIds.map((id) => resolveUserRooms(id, { targetRole: 'user' }))),
    ]);
    for (const rSet of [...saRoomSets, ...usrRoomSets]) {
      for (const r of rSet) roomSet.add(r);
    }
    broadcastToRooms(roomSet, event, payload);
    return;
  }
  const unique = Array.from(new Set((participants || []).map(normalizeId).filter(Boolean)));
  const perUserRooms = await Promise.all(unique.map((pid) => resolveUserRooms(pid, { targetRole: 'user' })));
  for (const rSet of perUserRooms) {
    for (const r of rSet) roomSet.add(r);
  }
  broadcastToRooms(roomSet, event, payload);
}
