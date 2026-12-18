import Conversation from '../models/Conversation.js';
import DirectMessage from '../models/DirectMessage.js';
import Message from '../models/Message.js';
import Company from '../models/Company.js';
import User from '../models/User.js';
import SuperAdmin from '../models/SuperAdmin.js';
import mongoose from 'mongoose';
import { emitToCompany, emitToParticipantsAndRoom, emitToUser, getOnlineUserIds, isUserActiveInConversation, isUserActiveInTeamChannel } from '../socket.js';
import { createAndSendNotification } from './notificationController.js';
import {
  resolveMessengerActor,
  canCommunicate,
  canAccessConversation,
  getAuthorizedContacts,
  normalizeId,
  REGEN_SUPPORT_NAME,
} from '../utils/messengerAuth.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const assetsDir = path.resolve(__dirname, '..', '..', 'assets');

const ensureAssetsDir = async () => {
  await fs.promises.mkdir(assetsDir, { recursive: true });
};
const parseDataUri = (value) => {
  if (!value || typeof value !== 'string') return null;
  const marker = ';base64,';
  const markerIdx = value.indexOf(marker);
  if (markerIdx === -1) return null;
  const prefix = value.slice(0, markerIdx);
  const data = value.slice(markerIdx + marker.length);
  const match = prefix.match(/^data:([^;]+)/);
  if (!match) return null;
  return { mime: match[1], data };
};
const extFromMime = (mime) => {
  const m = String(mime || '').toLowerCase();
  if (m === 'image/jpeg' || m === 'image/jpg') return 'jpg';
  if (m === 'image/png') return 'png';
  if (m === 'image/gif') return 'gif';
  if (m === 'image/webp') return 'webp';
  if (m === 'application/pdf') return 'pdf';
  if (m.includes('webm')) return 'webm';
  if (m.includes('mp4')) return 'mp4';
  if (m.includes('quicktime') || m.includes('mov')) return 'mov';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('wav')) return 'wav';
  if (m.includes('mp3') || m.includes('mpeg')) return 'mp3';
  if (m.includes('m4a')) return 'm4a';
  if (m.includes('aac')) return 'aac';
  return 'bin';
};
const sanitizeFileBase = (name) => {
  return String(name || '').replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^_+|_+$/g, '').slice(0, 64) || 'file';
};
const saveAttachmentDataUri = async (dataUri, name, seed, index) => {
  const parsed = parseDataUri(dataUri);
  if (!parsed) return null;
  await ensureAssetsDir();
  const base = sanitizeFileBase(name);
  const extFromName = path.extname(base);
  const ext = extFromName || `.${extFromMime(parsed.mime)}`;
  const isVideo = parsed.mime.startsWith('video') || base.includes('video') || (ext === '.mp4' || ext === '.mov');
  const isVoice = parsed.mime.startsWith('audio') || base.includes('voice');
  const prefix = isVideo ? 'dm-video' : (isVoice ? 'dm-voice' : `dm-${sanitizeFileBase(seed)}`);
  const filename = `${prefix}-${Date.now()}-${index}${ext}`;
  const filePath = path.join(assetsDir, filename);
  await fs.promises.writeFile(filePath, Buffer.from(parsed.data, 'base64'));
  return `/assets/${filename}`;
};
const normalizeAttachment = async (att, seed, index) => {
  if (!att) return null;
  const data = att.data || att.url || att.dataUrl;
  let finalPath = null;
  if (typeof data === 'string' && data.startsWith('data:')) {
    finalPath = await saveAttachmentDataUri(data, att.name, seed, index);
  } else if (att.path) {
    finalPath = att.path;
  }
  if (finalPath) {
    finalPath = finalPath.replace(/\\/g, '/');
    const marker = '/assets/';
    const idx = finalPath.lastIndexOf(marker);
    if (idx >= 0) finalPath = `/assets/${finalPath.slice(idx + marker.length)}`;
    const isVideo = (att.type && att.type.startsWith('video')) || finalPath.includes('video') || (att.name && att.name.includes('video')) || /\.(mp4|mov|mkv)$/i.test(finalPath);
    const isVoice = (att.type && att.type.startsWith('audio')) || finalPath.includes('voice') || (att.name && att.name.includes('voice'));
    const detectedType = att.type || (isVideo ? 'video/webm' : (isVoice ? 'audio/webm' : (finalPath.endsWith('.m4a') ? 'audio/mp4' : (finalPath.endsWith('.aac') ? 'audio/aac' : (finalPath.endsWith('.webm') ? 'video/webm' : (finalPath.endsWith('.wav') ? 'audio/wav' : (finalPath.endsWith('.mp3') ? 'audio/mp3' : undefined)))))));
    return {
      path: finalPath,
      name: att.name || finalPath.split('/').pop(),
      type: detectedType,
      size: att.size,
      ...(att.duration !== undefined ? { duration: att.duration } : {}),
      ...(att.transcript ? { transcript: att.transcript } : {}),
    };
  }
  return null;
};

/** Emit a DM socket event strictly to the conversation's participants (never globally). */
async function emitToParticipants(participants, event, payload) {
  const unique = new Set((participants || []).map(normalizeId).filter(Boolean));
  await Promise.all(Array.from(unique).map((pid) => emitToUser(pid, event, payload)));
}

// ─── Get server-authorized Messenger contacts for caller's role ──
export const getMessengerContacts = async (req, res) => {
  try {
    const actor = await resolveMessengerActor(req.user?.userId, req.user?.role);
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    const contacts = await getAuthorizedContacts(actor, getOnlineUserIds(), {
      q: req.query?.q,
      limit: req.query?.limit,
      offset: req.query?.offset,
    });
    res.status(200).json(contacts);
  } catch (error) {
    console.error('[DM] getMessengerContacts error:', error);
    res.status(500).json({ message: error.message });
  }
};

// ─── Get or create a 1:1 conversation ───────────────────────────
export const getOrCreateConversation = async (req, res) => {
  try {
    const actor = await resolveMessengerActor(req.user?.userId, req.user?.role);
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    const recipientId = normalizeId(req.body?.recipientId);
    if (!recipientId) return res.status(400).json({ message: 'recipientId is required' });
    if (recipientId === actor.userId && recipientId.toLowerCase() !== 'regen-support') {
      return res.status(400).json({ message: 'Cannot create conversation with yourself' });
    }

    const target = await resolveMessengerActor(recipientId);
    const authCheck = canCommunicate(actor, target);
    if (!authCheck.allowed) {
      return res.status(403).json({ message: authCheck.reason || 'Communication not allowed' });
    }

    const participants = [actor.userId, target.userId].sort();
    const scope = authCheck.scope || 'company';
    const companyId = scope === 'company' ? (actor.companyId || target.companyId) : null;
    const directKey = `${scope}:${companyId ? String(companyId) : 'global'}:${participants.join('|')}`;

    const query = {
      isGroup: { $ne: true },
      participants: { $all: participants, $size: 2 },
    };
    if (companyId) {
      query.companyId = companyId;
    } else if (scope === 'superadmin_owners') {
      query.scope = 'superadmin_owners';
    }

    let convo = await Conversation.findOne(query);

    if (!convo) {
      try {
        convo = await Conversation.findOneAndUpdate(
          { directKey },
          {
            $setOnInsert: {
              ...(companyId ? { companyId } : {}),
              participants,
              isGroup: false,
              directKey,
              scope,
              createdBy: actor.userId,
            },
          },
          { upsert: true, new: true }
        );
      } catch (dupErr) {
        if (dupErr?.code === 11000) {
          convo = await Conversation.findOne({ $or: [{ directKey }, query] });
        } else {
          throw dupErr;
        }
      }
    }

    // Re-add missing participant if a deleted employee was re-added and matched by directKey
    if (convo) {
      const existingSet = new Set((convo.participants || []).map(normalizeId));
      const missing = participants.filter((p) => !existingSet.has(normalizeId(p)));
      if (missing.length > 0) {
        convo = await Conversation.findByIdAndUpdate(
          convo._id,
          { $addToSet: { participants: { $each: participants } } },
          { new: true }
        );
      }
    }

    const convoObj = convo.toObject ? convo.toObject() : { ...convo };
    delete convoObj.userKeys;
    if (convo.publicKeys) {
      convoObj.publicKeys = convo.publicKeys instanceof Map ? Object.fromEntries(convo.publicKeys) : convo.publicKeys;
    }

    res.status(200).json(convoObj);
  } catch (error) {
    console.error('[DM] getOrCreateConversation error:', error);
    res.status(500).json({ message: error.message });
  }
};

// ─── Create a multi-user Group conversation ─────────────────────
export const createGroupConversation = async (req, res) => {
  try {
    const actor = await resolveMessengerActor(req.user?.userId, req.user?.role);
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    const name = String(req.body?.name || '').trim();
    const rawIds = Array.isArray(req.body?.participantIds) ? req.body.participantIds : [];
    if (!name) return res.status(400).json({ message: 'Group name is required' });

    const uniquePeerIds = Array.from(
      new Set(rawIds.map(normalizeId).filter((id) => id && id !== actor.userId))
    );
    if (uniquePeerIds.length < 1) {
      return res.status(400).json({ message: 'Select at least one participant for the group' });
    }

    const verifiedParticipantIds = [actor.userId];
    for (const pid of uniquePeerIds) {
      const target = await resolveMessengerActor(pid);
      const authCheck = canCommunicate(actor, target);
      if (!authCheck.allowed) {
        return res.status(403).json({
          message: `Cannot add user "${pid}": ${authCheck.reason || 'Unauthorized'}`,
        });
      }
      verifiedParticipantIds.push(target.userId);
    }

    const scope = actor.isSuperAdmin ? 'superadmin_owners' : 'company';
    const companyId = scope === 'company' ? actor.companyId : null;

    const convo = new Conversation({
      ...(companyId ? { companyId } : {}),
      participants: Array.from(new Set(verifiedParticipantIds)),
      isGroup: true,
      name: name.slice(0, 80),
      createdBy: actor.userId,
      scope,
      lastMessage: {
        content: `${actor.name} created group "${name.slice(0, 80)}"`,
        senderId: actor.userId,
        timestamp: new Date(),
      },
    });
    await convo.save();

    await emitToParticipants(convo.participants, 'dm:change', {
      action: 'group_create',
      conversationId: convo._id.toString(),
      senderId: actor.userId,
    });

    // Notify invited peers that they were added to a new group
    const groupTitle = convo.name;
    for (const pid of verifiedParticipantIds) {
      if (pid === actor.userId) continue;
      await createAndSendNotification({
        id: `grp-${convo._id.toString()}-${pid}`,
        companyId: convo.companyId || null,
        userId: pid,
        type: 'text_message',
        title: `New Group: ${groupTitle}`,
        message: `${actor.name || actor.username} added you to "${groupTitle}"`,
        senderId: actor.userId,
        senderName: actor.name || actor.username,
        conversationId: convo._id.toString(),
        metadata: { isGroup: true, groupName: groupTitle },
      });
    }

    const convoObj = convo.toObject ? convo.toObject() : { ...convo };
    delete convoObj.userKeys;
    if (convo.publicKeys) {
      convoObj.publicKeys = convo.publicKeys instanceof Map ? Object.fromEntries(convo.publicKeys) : convo.publicKeys;
    }

    res.status(201).json(convoObj);
  } catch (error) {
    console.error('[DM] createGroupConversation error:', error);
    res.status(500).json({ message: error.message });
  }
};

// ─── List all conversations (1:1 + groups) for the current user ─
export const getMyConversations = async (req, res) => {
  try {
    const actor = await resolveMessengerActor(req.user?.userId, req.user?.role);
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    const myId = actor.userId;
    const onlineSet = getOnlineUserIds();

    let filter;
    if (actor.isSuperAdmin) {
      // Super Admin sees owner 1:1 conversations AND company-wide ReGen Support conversations
      filter = {
        $or: [
          { participants: myId, scope: 'superadmin_owners' },
          { scope: 'company_support' },
          { participants: myId, companyId: null },
          { participants: myId, companyId: { $exists: false } },
        ],
      };
    } else if (actor.companyId) {
      if (actor.hasSuperAdminAccount) {
        // Dual-role Company Owner sees own-company conversations + own company's REGEN-SUPPORT threads,
        // NEVER other companies' Super Admin support channels.
        filter = {
          $or: [
            { participants: myId, companyId: actor.companyId, scope: { $ne: 'superadmin_owners' } },
            { scope: 'company_support', companyId: actor.companyId },
            { participants: myId, scope: 'superadmin_owners', companyId: actor.companyId },
          ],
        };
      } else {
        // Company owner/admin/employee sees own-company conversations, owner<->SA convos, AND their company's ReGen Support thread
        filter = {
          $or: [
            { participants: myId, companyId: actor.companyId },
            { scope: 'company_support', companyId: actor.companyId },
            ...(actor.isOwnerOrAdmin ? [{ participants: myId, scope: 'superadmin_owners' }] : []),
          ],
        };
      }
    } else {
      filter = { participants: myId };
    }

    const rawConvos = await Conversation.find(filter).sort({ updatedAt: -1 }).lean();

    // Deduplicate any historical duplicate 1:1 conversations by canonical (scope, companyId, sortedParticipants)
    const seenConvoKeys = new Set();
    const convos = [];
    for (const c of rawConvos) {
      if (!c.isGroup && Array.isArray(c.participants) && c.participants.length === 2) {
        const sortedP = c.participants.map((p) => normalizeId(p)).sort().join('|');
        const canonKey = `${c.scope || 'company'}:${c.companyId ? String(c.companyId) : 'global'}:${sortedP}`;
        if (seenConvoKeys.has(canonKey)) continue;
        seenConvoKeys.add(canonKey);
      }
      convos.push(c);
    }

    // Resolve participant profiles, company metadata & unread counts
    const allParticipantIds = new Set();
    const companyIds = new Set();
    for (const c of convos) {
      for (const pid of c.participants || []) allParticipantIds.add(normalizeId(pid));
      if (c.companyId) companyIds.add(String(c.companyId));
    }

    const companyMap = new Map();
    if (companyIds.size > 0) {
      const comps = await Company.find({ _id: { $in: Array.from(companyIds) } })
        .select('_id name logo ownerId ownerName status')
        .lean();
      for (const comp of comps) companyMap.set(comp._id.toString(), comp);
    }

    const profileMap = new Map();
    await Promise.all(
      Array.from(allParticipantIds).map(async (pid) => {
        const resolved = await resolveMessengerActor(pid);
        if (resolved) {
          const isSa = resolved.isSuperAdmin && !actor.isSuperAdmin;
          profileMap.set(pid, {
            userId: resolved.userId,
            username: resolved.username,
            name: isSa ? REGEN_SUPPORT_NAME : resolved.name,
            role: resolved.role,
            company: isSa ? REGEN_SUPPORT_NAME : resolved.company,
            avatar: resolved.avatar,
            online: onlineSet.has(resolved.userId),
            lastActive: resolved.lastActive ? new Date(resolved.lastActive).toISOString() : null,
            isSupport: isSa,
          });
        }
      })
    );

    const result = await Promise.all(
      convos.map(async (c) => {
        const unread = await DirectMessage.countDocuments({
          conversationId: c._id,
          senderId: { $ne: myId },
          readBy: { $ne: myId },
          deletedFor: { $ne: myId },
        });
        const participantDetails = (c.participants || [])
          .map((pid) => profileMap.get(normalizeId(pid)) || { userId: pid, name: pid, role: '', online: onlineSet.has(pid) });
        const compInfo = c.companyId ? companyMap.get(String(c.companyId)) : null;
        let otherPeer = !c.isGroup
          ? (participantDetails.find((p) => p.userId && p.userId !== myId) || null)
          : null;
        if (c.scope === 'company_support') {
          otherPeer = actor.isSuperAdmin
            ? {
                userId: `company:${c.companyId}`,
                name: `${compInfo?.name || 'Company'} (All Team)`,
                role: 'company_support',
                company: compInfo?.name || '',
                avatar: compInfo?.logo || '',
                online: false,
              }
            : {
                userId: 'regen_support',
                name: REGEN_SUPPORT_NAME,
                role: 'param',
                company: REGEN_SUPPORT_NAME,
                avatar: '',
                online: true,
                isSupport: true,
              };
        }
        const keysObj = c.publicKeys
          ? (c.publicKeys instanceof Map ? Object.fromEntries(c.publicKeys) : c.publicKeys)
          : {};
        const { userKeys: _omittedUserKeys, ...safeConvo } = c;
        return {
          ...safeConvo,
          name: c.scope === 'company_support'
            ? (actor.isSuperAdmin ? `${compInfo?.name || 'Company'} — ReGen Support` : REGEN_SUPPORT_NAME)
            : safeConvo.name,
          companyName: compInfo?.name || '',
          companyLogo: compInfo?.logo || '',
          publicKeys: keysObj,
          unreadCount: unread,
          otherUser: otherPeer,
          participantDetails,
        };
      })
    );

    const filteredResult = result.filter((c) => {
      if (c.isGroup || c.scope === 'company_support') return true;
      return Boolean(c.otherUser && c.otherUser.userId && c.otherUser.userId !== myId);
    });

    res.status(200).json(filteredResult);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ─── Get messages for a conversation ────────────────────────────
export const getConversationMessages = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const actor = await resolveMessengerActor(req.user?.userId, req.user?.role);
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    const convo = await Conversation.findById(conversationId);
    const access = canAccessConversation(actor, convo);
    if (!access.allowed) {
      return res.status(convo ? 403 : 404).json({ message: access.reason });
    }

    const limit = Math.min(parseInt(req.query.limit) || 100, 500);
    const before = req.query.before;

    const filter = { conversationId: convo._id, deletedFor: { $ne: actor.userId } };
    if (before) filter.createdAt = { $lt: new Date(before) };

    const msgs = await DirectMessage.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    // Active web/client UI fetching the latest open thread (without x-skip-auto-read)
    // marks unread incoming messages read and broadcasts the genuine read receipt.
    const skipAutoRead = req.headers['x-skip-auto-read'] === '1';
    if (!skipAutoRead && !before && msgs.length > 0) {
      const upd = await DirectMessage.updateMany(
        {
          conversationId: convo._id,
          senderId: { $ne: actor.userId },
          readBy: { $ne: actor.userId },
        },
        { $addToSet: { readBy: actor.userId } }
      );
      if (upd?.modifiedCount > 0) {
        for (const m of msgs) {
          if (m.senderId !== actor.userId) {
            const rb = Array.isArray(m.readBy) ? m.readBy : [];
            if (!rb.includes(actor.userId)) m.readBy = [...rb, actor.userId];
          }
        }
        await emitToParticipantsAndRoom(
          convo.participants,
          `dm:${convo._id.toString()}`,
          'dm:change',
          {
            action: 'read',
            conversationId: convo._id.toString(),
            userId: actor.userId,
            readBy: [actor.userId],
          }
        );
      }
    }

    const keysObj = convo.publicKeys
      ? (convo.publicKeys instanceof Map ? Object.fromEntries(convo.publicKeys) : convo.publicKeys)
      : {};
    try {
      res.setHeader('x-conversation-keys', JSON.stringify(keysObj));
      res.setHeader('Access-Control-Expose-Headers', 'x-conversation-keys');
    } catch (_) {}

    res.status(200).json(msgs.reverse());
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ─── Get E2E public keys for a conversation ─────────────────────
export const getConversationKeys = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const actor = await resolveMessengerActor(req.user?.userId, req.user?.role);
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    const convo = await Conversation.findById(conversationId);
    const access = canAccessConversation(actor, convo);
    if (!access.allowed) {
      return res.status(convo ? 403 : 404).json({ message: access.reason });
    }

    const keysObj = convo.publicKeys
      ? (convo.publicKeys instanceof Map ? Object.fromEntries(convo.publicKeys) : convo.publicKeys)
      : {};

    res.status(200).json({ conversationId, publicKeys: keysObj });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ─── Get user's own persistent E2E keys for conversation ────────
export const getUserConversationKey = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const actor = await resolveMessengerActor(req.user?.userId, req.user?.role);
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    const convo = await Conversation.findById(conversationId);
    const access = canAccessConversation(actor, convo);
    if (!access.allowed) {
      return res.status(convo ? 403 : 404).json({ message: access.reason });
    }

    const myId = actor.userId;
    const privKey = convo.userKeys ? (convo.userKeys instanceof Map ? convo.userKeys.get(myId) : convo.userKeys[myId]) : null;
    const pubKey = convo.publicKeys ? (convo.publicKeys instanceof Map ? convo.publicKeys.get(myId) : convo.publicKeys[myId]) : null;

    res.status(200).json({
      conversationId,
      userId: myId,
      privateKey: privKey || null,
      publicKey: pubKey || null,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ─── Store user's persistent E2E keys for conversation ──────────
export const storeUserConversationKey = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const actor = await resolveMessengerActor(req.user?.userId, req.user?.role);
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    const { privateKey, publicKey } = req.body;
    if (!publicKey) return res.status(400).json({ message: 'publicKey is required' });

    const convo = await Conversation.findById(conversationId);
    const access = canAccessConversation(actor, convo);
    if (!access.allowed) {
      return res.status(convo ? 403 : 404).json({ message: access.reason });
    }

    const myId = actor.userId;
    if (!convo.publicKeys) convo.publicKeys = new Map();
    if (!convo.userKeys) convo.userKeys = new Map();

    const pubVal = typeof publicKey === 'string' ? publicKey : JSON.stringify(publicKey);
    if (convo.publicKeys instanceof Map) {
      convo.publicKeys.set(myId, pubVal);
    } else {
      convo.publicKeys[myId] = pubVal;
    }

    if (privateKey) {
      const privVal = typeof privateKey === 'string' ? privateKey : JSON.stringify(privateKey);
      if (convo.userKeys instanceof Map) {
        convo.userKeys.set(myId, privVal);
      } else {
        convo.userKeys[myId] = privVal;
      }
    }
    await convo.save();

    const activeKeys = convo.publicKeys
      ? (convo.publicKeys instanceof Map ? Object.fromEntries(convo.publicKeys) : convo.publicKeys)
      : {};

    await emitToParticipants(convo.participants, 'dm:key-exchange', {
      conversationId: convo._id.toString(),
      userId: myId,
      publicKey: pubVal,
      publicKeys: activeKeys,
    });

    res.status(200).json({ success: true, conversationId, publicKeys: activeKeys });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ─── Multipart media / video / voice file upload ───────────────
export const uploadMediaAttachment = async (req, res) => {
  try {
    const actor = await resolveMessengerActor(req.user?.userId, req.user?.role);
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });

    const relPath = `/assets/${req.file.filename}`;
    const originalName = req.file.originalname || req.file.filename;
    const lower = originalName.toLowerCase();
    const mime =
      req.file.mimetype && req.file.mimetype !== 'application/octet-stream'
        ? req.file.mimetype
        : lower.endsWith('.mp4')
        ? 'video/mp4'
        : lower.endsWith('.mov')
        ? 'video/quicktime'
        : lower.endsWith('.webm')
        ? 'video/webm'
        : lower.endsWith('.m4a')
        ? 'audio/mp4'
        : lower.endsWith('.aac')
        ? 'audio/aac'
        : 'application/octet-stream';

    res.status(201).json({
      path: relPath,
      name: originalName,
      type: mime,
      size: req.file.size,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

function describeAttachmentsSummary(attachments, contentText, { isVoice, encrypted, senderName, isGroup }) {
  const list = Array.isArray(attachments) ? attachments : [];
  const trimmed = String(contentText || '').trim();
  const prefix = isGroup && senderName ? `${senderName}: ` : '';
  const verbPrefix = senderName ? `${senderName} ` : '';

  if (isVoice) {
    return trimmed && !encrypted ? `${verbPrefix}sent a voice message: ${trimmed}` : `${verbPrefix}sent a voice message`;
  }
  const hasVideo = list.some((a) => String(a?.type || '').startsWith('video') || /\.(mp4|mov|mkv|webm)$/i.test(String(a?.name || a?.path || '')));
  if (hasVideo) {
    return trimmed && !encrypted ? `${verbPrefix}sent a video: ${trimmed}` : `${verbPrefix}sent a video`;
  }
  const imageCount = list.filter((a) => String(a?.type || '').startsWith('image') || /\.(png|jpe?g|gif|webp)$/i.test(String(a?.name || a?.path || ''))).length;
  if (imageCount > 0) {
    const label = imageCount > 1 ? `${imageCount} photos` : 'a photo';
    return trimmed && !encrypted ? `${verbPrefix}sent ${label}: ${trimmed}` : `${verbPrefix}sent ${label}`;
  }
  if (list.length > 0) {
    const firstName = list[0]?.name || 'file';
    return trimmed && !encrypted
      ? `${verbPrefix}sent ${firstName}: ${trimmed}`
      : `${verbPrefix}sent an attachment: ${firstName}`;
  }
  if (encrypted) {
    return `${verbPrefix}sent an encrypted message`;
  }
  if (trimmed) {
    return `${prefix}${trimmed}`;
  }
  return `${verbPrefix}sent a message`;
}

// ─── Send a direct or group message ─────────────────────────────
export const sendDirectMessage = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const actor = await resolveMessengerActor(req.user?.userId, req.user?.role);
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    const convo = await Conversation.findById(conversationId);
    const access = canAccessConversation(actor, convo);
    if (!access.allowed) {
      return res.status(convo ? 403 : 404).json({ message: access.reason });
    }

    const myId = actor.userId;
    const isSaSupportMsg = actor.isSuperAdmin && (convo.scope === 'superadmin_owners' || convo.scope === 'company_support');
    const senderDisplay = isSaSupportMsg ? REGEN_SUPPORT_NAME : (actor.name || actor.username || myId);
    const body = { ...req.body };
    body.conversationId = convo._id;
    body.companyId = convo.companyId || undefined;
    body.senderId = myId;
    body.senderName = senderDisplay;
    body.isSupportMessage = isSaSupportMsg;
    body.supportDisplaySender = isSaSupportMsg ? REGEN_SUPPORT_NAME : '';
    body.auditSenderId = myId;

    const isSupportConvo = convo.scope === 'company_support' || convo.scope === 'superadmin_owners';
    // Resolve recipients (for support threads, isolate SuperAdmin vs Company User identities strictly)
    let recipients = (convo.participants || []).map(normalizeId).filter((p) => p && p !== myId);
    let supportSaIds = [];
    if (isSupportConvo) {
      const sas = await SuperAdmin.find({ status: { $ne: 'inactive' } }).select('adminId').lean();
      supportSaIds = sas.map((s) => s.adminId).filter(Boolean);
      if (actor.isSuperAdmin) {
        if (convo.scope === 'company_support' && convo.companyId) {
          const companyUsers = await User.find({
            companyId: convo.companyId,
            status: { $ne: 'inactive' },
          }).select('userId').lean();
          recipients = Array.from(new Set(companyUsers.map((u) => u.userId).filter((id) => id && id !== myId)));
        }
      } else {
        // Non-SA replying to REGEN-SUPPORT: route reply notifications ONLY to Super Admin accounts
        recipients = Array.from(new Set(supportSaIds.filter((id) => id && id !== myId)));
      }
    }

    const senderIdentities = new Set(
      [myId, actor.username, actor._id]
        .map((s) => String(s || '').trim().toLowerCase())
        .filter(Boolean)
    );
    const activeRecipients = [];
    const inactiveRecipients = [];
    for (const rId of recipients) {
      if (!rId || senderIdentities.has(String(rId).trim().toLowerCase())) continue;
      if (isUserActiveInConversation(rId, convo._id.toString())) {
        activeRecipients.push(rId);
      } else {
        inactiveRecipients.push(rId);
      }
    }

    // Receiver-side UI triggers explicit read receipts (dm:read / PUT /read) once rendered in chat
    body.readBy = [myId];

    // Handle attachments (voice notes, images, videos, files)
    if (Array.isArray(body.attachments)) {
      const seed = `dm-${conversationId}-${myId}`;
      const normalized = [];
      for (let i = 0; i < body.attachments.length; i++) {
        const saved = await normalizeAttachment(body.attachments[i], seed, i);
        if (saved) normalized.push(saved);
      }
      body.attachments = normalized;
    }

    const clientMessageId = String(body.clientMessageId || body.messageId || '').trim();
    if (clientMessageId) {
      body.clientMessageId = clientMessageId;
      const existingMsg = await DirectMessage.findOne({ clientMessageId }).lean();
      if (existingMsg) {
        return res.status(200).json(existingMsg);
      }
    } else {
      delete body.clientMessageId;
    }

    let msg;
    try {
      msg = new DirectMessage(body);
      await msg.save();
    } catch (saveErr) {
      if (saveErr?.code === 11000 && clientMessageId) {
        const existingMsg = await DirectMessage.findOne({ clientMessageId }).lean();
        if (existingMsg) return res.status(200).json(existingMsg);
      }
      throw saveErr;
    }

    const isVoice =
      body.isVoice ||
      (Array.isArray(msg.attachments) &&
        msg.attachments.some((a) => a.type?.startsWith('audio') || a.isVoice));
    const hasVideo =
      Array.isArray(msg.attachments) &&
      msg.attachments.some((a) => a.type?.startsWith('video') || /\.(mp4|mov|mkv|webm)$/i.test(String(a.name || a.path || '')));
    const hasImage =
      Array.isArray(msg.attachments) &&
      msg.attachments.some((a) => a.type?.startsWith('image') || /\.(png|jpe?g|gif|webp)$/i.test(String(a.name || a.path || '')));

    const preview = body.encrypted
      ? '🔒 Encrypted message'
      : isVoice
      ? '🎤 Voice message'
      : hasVideo
      ? (body.content ? `🎥 ${body.content}` : '🎥 Video')
      : hasImage
      ? (body.content ? `📷 ${body.content}` : '📷 Photo')
      : body.content || (msg.attachments?.[0]?.name ? `📎 ${msg.attachments[0].name}` : '[attachment]');
    convo.lastMessage = { content: preview, senderId: myId, timestamp: msg.createdAt };
    await convo.save();

    // Emit strictly to all participants + active conversation sockets for zero-latency delivery
    const activeKeys = convo.publicKeys
      ? (convo.publicKeys instanceof Map ? Object.fromEntries(convo.publicKeys) : convo.publicKeys)
      : {};

    const serializedMsg = msg.toObject ? msg.toObject() : { ...msg };
    serializedMsg.conversationId = convo._id.toString();

    const dmEventPayload = {
      action: 'create',
      conversationId: convo._id.toString(),
      senderId: myId,
      message: serializedMsg,
      publicKeys: activeKeys,
    };

    const emitTargets = Array.from(new Set([...(convo.participants || []), ...recipients, myId]));
    const socketEmitOptions = isSupportConvo
      ? actor.isSuperAdmin
        ? { superAdminIds: [myId], companyUserIds: recipients }
        : { superAdminIds: supportSaIds, companyUserIds: [myId] }
      : { companyUserIds: emitTargets };
    await emitToParticipantsAndRoom(
      emitTargets,
      `dm:${convo._id.toString()}`,
      'dm:change',
      dmEventPayload,
      socketEmitOptions
    );

    const notificationMessage = describeAttachmentsSummary(msg.attachments, body.content, {
      isVoice,
      encrypted: !!body.encrypted,
      senderName: senderDisplay,
      isGroup: !!convo.isGroup,
    });

    const effectiveNotifSenderName =
      isSupportConvo && actor.isSuperAdmin ? REGEN_SUPPORT_NAME : senderDisplay;
    const notifTargetRole = isSupportConvo
      ? (actor.isSuperAdmin ? 'user' : 'param')
      : 'user';

    // Notify ONLY inactive participants (suppresses redundant sound/vibration/notification when actively in conversation)
    for (const recipientId of inactiveRecipients) {
      await createAndSendNotification({
        id: `dm-${msg._id.toString()}-${recipientId}`,
        companyId: convo.companyId || actor.companyId || null,
        userId: recipientId,
        targetRole: notifTargetRole,
        type: isVoice ? 'voice_message' : 'text_message',
        title: isSupportConvo
          ? (actor.isSuperAdmin ? REGEN_SUPPORT_NAME : `${REGEN_SUPPORT_NAME} • ${senderDisplay}`)
          : (convo.isGroup ? `${convo.name} • ${senderDisplay}` : senderDisplay),
        message: notificationMessage,
        senderId: myId,
        senderName: effectiveNotifSenderName,
        conversationId: convo._id.toString(),
        metadata: {
          messageId: msg._id.toString(),
          auditSenderId: myId,
          targetRole: notifTargetRole || undefined,
          replyFromUserId: isSupportConvo && !actor.isSuperAdmin ? myId : undefined,
          replyFromCompanyId: isSupportConvo && !actor.isSuperAdmin ? (convo.companyId || actor.companyId || undefined) : undefined,
          isVoice: !!isVoice,
          hasVideo: !!hasVideo,
          hasImage: !!hasImage,
          encrypted: !!body.encrypted,
          isGroup: !!convo.isGroup,
          groupName: convo.isGroup ? convo.name : undefined,
          supportType: convo.supportType || undefined,
        },
      });
    }

    res.status(201).json(msg);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// ─── Mark messages as read ──────────────────────────────────────
export const markAsRead = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const actor = await resolveMessengerActor(req.user?.userId, req.user?.role);
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    const convo = await Conversation.findById(conversationId);
    const access = canAccessConversation(actor, convo);
    if (!access.allowed) {
      return res.status(convo ? 403 : 404).json({ message: access.reason });
    }

    const upd = await DirectMessage.updateMany(
      { conversationId: convo._id, senderId: { $ne: actor.userId }, readBy: { $ne: actor.userId } },
      { $addToSet: { readBy: actor.userId } }
    );

    if (upd?.modifiedCount > 0) {
      await emitToParticipantsAndRoom(
        convo.participants,
        `dm:${convo._id.toString()}`,
        'dm:change',
        {
          action: 'read',
          conversationId: convo._id.toString(),
          userId: actor.userId,
          readBy: [actor.userId],
        }
      );
    }

    res.status(200).json({ success: true });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ─── Store E2E public key ───────────────────────────────────────
export const storePublicKey = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const actor = await resolveMessengerActor(req.user?.userId, req.user?.role);
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    const { publicKey } = req.body;
    if (!publicKey) return res.status(400).json({ message: 'publicKey is required' });

    const convo = await Conversation.findById(conversationId);
    const access = canAccessConversation(actor, convo);
    if (!access.allowed) {
      return res.status(convo ? 403 : 404).json({ message: access.reason });
    }

    if (!convo.publicKeys) convo.publicKeys = new Map();
    const pubVal = typeof publicKey === 'string' ? publicKey : JSON.stringify(publicKey);
    if (convo.publicKeys instanceof Map) {
      convo.publicKeys.set(actor.userId, pubVal);
    } else {
      convo.publicKeys[actor.userId] = pubVal;
    }
    await convo.save();

    const activeKeys = convo.publicKeys
      ? (convo.publicKeys instanceof Map ? Object.fromEntries(convo.publicKeys) : convo.publicKeys)
      : {};

    await emitToParticipants(convo.participants, 'dm:key-exchange', {
      conversationId: convo._id.toString(),
      userId: actor.userId,
      publicKey: typeof publicKey === 'string' ? publicKey : JSON.stringify(publicKey),
      publicKeys: activeKeys,
    });

    res.status(200).json({ success: true, publicKeys: activeKeys });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ─── Edit a direct message ──────────────────────────────────────
export const editDirectMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const actor = await resolveMessengerActor(req.user?.userId, req.user?.role);
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    const msg = await DirectMessage.findById(messageId);
    if (!msg) return res.status(404).json({ message: 'Message not found' });
    if (msg.senderId !== actor.userId) return res.status(403).json({ message: 'You can only edit your own messages' });

    const convo = await Conversation.findById(msg.conversationId);
    const access = canAccessConversation(actor, convo);
    if (!access.allowed) return res.status(403).json({ message: access.reason });

    const { content, iv, encrypted } = req.body;
    msg.content = content;
    if (iv !== undefined) msg.iv = iv;
    if (encrypted !== undefined) msg.encrypted = encrypted;
    msg.editedAt = new Date();
    await msg.save();

    if (convo) {
      await emitToParticipants(convo.participants, 'dm:change', {
        action: 'update',
        conversationId: msg.conversationId.toString(),
        messageId: msg._id.toString(),
      });
    }

    res.status(200).json(msg);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ─── Delete a direct message ────────────────────────────────────
export const deleteDirectMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const mode = (req.query.mode || req.body?.mode || 'for_everyone').toString();
    const actor = await resolveMessengerActor(req.user?.userId, req.user?.role);
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    const msg = await DirectMessage.findById(messageId);
    if (!msg) return res.status(404).json({ message: 'Message not found' });

    const convo = await Conversation.findById(msg.conversationId);
    const access = canAccessConversation(actor, convo);
    if (!access.allowed) return res.status(403).json({ message: access.reason });

    if (mode === 'for_me') {
      // Delete for Me only: push actor.userId to deletedFor
      await DirectMessage.updateOne(
        { _id: msg._id },
        { $addToSet: { deletedFor: actor.userId } }
      );
      return res.status(200).json({ message: 'Message deleted for you', mode: 'for_me' });
    }

    // Delete for Everyone: only sender or owner/superadmin
    if (msg.senderId !== actor.userId && !['param', 'owner'].includes(actor.role)) {
      return res.status(403).json({ message: 'You can only delete your own messages for everyone' });
    }

    const convoId = msg.conversationId;
    await DirectMessage.deleteOne({ _id: msg._id });

    if (convo) {
      await emitToParticipants(convo.participants, 'dm:change', {
        action: 'delete',
        conversationId: convoId.toString(),
        messageId: msg._id.toString(),
        deletedForEveryone: true,
      });
    }

    res.status(200).json({ message: 'Message deleted for everyone', mode: 'for_everyone' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ─── Authenticated Media Download (Images, Videos, Documents) ───
export const downloadMediaAttachment = async (req, res) => {
  try {
    const actor = await resolveMessengerActor(req.user?.userId, req.user?.role);
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    const rawParam = String(req.params.filename || '').trim();
    const safeFilename = path.basename(rawParam);
    if (!safeFilename || safeFilename !== rawParam || safeFilename.includes('..') || safeFilename.includes('\0')) {
      return res.status(400).json({ message: 'Invalid media filename' });
    }

    const fullPath = path.resolve(assetsDir, safeFilename);
    if (!fullPath.startsWith(assetsDir + path.sep) || !fs.existsSync(fullPath)) {
      return res.status(404).json({ message: 'Media file not found' });
    }

    const relPath = `/assets/${safeFilename}`;
    let authorized = false;
    let downloadName = safeFilename;

    const dms = await DirectMessage.find({ 'attachments.path': relPath }).lean();
    for (const dm of dms) {
      const convo = await Conversation.findById(dm.conversationId).lean();
      const access = canAccessConversation(actor, convo);
      if (access.allowed) {
        authorized = true;
        const att = (dm.attachments || []).find((a) => a.path === relPath);
        if (att?.name) downloadName = sanitizeFileBase(att.name);
        break;
      }
    }

    if (!authorized) {
      const teamMsgs = await Message.find({ 'attachments.path': relPath }).lean();
      for (const teamMsg of teamMsgs) {
        if (actor.companyId && String(teamMsg.companyId) === String(actor.companyId)) {
          authorized = true;
          const att = (teamMsg.attachments || []).find((a) => a.path === relPath);
          if (att?.name) downloadName = sanitizeFileBase(att.name);
          break;
        }
      }
    }

    if (!authorized) {
      return res.status(403).json({ message: 'Forbidden: unauthorized media access' });
    }

    const stat = await fs.promises.stat(fullPath);
    const asDownload = req.query.download === '1' || req.query.download === 'true';
    res.type(path.extname(safeFilename) || 'application/octet-stream');
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader(
      'Content-Disposition',
      `${asDownload ? 'attachment' : 'inline'}; filename="${downloadName.replace(/"/g, '')}"`
    );

    const stream = fs.createReadStream(fullPath);
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
    });
    stream.pipe(res);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// ─── WhatsApp-Style Message Forwarding (DM & Team Channel) ──────
export const forwardMessages = async (req, res) => {
  try {
    const actor = await resolveMessengerActor(req.user?.userId, req.user?.role);
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    const {
      sourceType = 'dm',
      messageId,
      targetConversationIds = [],
      targetUserIds = [],
      includeTeamChannel = false,
      clientForwardId = '',
      contentOverride,
      encryptedPayloads = {},
    } = req.body || {};

    if (!messageId) {
      return res.status(400).json({ message: 'messageId is required' });
    }

    // 1. Load & authorize source message
    let sourceDoc = null;
    let sourceConvoId = '';
    if (sourceType === 'team') {
      sourceDoc = await Message.findOne({
        $or: [
          { messageId: String(messageId) },
          ...(mongoose.isValidObjectId(messageId) ? [{ _id: new mongoose.Types.ObjectId(messageId) }] : []),
        ],
      }).lean();
      if (!sourceDoc) return res.status(404).json({ message: 'Source team message not found' });
      if (!actor.companyId || String(sourceDoc.companyId) !== String(actor.companyId)) {
        return res.status(403).json({ message: 'Forbidden: cross-company message forward denied' });
      }
      sourceConvoId = `team:${sourceDoc.companyId}`;
    } else {
      sourceDoc = await DirectMessage.findById(messageId).lean();
      if (!sourceDoc) return res.status(404).json({ message: 'Source message not found' });
      const sourceConvo = await Conversation.findById(sourceDoc.conversationId).lean();
      const srcAccess = canAccessConversation(actor, sourceConvo);
      if (!srcAccess.allowed) {
        return res.status(403).json({ message: srcAccess.reason || 'Forbidden' });
      }
      sourceConvoId = String(sourceDoc.conversationId);
    }

    if (sourceDoc.deletedForEveryone || (Array.isArray(sourceDoc.deletedFor) && sourceDoc.deletedFor.includes(actor.userId))) {
      return res.status(400).json({ message: 'Cannot forward a deleted message' });
    }

    const myId = actor.userId;
    const batchId = String(clientForwardId || `fwd-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    const reusedAttachments = Array.isArray(sourceDoc.attachments) ? sourceDoc.attachments : [];
    const plainContent = contentOverride !== undefined ? String(contentOverride) : String(sourceDoc.content || '');
    const forwardedMeta = {
      messageId: String(sourceDoc._id || sourceDoc.messageId || messageId),
      conversationId: sourceConvoId,
      senderId: String(sourceDoc.senderId || ''),
      senderName: String(sourceDoc.senderName || sourceDoc.senderId || ''),
      sourceType: sourceType === 'team' ? 'team' : 'dm',
    };

    const targetConvoMap = new Map();

    // 2. Resolve explicit targetConversationIds
    for (const rawCid of Array.isArray(targetConversationIds) ? targetConversationIds : []) {
      const cid = normalizeId(rawCid);
      if (!cid || !mongoose.isValidObjectId(cid)) continue;
      const convo = await Conversation.findById(cid);
      const access = canAccessConversation(actor, convo);
      if (access.allowed && convo) {
        targetConvoMap.set(convo._id.toString(), convo);
      }
    }

    // 3. Resolve targetUserIds -> find or create 1:1 conversation (preventing duplicates)
    for (const rawUid of Array.isArray(targetUserIds) ? targetUserIds : []) {
      const uid = normalizeId(rawUid);
      if (!uid || uid === myId) continue;
      const target = await resolveMessengerActor(uid);
      const perm = canCommunicate(actor, target);
      if (!perm.allowed) continue;

      const participants = [myId, target.userId].sort();
      const convoQuery = {
        isGroup: false,
        participants: { $all: participants, $size: 2 },
        scope: perm.scope,
      };
      if (perm.scope === 'company') {
        convoQuery.companyId = actor.companyId;
      }

      let convo = await Conversation.findOne(convoQuery);
      if (!convo) {
        convo = new Conversation({
          companyId: perm.scope === 'company' ? actor.companyId : undefined,
          participants,
          isGroup: false,
          scope: perm.scope,
          supportType: perm.scope === 'superadmin_owners' ? 'owner_direct' : null,
          createdBy: myId,
        });
        await convo.save();
      }
      targetConvoMap.set(convo._id.toString(), convo);
    }

    if (targetConvoMap.size === 0 && !includeTeamChannel) {
      return res.status(400).json({ message: 'At least one authorized recipient or conversation is required' });
    }

    const createdResults = [];
    const skippedTargets = [];

    // 4. Deliver to each target DM / Group / Support conversation
    for (const [cid, convo] of targetConvoMap.entries()) {
      const idempotencyKey = `${batchId}:dm:${cid}`;
      const existingDup = await DirectMessage.findOne({ clientMessageId: idempotencyKey }).lean();
      if (existingDup) {
        createdResults.push(existingDup);
        continue;
      }

      const isSaSupportMsg = actor.isSuperAdmin && (convo.scope === 'superadmin_owners' || convo.scope === 'company_support');
      const senderDisplay = isSaSupportMsg ? REGEN_SUPPORT_NAME : (actor.name || actor.username || myId);
      const encOverride = encryptedPayloads && typeof encryptedPayloads === 'object' ? encryptedPayloads[cid] : null;
      const useEncrypted = !!(encOverride && encOverride.encrypted && encOverride.content);

      const newMsg = new DirectMessage({
        conversationId: convo._id,
        companyId: convo.companyId || undefined,
        senderId: myId,
        senderName: senderDisplay,
        content: useEncrypted ? String(encOverride.content) : plainContent,
        iv: useEncrypted ? String(encOverride.iv || '') : '',
        encrypted: useEncrypted,
        messageType: sourceDoc.messageType && sourceDoc.messageType !== 'call' ? sourceDoc.messageType : 'text',
        clientMessageId: idempotencyKey,
        attachments: reusedAttachments,
        readBy: [myId],
        isForwarded: true,
        forwardedFrom: forwardedMeta,
        forwardBatchId: batchId,
        isSupportMessage: isSaSupportMsg,
        supportDisplaySender: isSaSupportMsg ? REGEN_SUPPORT_NAME : '',
        auditSenderId: myId,
      });
      await newMsg.save();

      const isVoice = reusedAttachments.some((a) => a?.type?.startsWith('audio') || a?.isVoice);
      const hasVideo = reusedAttachments.some((a) => a?.type?.startsWith('video') || /\.(mp4|mov|mkv|webm)$/i.test(String(a?.name || a?.path || '')));
      const hasImage = reusedAttachments.some((a) => a?.type?.startsWith('image') || /\.(png|jpe?g|gif|webp)$/i.test(String(a?.name || a?.path || '')));

      const preview = useEncrypted
        ? '↪ 🔒 Forwarded encrypted message'
        : isVoice
        ? '↪ 🎤 Forwarded voice message'
        : hasVideo
        ? (plainContent ? `↪ 🎥 ${plainContent}` : '↪ 🎥 Forwarded video')
        : hasImage
        ? (plainContent ? `↪ 📷 ${plainContent}` : '↪ 📷 Forwarded photo')
        : plainContent
        ? `↪ ${plainContent}`
        : (reusedAttachments[0]?.name ? `↪ 📎 ${reusedAttachments[0].name}` : '↪ Forwarded message');

      convo.lastMessage = { content: preview, senderId: myId, timestamp: newMsg.createdAt };
      await convo.save();

      const activeKeys = convo.publicKeys
        ? (convo.publicKeys instanceof Map ? Object.fromEntries(convo.publicKeys) : convo.publicKeys)
        : {};
      const serializedMsg = newMsg.toObject();
      serializedMsg.conversationId = cid;

      let recipients = (convo.participants || []).map(normalizeId).filter((p) => p && p !== myId);
      if (convo.scope === 'company_support' && convo.companyId) {
        if (actor.isSuperAdmin) {
          const companyUsers = await User.find({ companyId: convo.companyId, status: { $ne: 'inactive' } }).select('userId').lean();
          recipients = Array.from(new Set(companyUsers.map((u) => u.userId).filter((id) => id && id !== myId)));
        } else {
          const sas = await SuperAdmin.find({ status: { $ne: 'inactive' } }).select('adminId').lean();
          recipients = Array.from(new Set(sas.map((s) => s.adminId).filter((id) => id && id !== myId)));
        }
      }

      const emitTargets = Array.from(new Set([...(convo.participants || []), ...recipients, myId]));
      await emitToParticipantsAndRoom(emitTargets, `dm:${cid}`, 'dm:change', {
        action: 'create',
        conversationId: cid,
        senderId: myId,
        message: serializedMsg,
        publicKeys: activeKeys,
      });

      const notificationMessage = describeAttachmentsSummary(reusedAttachments, plainContent, {
        isVoice,
        encrypted: useEncrypted,
        senderName: senderDisplay,
        isGroup: !!convo.isGroup,
      });

      const senderIdentities = new Set(
        [myId, actor.username, actor._id]
          .map((s) => String(s || '').trim().toLowerCase())
          .filter(Boolean)
      );
      for (const recipientId of recipients) {
        if (!recipientId || senderIdentities.has(String(recipientId).trim().toLowerCase())) continue;
        if (!isUserActiveInConversation(recipientId, cid)) {
          await createAndSendNotification({
            id: `fwd-${newMsg._id.toString()}-${recipientId}`,
            companyId: convo.companyId || null,
            userId: recipientId,
            type: isVoice ? 'voice_message' : 'text_message',
            title: convo.isGroup ? `${convo.name} • ${senderDisplay}` : senderDisplay,
            message: `Forwarded: ${notificationMessage}`,
            senderId: myId,
            senderName: senderDisplay,
            conversationId: cid,
            metadata: {
              messageId: newMsg._id.toString(),
              isForwarded: true,
              isVoice: !!isVoice,
              hasVideo: !!hasVideo,
              hasImage: !!hasImage,
              encrypted: useEncrypted,
              isGroup: !!convo.isGroup,
            },
          });
        }
      }

      createdResults.push(serializedMsg);
    }

    // 5. Optional: forward into caller's own company Team Channel
    if (includeTeamChannel && actor.companyId && !actor.isSuperAdmin) {
      const teamIdempotency = `${batchId}:team:${actor.companyId}`;
      let teamMsg = await Message.findOne({ messageId: teamIdempotency }).lean();
      if (!teamMsg) {
        const createdTeam = new Message({
          messageId: teamIdempotency,
          id: teamIdempotency,
          companyId: actor.companyId,
          senderId: myId,
          senderName: actor.name || actor.username || myId,
          content: plainContent,
          timestamp: new Date().toISOString(),
          messageType: sourceDoc.messageType && sourceDoc.messageType !== 'call' ? sourceDoc.messageType : 'text',
          attachments: reusedAttachments,
          isForwarded: true,
          forwardedFrom: forwardedMeta,
          forwardBatchId: batchId,
        });
        await createdTeam.save();
        teamMsg = createdTeam.toObject();

        await emitToCompany('message:change', actor.companyId, {
          action: 'create',
          id: teamMsg.messageId,
          message: teamMsg,
        });

        const companyPeers = await User.find({
          companyId: actor.companyId,
          userId: { $ne: myId },
          status: { $ne: 'inactive' },
        }).select('userId').lean();

        const senderDisplay = actor.name || actor.username || myId;
        const isVoice = reusedAttachments.some((a) => a?.type?.startsWith('audio') || a?.isVoice);
        for (const peer of companyPeers) {
          if (!isUserActiveInTeamChannel(peer.userId, String(actor.companyId))) {
            await createAndSendNotification({
              id: `fwd-team-${teamMsg._id}-${peer.userId}`,
              companyId: actor.companyId,
              userId: peer.userId,
              type: isVoice ? 'voice_message' : 'text_message',
              title: `Team Channel • ${senderDisplay}`,
              message: `Forwarded: ${plainContent || (reusedAttachments[0]?.name ? `📎 ${reusedAttachments[0].name}` : 'Message')}`,
              senderId: myId,
              senderName: senderDisplay,
              metadata: { messageId: teamMsg.messageId, isForwarded: true, isTeamChannel: true },
            });
          }
        }
      }
      createdResults.push(teamMsg);
    }

    res.status(201).json({
      success: true,
      forwardBatchId: batchId,
      forwardedCount: createdResults.length,
      messages: createdResults,
      skippedTargets,
    });
  } catch (error) {
    console.error('[DM] forwardMessages error:', error);
    res.status(500).json({ message: error.message });
  }
};

// ─── Super Admin ReGen Support: All Companies & Owners Directory ─
export const getSupportDirectory = async (req, res) => {
  try {
    const actor = await resolveMessengerActor(req.user?.userId, req.user?.role);
    if (!actor || !actor.isSuperAdmin) {
      return res.status(403).json({ message: 'Super Admin privileges required' });
    }

    const q = String(req.query?.q || '').trim().toLowerCase();
    const onlineSet = getOnlineUserIds();
    const myId = actor.userId;

    const [companies, owners, empCounts, saConvos] = await Promise.all([
      Company.find({ status: { $ne: 'blocked' } })
        .select('_id name logo email phoneNumber city ownerId ownerName status createdAt')
        .sort({ name: 1 })
        .lean(),
      User.find({ role: { $in: ['owner', 'admin'] }, status: { $ne: 'inactive' } })
        .select('_id userId username name role companyId company phone email avatar status lastActive')
        .lean(),
      User.aggregate([
        { $match: { status: { $ne: 'inactive' }, role: { $nin: ['param'] } } },
        { $group: { _id: '$companyId', count: { $sum: 1 } } },
      ]),
      Conversation.find({
        $or: [
          { scope: 'superadmin_owners', participants: myId },
          { scope: 'company_support' },
        ],
      }).lean(),
    ]);

    const empCountMap = new Map();
    for (const row of empCounts) {
      if (row._id) empCountMap.set(String(row._id), row.count);
    }

    const ownersByCompany = new Map();
    for (const ow of owners) {
      const cid = ow.companyId ? String(ow.companyId) : '';
      if (!cid) continue;
      if (!ownersByCompany.has(cid)) ownersByCompany.set(cid, []);
      ownersByCompany.get(cid).push(ow);
    }

    const ownerConvoMap = new Map();
    const companySupportMap = new Map();
    for (const c of saConvos) {
      if (c.scope === 'company_support' && c.companyId) {
        companySupportMap.set(String(c.companyId), c);
      } else if (c.scope === 'superadmin_owners' && !c.isGroup) {
        const peer = (c.participants || []).find((p) => normalizeId(p) !== myId);
        if (peer) ownerConvoMap.set(normalizeId(peer), c);
      }
    }

    const directory = await Promise.all(
      companies.map(async (comp) => {
        const cid = comp._id.toString();
        const compOwners = ownersByCompany.get(cid) || [];
        const primaryOwner =
          compOwners.find((o) => o.userId === comp.ownerId || o.role === 'owner') ||
          compOwners[0] ||
          null;
        const ownerConvo = primaryOwner ? ownerConvoMap.get(primaryOwner.userId) : null;
        const supportConvo = companySupportMap.get(cid) || null;

        let ownerUnread = 0;
        let supportUnread = 0;
        if (ownerConvo) {
          ownerUnread = await DirectMessage.countDocuments({
            conversationId: ownerConvo._id,
            senderId: { $ne: myId },
            readBy: { $ne: myId },
            deletedFor: { $ne: myId },
          });
        }
        if (supportConvo) {
          supportUnread = await DirectMessage.countDocuments({
            conversationId: supportConvo._id,
            senderId: { $ne: myId },
            readBy: { $ne: myId },
            deletedFor: { $ne: myId },
          });
        }

        const ownerDto = primaryOwner
          ? {
              userId: primaryOwner.userId,
              username: primaryOwner.username,
              name: primaryOwner.name || primaryOwner.username,
              role: primaryOwner.role,
              email: primaryOwner.email || comp.email || '',
              phone: primaryOwner.phone || comp.phoneNumber || '',
              avatar: primaryOwner.avatar || '',
              online: onlineSet.has(primaryOwner.userId),
              lastActive: primaryOwner.lastActive ? new Date(primaryOwner.lastActive).toISOString() : null,
            }
          : null;

        return {
          companyId: cid,
          companyName: comp.name || 'Company',
          companyLogo: comp.logo || '',
          companyEmail: comp.email || '',
          companyPhone: comp.phoneNumber || '',
          city: comp.city || '',
          status: comp.status || 'active',
          employeeCount: empCountMap.get(cid) || 0,
          owner: ownerDto,
          ownerConversationId: ownerConvo?._id?.toString() || null,
          ownerLastMessage: ownerConvo?.lastMessage || null,
          ownerUnreadCount: ownerUnread,
          supportConversationId: supportConvo?._id?.toString() || null,
          supportLastMessage: supportConvo?.lastMessage || null,
          supportUnreadCount: supportUnread,
        };
      })
    );

    const filtered = q
      ? directory.filter((item) => {
          const hay = [
            item.companyName,
            item.companyEmail,
            item.companyPhone,
            item.city,
            item.owner?.name,
            item.owner?.username,
            item.owner?.email,
            item.owner?.phone,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        })
      : directory;

    res.status(200).json({
      supportIdentity: REGEN_SUPPORT_NAME,
      totalCompanies: filtered.length,
      companies: filtered,
    });
  } catch (error) {
    console.error('[DM] getSupportDirectory error:', error);
    res.status(500).json({ message: error.message });
  }
};

// ─── Get or create a Company-Wide ReGen Support Conversation ─────
export const getOrCreateCompanySupportConversation = async (req, res) => {
  try {
    const actor = await resolveMessengerActor(req.user?.userId, req.user?.role);
    if (!actor) return res.status(401).json({ message: 'Unauthorized' });

    let targetCompanyId = null;
    if (actor.isSuperAdmin) {
      const rawCid = req.body?.companyId || req.query?.companyId;
      if (!rawCid || !mongoose.isValidObjectId(rawCid)) {
        return res.status(400).json({ message: 'Valid companyId is required for Super Admin' });
      }
      targetCompanyId = new mongoose.Types.ObjectId(rawCid);
    } else {
      if (!actor.companyId || !mongoose.isValidObjectId(actor.companyId)) {
        return res.status(403).json({ message: 'Company context is required' });
      }
      targetCompanyId = new mongoose.Types.ObjectId(actor.companyId);
    }

    const company = await Company.findById(targetCompanyId).select('_id name logo status').lean();
    if (!company) return res.status(404).json({ message: 'Company not found' });

    const [sas, companyUsers] = await Promise.all([
      SuperAdmin.find({ status: { $ne: 'inactive' } }).select('adminId').lean(),
      User.find({ companyId: targetCompanyId, status: { $ne: 'inactive' } }).select('userId').lean(),
    ]);

    const participants = Array.from(
      new Set([
        ...sas.map((s) => s.adminId),
        ...companyUsers.map((u) => u.userId),
        actor.userId,
      ].filter(Boolean))
    );

    let convo = await Conversation.findOne({
      scope: 'company_support',
      companyId: targetCompanyId,
    });

    if (!convo) {
      convo = new Conversation({
        companyId: targetCompanyId,
        participants,
        isGroup: true,
        name: REGEN_SUPPORT_NAME,
        createdBy: actor.userId,
        scope: 'company_support',
        supportType: 'company_wide',
      });
      await convo.save();
    } else {
      // Keep participant list synced with active company users & SuperAdmins
      const existingSet = new Set((convo.participants || []).map(normalizeId));
      let changed = false;
      for (const pid of participants) {
        if (!existingSet.has(pid)) {
          convo.participants.push(pid);
          changed = true;
        }
      }
      if (changed) await convo.save();
    }

    const { userKeys: _omitted, ...safeConvo } = convo.toObject();
    res.status(200).json({
      ...safeConvo,
      name: actor.isSuperAdmin ? `${company.name} — ${REGEN_SUPPORT_NAME}` : REGEN_SUPPORT_NAME,
      companyName: company.name,
      companyLogo: company.logo || '',
    });
  } catch (error) {
    console.error('[DM] getOrCreateCompanySupportConversation error:', error);
    res.status(500).json({ message: error.message });
  }
};

// ─── Super Admin All-Companies Controlled Broadcast Support ──────
export const broadcastSupportToAllCompanies = async (req, res) => {
  try {
    const actor = await resolveMessengerActor(req.user?.userId, req.user?.role);
    if (!actor || !actor.isSuperAdmin) {
      return res.status(403).json({ message: 'Super Admin privileges required' });
    }

    const {
      content = '',
      attachments = [],
      messageType = 'text',
      clientBroadcastId = '',
      companyIds = [],
      targetScope = 'company_wide',
      ownerOnly = false,
    } = req.body || {};
    const isOwnerOnly = ownerOnly === true || targetScope === 'owner_only';

    const myId = actor.userId;
    const broadcastId = String(clientBroadcastId || `sa-bcast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

    // Normalize attachments once so large media files are saved once and reused across company-isolated threads
    let normalizedAttachments = [];
    if (Array.isArray(attachments) && attachments.length > 0) {
      for (let i = 0; i < attachments.length; i++) {
        const saved = await normalizeAttachment(attachments[i], `bcast-${broadcastId}`, i);
        if (saved) normalizedAttachments.push(saved);
      }
    }

    if (!String(content || '').trim() && normalizedAttachments.length === 0) {
      return res.status(400).json({ message: 'Message content or attachment is required' });
    }

    const companyQuery = { status: { $ne: 'blocked' } };
    if (Array.isArray(companyIds) && companyIds.length > 0) {
      const validIds = companyIds.filter((id) => mongoose.isValidObjectId(id)).map((id) => new mongoose.Types.ObjectId(id));
      if (validIds.length > 0) companyQuery._id = { $in: validIds };
    }

    const [companies, sas] = await Promise.all([
      Company.find(companyQuery).select('_id name logo').lean(),
      SuperAdmin.find({ status: { $ne: 'inactive' } }).select('adminId').lean(),
    ]);
    const saIds = sas.map((s) => s.adminId).filter(Boolean);
    const senderExclusionSet = new Set(
      [myId, actor.username, actor._id, ...saIds]
        .map((s) => String(s || '').trim().toLowerCase())
        .filter(Boolean)
    );

    const isVoice = normalizedAttachments.some((a) => a?.type?.startsWith('audio') || a?.isVoice);
    const hasVideo = normalizedAttachments.some((a) => a?.type?.startsWith('video') || /\.(mp4|mov|mkv|webm)$/i.test(String(a?.name || a?.path || '')));
    const hasImage = normalizedAttachments.some((a) => a?.type?.startsWith('image') || /\.(png|jpe?g|gif|webp)$/i.test(String(a?.name || a?.path || '')));
    const preview = isVoice
      ? '🎤 Voice message'
      : hasVideo
      ? (content ? `🎥 ${content}` : '🎥 Video')
      : hasImage
      ? (content ? `📷 ${content}` : '📷 Photo')
      : String(content || '').trim() || (normalizedAttachments[0]?.name ? `📎 ${normalizedAttachments[0].name}` : '[attachment]');

    const notificationMessage = describeAttachmentsSummary(normalizedAttachments, content, {
      isVoice,
      encrypted: false,
      senderName: REGEN_SUPPORT_NAME,
      isGroup: false,
    });

    const BATCH_SIZE = 15;
    let deliveredCompanies = 0;
    let deliveredRecipients = 0;
    const conversationIds = [];

    for (let i = 0; i < companies.length; i += BATCH_SIZE) {
      const batch = companies.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map(async (comp) => {
          const cidObj = comp._id;
          let userIds = [];
          let participants = [];
          let convo = null;

          if (isOwnerOnly) {
            const compOwners = await User.find({
              companyId: cidObj,
              role: { $in: ['owner', 'admin'] },
              status: { $ne: 'inactive' },
            }).select('userId role').lean();
            const primaryOwner =
              compOwners.find((o) => o.role === 'owner') || compOwners[0];
            if (!primaryOwner?.userId) return;
            userIds = [primaryOwner.userId];
            participants = [myId, primaryOwner.userId].sort();
            convo = await Conversation.findOne({
              isGroup: false,
              participants: { $all: participants, $size: 2 },
              scope: 'superadmin_owners',
            });
            if (!convo) {
              convo = new Conversation({
                companyId: cidObj,
                participants,
                isGroup: false,
                name: REGEN_SUPPORT_NAME,
                createdBy: myId,
                scope: 'superadmin_owners',
                supportType: 'owner_direct',
              });
              await convo.save();
            } else if (!convo.companyId) {
              convo.companyId = cidObj;
              await convo.save();
            }
          } else {
            const companyUsers = await User.find({
              companyId: cidObj,
              status: { $ne: 'inactive' },
            }).select('userId').lean();

            userIds = companyUsers.map((u) => u.userId).filter(Boolean);
            participants = Array.from(new Set([...saIds, ...userIds, myId]));

            convo = await Conversation.findOne({ scope: 'company_support', companyId: cidObj });
            if (!convo) {
              convo = new Conversation({
                companyId: cidObj,
                participants,
                isGroup: true,
                name: REGEN_SUPPORT_NAME,
                createdBy: myId,
                scope: 'company_support',
                supportType: 'company_wide',
              });
              await convo.save();
            }
          }

          const convoIdStr = convo._id.toString();
          conversationIds.push(convoIdStr);
          const idempotencyKey = `${broadcastId}:${isOwnerOnly ? 'owner' : 'company'}:${cidObj.toString()}`;
          let msg = await DirectMessage.findOne({ clientMessageId: idempotencyKey });

          if (!msg) {
            msg = new DirectMessage({
              conversationId: convo._id,
              companyId: isOwnerOnly ? undefined : cidObj,
              senderId: myId,
              senderName: REGEN_SUPPORT_NAME,
              content: String(content || ''),
              messageType: messageType || 'text',
              clientMessageId: idempotencyKey,
              attachments: normalizedAttachments,
              readBy: [myId],
              broadcastId,
              isSupportMessage: true,
              supportDisplaySender: REGEN_SUPPORT_NAME,
              auditSenderId: myId,
            });
            await msg.save();
            convo.lastMessage = { content: preview, senderId: myId, timestamp: msg.createdAt };
            await convo.save();

            const serializedMsg = msg.toObject();
            serializedMsg.conversationId = convoIdStr;

            await emitToParticipantsAndRoom(
              participants,
              `dm:${convoIdStr}`,
              'dm:change',
              {
                action: 'create',
                conversationId: convoIdStr,
                senderId: myId,
                message: serializedMsg,
                publicKeys: {},
              },
              {
                superAdminIds: [myId],
                companyUserIds: userIds.filter(Boolean),
              }
            );

            for (const uid of userIds) {
              if (!uid) continue;
              deliveredRecipients++;
              if (senderExclusionSet.has(String(uid).trim().toLowerCase())) continue;
              if (!isUserActiveInConversation(uid, convoIdStr)) {
                await createAndSendNotification({
                  id: `bcast-${msg._id.toString()}-${uid}`,
                  companyId: cidObj,
                  userId: uid,
                  targetRole: 'user',
                  type: isVoice ? 'voice_message' : 'text_message',
                  title: REGEN_SUPPORT_NAME,
                  message: notificationMessage,
                  senderId: myId,
                  senderName: REGEN_SUPPORT_NAME,
                  conversationId: convoIdStr,
                  metadata: {
                    messageId: msg._id.toString(),
                    broadcastId,
                    auditSenderId: myId,
                    targetRole: 'user',
                    supportType: isOwnerOnly ? 'owner_direct' : 'company_wide',
                    isVoice: !!isVoice,
                    hasVideo: !!hasVideo,
                    hasImage: !!hasImage,
                  },
                });
              }
            }
          }
          deliveredCompanies++;
        })
      );
    }

    res.status(201).json({
      success: true,
      broadcastId,
      deliveredCompanies,
      deliveredRecipients,
      conversationIds,
    });
  } catch (error) {
    console.error('[DM] broadcastSupportToAllCompanies error:', error);
    res.status(500).json({ message: error.message });
  }
};
