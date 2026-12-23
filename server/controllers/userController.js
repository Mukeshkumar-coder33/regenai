import User from '../models/User.js';
import Company from '../models/Company.js';
import SyncOutbox from '../models/SyncOutbox.js';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { resolveCompanyId } from '../utils/resolveCompanyId.js';
import { syncMongoUserToPg, removeReGenAppAccess, REGEN_APP_ID } from '../auth-integration/pgSyncService.js';
import { query } from '../auth-integration/pgClient.js';
import { executeEmployeeRemoval } from '../services/deletionCascadeService.js';

const DEFAULT_PASSWORD = (process.env.DEFAULT_PASSWORD || '').trim();

export const deriveCompanyEmpPrefix = (companyName) => {
  const letters = String(companyName || '').replace(/[^A-Za-z]/g, '').toUpperCase();
  if (letters.length >= 3) return letters.slice(0, 3);
  if (letters.length > 0) return letters.padEnd(3, 'X');
  return 'EMP';
};

export const computeNextEmployeeIdFromExisting = ({ companyName = '', companyUsers = [] }) => {
  const defaultPrefix = deriveCompanyEmpPrefix(companyName);
  const seqPattern = /^([A-Za-z]{2,5})-(\d{1,6})$/;

  // Inspect previous employees working in this company (ordered newest-first)
  const prefixMax = new Map();
  let latestCompanyPrefix = null;
  let previousEmpId = null;

  for (const doc of companyUsers) {
    for (const rawVal of [doc.userId, doc.StaffId]) {
      if (!rawVal) continue;
      const val = String(rawVal).trim();
      if (!previousEmpId && val) {
        previousEmpId = val;
      }
      const m = val.match(seqPattern);
      if (m) {
        const pfx = m[1].toUpperCase();
        const num = parseInt(m[2], 10);
        if (!Number.isNaN(num)) {
          if (!latestCompanyPrefix) {
            latestCompanyPrefix = pfx;
          }
          const prevMax = prefixMax.get(pfx) || 0;
          if (num > prevMax) {
            prefixMax.set(pfx, num);
          }
        }
      }
    }
  }

  // Prefer the company-name prefix if already in use (or if no sequential prefix exists yet);
  // otherwise continue the prefix already used by previous employees in this company.
  const activePrefix = prefixMax.has(defaultPrefix)
    ? defaultPrefix
    : (latestCompanyPrefix || defaultPrefix);
  const maxNum = prefixMax.get(activePrefix) || 0;
  const nextNum = maxNum + 1;
  const empId = `${activePrefix}-${String(nextNum).padStart(3, '0')}`;

  return { empId, prefix: activePrefix, nextNum, maxNum, previousEmpId };
};

export const generateNextEmployeeId = async (companyId) => {
  let companyName = '';
  if (companyId) {
    const comp = await Company.findById(companyId).select('name').lean();
    companyName = comp?.name || '';
  }

  // 1. Check previous employee IDs of people working in this company
  const companyUsers = companyId
    ? await User.find({
        companyId,
        role: { $in: ['staff', 'intern', 'freelancer', 'admin'] },
      })
        .select('userId StaffId createdAt')
        .sort({ createdAt: -1 })
        .lean()
    : [];

  const computed = computeNextEmployeeIdFromExisting({ companyName, companyUsers });
  const prefix = computed.prefix;
  let nextNum = computed.nextNum;

  // 2. Also check global max for this prefix so we never collide across companies
  const globalPattern = new RegExp(`^${prefix}-(\\d{1,6})$`, 'i');
  const globalExisting = await User.find({
    $or: [{ userId: globalPattern }, { StaffId: globalPattern }],
  })
    .select('userId StaffId')
    .lean();

  for (const doc of globalExisting) {
    for (const val of [doc.userId, doc.StaffId]) {
      if (!val) continue;
      const m = String(val).trim().match(globalPattern);
      if (m) {
        const num = parseInt(m[1], 10);
        if (!Number.isNaN(num) && num >= nextNum) {
          nextNum = num + 1;
        }
      }
    }
  }

  let candidate = `${prefix}-${String(nextNum).padStart(3, '0')}`;
  // Ensure global uniqueness across both userId and StaffId
  while (await User.exists({ $or: [{ userId: candidate }, { StaffId: candidate }] })) {
    nextNum += 1;
    candidate = `${prefix}-${String(nextNum).padStart(3, '0')}`;
  }
  return {
    empId: candidate,
    prefix,
    companyName,
    previousEmpId: computed.previousEmpId,
  };
};

export const getNextEmployeeId = async (req, res) => {
  try {
    const callerRole = String(req.user?.role || '').toLowerCase();
    if (!['owner', 'admin', 'param'].includes(callerRole)) {
      return res.status(403).json({ message: 'Only Company Owners or Administrators can generate employee IDs.' });
    }
    const companyId = await resolveCompanyId(req, req.query || {});
    const result = await generateNextEmployeeId(companyId);
    return res.json(result);
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Failed to generate employee ID' });
  }
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const assetsDir = path.resolve(__dirname, '..', '..', 'assets');
const profilesDir = path.resolve(assetsDir, 'profiles');
const uploadsDir = path.resolve(__dirname, '..', '..', 'uploads');

const ensureUploadsDir = async () => {
  try {
    if (fs.existsSync(uploadsDir) && !fs.statSync(uploadsDir).isDirectory()) {
      fs.unlinkSync(uploadsDir);
    }
  } catch (e) {}
  await fs.promises.mkdir(profilesDir, { recursive: true });
  await fs.promises.mkdir(uploadsDir, { recursive: true });
};

const parseDataUriImage = (value) => {
  if (!value) return null;
  const match = String(value).match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  return { mime: match[1], data: match[2] };
};

const extFromMime = (mime) => {
  const m = String(mime || '').toLowerCase();
  if (m === 'image/jpeg' || m === 'image/jpg') return 'jpg';
  if (m === 'image/png') return 'png';
  if (m === 'image/gif') return 'gif';
  if (m === 'image/webp') return 'webp';
  if (m === 'image/svg+xml') return 'svg';
  return 'bin';
};

const saveAvatarDataUri = async (dataUri, seed) => {
  const parsed = parseDataUriImage(dataUri);
  if (!parsed) return null;
  await ensureUploadsDir();
  const ext = extFromMime(parsed.mime);
  const safeSeed = String(seed || 'user').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'user';
  const filename = `avatar-${safeSeed}-${Date.now()}.${ext}`;
  const profileFilePath = path.join(profilesDir, filename);
  const uploadFilePath = path.join(uploadsDir, filename);
  const buffer = Buffer.from(parsed.data, 'base64');
  await fs.promises.writeFile(profileFilePath, buffer);
  try { await fs.promises.writeFile(uploadFilePath, buffer); } catch (e) {}
  return `/assets/profiles/${filename}`;
};

const normalizeAvatarInput = async (raw, seed) => {
  if (!raw) return raw;
  const s = String(raw).trim();
  if (!s) return s;
  const normalized = s.startsWith('/uploads/data:') ? s.replace(/^\/uploads\//, '') : (s.startsWith('/assets/profiles/data:') ? s.replace(/^\/assets\/profiles\//, '') : s);
  if (normalized.startsWith('data:')) {
    const saved = await saveAvatarDataUri(normalized, seed);
    return saved || s;
  }
  if (normalized.startsWith('http://') || normalized.startsWith('https://') || normalized.startsWith('/assets/') || normalized.startsWith('/uploads/')) {
    return normalized;
  }
  return `/assets/profiles/${normalized.replace(/^\/+/, '')}`;
};

const normalizeIsoDate = (value) => {
  if (!value) return value;
  const s = String(value).trim();
  if (!s) return s;
  const isoMatch = s.match(/^(\d{4})\D(\d{2})\D(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  const dmyMatch = s.match(/^(\d{2})\D(\d{2})\D(\d{4})$/);
  if (dmyMatch) return `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return s;
};

const computeAgeFromDob = (dobIso) => {
  if (!dobIso) return undefined;
  const dob = new Date(`${dobIso}T00:00:00`);
  if (Number.isNaN(dob.getTime())) return undefined;
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age--;
  return age;
};

const sanitizeUser = (userDoc) => {
  if (!userDoc) return userDoc;
  const obj = typeof userDoc.toObject === 'function' ? userDoc.toObject() : { ...userDoc };
  delete obj.password;
  return obj;
};

// Generate a gender-appropriate DiceBear avatar URL
const getDefaultAvatar = (gender, seed) => {
  const safeSeed = encodeURIComponent(String(seed || 'user').slice(0, 30));
  const g = String(gender || '').toLowerCase();
  if (g === 'male') {
    // avataaars with male-leaning options using seed
    return `https://api.dicebear.com/7.x/avataaars/svg?seed=${safeSeed}&gender=male&top=shortHair,dreads,frizzle,shaggyMane,shortCurly,shortFlat,shortRound&accessories=prescription01,prescription02,kurt,round,sunglasses&facialHair=beardMedium,beardLight,beardMagestic&facialHairProbability=60`;
  }
  if (g === 'female') {
    return `https://api.dicebear.com/7.x/avataaars/svg?seed=${safeSeed}&gender=female&top=longHair,bigHair,bun,curly,curvy,dreads,frida,fro,froAndBand,miaWallace,shavedSides,straight01,straight02,straightAndStrand&facialHairProbability=0`;
  }
  // default neutral
  return `https://api.dicebear.com/7.x/avataaars/svg?seed=${safeSeed}`;
};

export const createUser = async (req, res) => {
  try {
    const callerRole = String(req.user?.role || '').toLowerCase();
    if (!['owner', 'admin', 'param'].includes(callerRole)) {
      return res.status(403).json({ message: 'Only Company Owners or Administrators can add employees.' });
    }
    const body = { ...req.body };
    if (body.contact && !body.phone) {
      body.phone = body.contact;
      delete body.contact;
    }

    if (body.email !== undefined) {
      const cleanEmail = String(body.email || '').trim().toLowerCase();
      if (cleanEmail) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
          return res.status(400).json({ message: 'Please enter a valid employee email address' });
        }
        const escaped = cleanEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const existingEmailUser = await User.findOne({ email: new RegExp(`^${escaped}$`, 'i') }).lean();
        if (existingEmailUser) {
          return res.status(409).json({ message: 'This email address is already assigned to another user' });
        }
        body.email = cleanEmail;
      } else {
        body.email = '';
      }
    }

    // Aadhaar validation (mandatory for new users)
    const aadhaarDigits = (body.aadhaar || '').replace(/\D/g, '');
    if (!aadhaarDigits || aadhaarDigits.length !== 12) {
      return res.status(400).json({ message: 'A valid 12-digit Aadhaar number is required' });
    }
    if (/^[01]/.test(aadhaarDigits)) {
      return res.status(400).json({ message: 'Aadhaar number cannot start with 0 or 1' });
    }
    body.aadhaar = aadhaarDigits;

    const pwdRaw = body.password !== undefined ? String(body.password || '').trim() : '';
    const pwd = pwdRaw || DEFAULT_PASSWORD;
    if (!pwd || pwd.length < 6) {
      return res.status(400).json({ message: 'Initial password of at least 6 characters is required' });
    }
    body.password = await bcrypt.hash(pwd, 10);
    body.mustChangePassword = Boolean(DEFAULT_PASSWORD && pwd === DEFAULT_PASSWORD);
    if (body.joiningDate !== undefined) {
      body.joiningDate = body.joiningDate ? normalizeIsoDate(body.joiningDate) : '';
    }
    if (body.salary !== undefined) {
      body.salary = body.salary === null ? '' : String(body.salary).trim();
    }
    if (body.dateOfBirth) body.dateOfBirth = normalizeIsoDate(body.dateOfBirth);
    if (body.dateOfBirth) {
      const age = computeAgeFromDob(body.dateOfBirth);
      if (age !== undefined) body.age = age;
    }
    if (body.firstName || body.lastName) {
      const fn = (body.firstName || '').trim();
      const ln = (body.lastName || '').trim();
      body.name = [fn, ln].filter(Boolean).join(' ').trim();
      delete body.firstName;
      delete body.lastName;
    }
    // Restrict employee role assignment (Company Admin / Owner / Param cannot be assigned via Employee Management)
    const requestedRole = String(body.role || 'staff').trim().toLowerCase();
    const allowedEmployeeRoles = new Set(['staff', 'intern', 'freelancer']);
    if (callerRole !== 'param' && !allowedEmployeeRoles.has(requestedRole)) {
      return res.status(403).json({
        message: 'Only valid employee roles (staff, intern, freelancer) can be assigned here.',
      });
    }
    body.role = requestedRole;

    // Stamp companyId early so auto-generated Employee ID & company name resolve cleanly
    body.companyId = await resolveCompanyId(req, body);
    if (body.companyId) {
      const comp = await Company.findById(body.companyId).select('name').lean();
      if (comp) body.company = comp.name;
    }

    // Auto-generate unique Employee ID (e.g., KRI-001) when omitted or requested,
    // but first check PostgreSQL for a deleted/returning employee with the same email or phone.
    const autoGeneratedEmpId = !String(body.userId || '').trim() || body.autoGenerateId === true;
    delete body.autoGenerateId;

    const lookupEmail = String(body.email || '').trim().toLowerCase();
    const lookupPhone = String(body.phone || '').trim();
    if (lookupEmail || lookupPhone) {
      try {
        const pgRes = await query(
          `SELECT id, "extraData"
           FROM "User"
           WHERE ($1 <> '' AND LOWER(email) = $1)
              OR ($2 <> '' AND phone = $2)
           ORDER BY "updatedAt" DESC
           LIMIT 1`,
          [lookupEmail, lookupPhone]
        );
        if (pgRes.rows.length > 0) {
          const pgMatch = pgRes.rows[0];
          const pgExtra = pgMatch.extraData || {};
          const oldEmpId = String(pgExtra.userId || '').trim();
          const oldCompanyId = String(pgExtra.companyId || '').trim();
          const oldActiveInMongo = oldEmpId
            ? await User.exists({ $or: [{ userId: oldEmpId }, { StaffId: oldEmpId }] })
            : false;

          if (!oldActiveInMongo) {
            // Link to existing PG User record so only changed fields update without duplicate email=null row
            body.pgUserId = pgMatch.id;
            // If returning to the same company and ID wasn't manually overridden, restore their old Employee ID
            if (autoGeneratedEmpId && oldEmpId && oldCompanyId && String(body.companyId || '') === oldCompanyId) {
              body.userId = oldEmpId;
              body.StaffId = oldEmpId;
            }
          }
        }
      } catch (pgLookupErr) {
        console.warn('[AUTH-INTEGRATION] PG returning-employee lookup skipped:', pgLookupErr.message);
      }
    }

    if (!String(body.userId || '').trim()) {
      const { empId } = await generateNextEmployeeId(body.companyId);
      body.userId = empId;
    } else {
      body.userId = String(body.userId).trim();
    }
    if (!String(body.StaffId || '').trim()) {
      body.StaffId = body.userId;
    }

    // Auto-generate username when omitted by Add Employee form
    if (!String(body.username || '').trim()) {
      const baseSlug = String(body.email || body.name || body.StaffId || body.userId || 'emp')
        .split('@')[0]
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, '')
        .slice(0, 20) || 'emp';
      const suffix = String(body.StaffId || body.userId || Math.random().toString(36).slice(2, 6))
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '')
        .slice(-6);
      body.username = `${baseSlug}.${suffix}`;
    }

    // Remove skills if present (no longer supported)
    delete body.skills;
    if (!body.avatar) {
      return res.status(400).json({ message: 'Profile picture is mandatory. Please upload an image.' });
    }
    body.avatar = await normalizeAvatarInput(body.avatar, body.userId || body.username || body.name || 'user');
    body.lastAvatarUpdate = new Date();
    let user = new User(body);
    try {
      await user.save();
    } catch (saveErr) {
      if (saveErr?.code === 11000 && autoGeneratedEmpId) {
        const { empId } = await generateNextEmployeeId(body.companyId);
        body.userId = empId;
        body.StaffId = empId;
        user = new User(body);
        await user.save();
      } else {
        throw saveErr;
      }
    }

    // Synchronize to PostgreSQL Auth Service safely and immediately
    const syncResult = await syncMongoUserToPg(user, pwd);
    if (!syncResult || !syncResult.success || !syncResult.pgUserId) {
      // Roll back MongoDB creation so we never leave a partially-provisioned user
      await User.deleteOne({ _id: user._id }).catch(() => {});
      return res.status(502).json({
        message: 'Failed to provision user in PostgreSQL Auth Service. User creation was rolled back.',
        error: syncResult?.error || 'PostgreSQL synchronization failed'
      });
    }
    user.pgUserId = syncResult.pgUserId;
    user.syncedWithPg = true;

    res.status(201).json(sanitizeUser(user));
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const getAllUsers = async (req, res) => {
  try {
    const isSuperAdminMonitoring = (req.user?.role === 'param' || req.user?.role === 'admin') && 
      (req.headers['x-portal-view'] === 'superadmin' || (!req.headers['x-portal-view'] && req.headers.referer?.includes('/superadmin')));
    if (!isSuperAdminMonitoring && !req.companyId) {
      // Never expose global users to non-superadmin callers
      return res.status(200).json([]);
    }

    let filter = {};
    if (isSuperAdminMonitoring) {
      // Super Admin central monitoring sees all users across the platform (active and suspended/inactive)
      // so inactive/suspended counts update accurately and Super Admin can manage/re-enable profiles
      if (req.query.status) {
        filter.status = req.query.status;
      }
    } else {
      // Company admins and staff (and Super Admin switched to EMS app) only see employees in their own company
      // Exclude company owner and superadmin ('param') from employee listings unless explicitly requested
      filter = { companyId: req.companyId, status: { $ne: 'inactive' } };
      if (!req.query.includeOwners) {
        filter.role = { $nin: ['owner', 'param'] };
      }
      if (req.query.includeInactive === 'true') {
        delete filter.status;
      }
      if (req.query.status) {
        filter.status = req.query.status;
      }
    }

    const users = await User.find(filter).populate('companyId', 'name');
    const sanitized = users.map(u => {
      const obj = sanitizeUser(u);
      if (u.companyId && typeof u.companyId === 'object' && u.companyId.name) {
        obj.company = u.companyId.name;
        obj.companyId = u.companyId._id;
      }
      return obj;
    });
    res.status(200).json(sanitized);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getCurrentUser = async (req, res) => {
  try {
    const currentUserId = String(req.user?.userId || '').trim();
    if (!currentUserId) return res.status(401).json({ message: 'Unauthorized' });

    if (req.user?.role === 'param') {
      const { default: SuperAdmin } = await import('../models/SuperAdmin.js');
      const sa = await SuperAdmin.findOne({
        $or: [{ adminId: currentUserId }, { username: currentUserId }]
      }).lean();
      if (sa) {
        return res.status(200).json({
          _id: sa._id,
          userId: sa.adminId,
          username: sa.username,
          name: sa.name,
          role: 'param',
          canSwitchToSuperAdmin: true,
          companyId: null,
          company: 'ReGen Central',
          avatar: sa.avatar || '',
          email: sa.email || '',
          phone: sa.phone || '',
          designation: sa.designation || 'Platform Administrator',
          department: sa.department || 'Central Administration',
          status: sa.status,
          navSlots: sa.navSlots || []
        });
      }
    }

    const filter = { userId: currentUserId };
    if (req.companyId) {
      filter.companyId = req.companyId;
    }

    const user = await User.findOne(filter).populate('companyId', 'name');
    if (!user) return res.status(404).json({ message: 'User not found' });
    const obj = sanitizeUser(user);
    if (user.companyId && typeof user.companyId === 'object' && user.companyId.name) {
      obj.company = user.companyId.name;
      obj.companyId = user.companyId._id;
    }
    try {
      const { default: SuperAdmin } = await import('../models/SuperAdmin.js');
      const saExists = await SuperAdmin.exists({
        $or: [
          ...(user.userId ? [{ adminId: user.userId }, { username: user.userId }] : []),
          ...(user.username ? [{ adminId: user.username }, { username: user.username }] : []),
        ],
        status: { $ne: 'inactive' },
      });
      obj.canSwitchToSuperAdmin = Boolean(saExists);
    } catch {
      obj.canSwitchToSuperAdmin = false;
    }
    res.status(200).json(obj);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getUser = async (req, res) => {
  try {
    const targetId = req.params.id;
    if (req.user?.role === 'param' && (targetId === req.user.userId || targetId === req.user.username)) {
      const { default: SuperAdmin } = await import('../models/SuperAdmin.js');
      const sa = await SuperAdmin.findOne({
        $or: [{ adminId: targetId }, { username: targetId }]
      }).lean();
      if (sa) {
        return res.status(200).json({
          _id: sa._id,
          userId: sa.adminId,
          username: sa.username,
          name: sa.name,
          role: 'param',
          canSwitchToSuperAdmin: true,
          companyId: null,
          company: 'ReGen Central',
          avatar: sa.avatar || '',
          email: sa.email || '',
          phone: sa.phone || '',
          designation: sa.designation || 'Platform Administrator',
          department: sa.department || 'Central Administration',
          status: sa.status,
          navSlots: sa.navSlots || []
        });
      }
    }

    const isPrivileged = req.user?.role === 'param' || req.user?.role === 'admin';
    const filter = {
      $or: [
        { userId: targetId },
        { username: targetId },
        { StaffId: targetId },
        ...(mongoose.isValidObjectId(targetId) ? [{ _id: targetId }] : [])
      ]
    };
    if (req.companyId && !isPrivileged) filter.companyId = req.companyId;
    const user = await User.findOne(filter).populate('companyId', 'name');
    if (!user) return res.status(404).json({ message: 'User not found' });
    const obj = sanitizeUser(user);
    if (user.companyId && typeof user.companyId === 'object' && user.companyId.name) {
      obj.company = user.companyId.name;
      obj.companyId = user.companyId._id;
    }
    try {
      const { default: SuperAdmin } = await import('../models/SuperAdmin.js');
      const saExists = await SuperAdmin.exists({
        $or: [
          ...(user.userId ? [{ adminId: user.userId }, { username: user.userId }] : []),
          ...(user.username ? [{ adminId: user.username }, { username: user.username }] : []),
        ],
        status: { $ne: 'inactive' },
      });
      obj.canSwitchToSuperAdmin = Boolean(saExists);
    } catch {
      obj.canSwitchToSuperAdmin = false;
    }
    res.status(200).json(obj);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateUser = async (req, res) => {
  try {
    // Expecting id in body or params. Support body.userId or params.id
    const id = req.body.userId || req.params.id;

    // If caller is Super Admin updating their own Super Admin profile, update SuperAdmin collection only
    if (req.user?.role === 'param' && (id === req.user.userId || id === req.user.username)) {
      const { default: SuperAdmin } = await import('../models/SuperAdmin.js');
      const sa = await SuperAdmin.findOne({
        $or: [{ adminId: id }, { username: id }]
      });
      if (sa) {
        if (req.body.name !== undefined) sa.name = req.body.name;
        if (req.body.email !== undefined) sa.email = req.body.email;
        if (req.body.phone !== undefined) sa.phone = req.body.phone;
        if (req.body.designation !== undefined) sa.designation = req.body.designation;
        if (req.body.department !== undefined) sa.department = req.body.department;
        if (req.body.avatar !== undefined) sa.avatar = req.body.avatar;
        if (req.body.navSlots !== undefined) sa.navSlots = req.body.navSlots;
        await sa.save();
        return res.status(200).json({
          _id: sa._id,
          userId: sa.adminId,
          username: sa.username,
          name: sa.name,
          role: 'param',
          canSwitchToSuperAdmin: true,
          companyId: null,
          company: 'ReGen Central',
          avatar: sa.avatar,
          email: sa.email,
          phone: sa.phone,
          designation: sa.designation,
          department: sa.department,
          status: sa.status,
          navSlots: sa.navSlots || []
        });
      }
    }

    const body = { ...req.body };
    if (body.contact && !body.phone) {
      body.phone = body.contact;
      delete body.contact;
    }
    if (body.email !== undefined) {
      const isSelfEdit = req.user?.userId && String(req.user.userId) === String(id);
      const cleanEmail = String(body.email || '').trim().toLowerCase();
      if (isSelfEdit) {
        const currentUserDoc = await User.findOne({ userId: id }).select('email').lean();
        const currentEmail = String(currentUserDoc?.email || '').trim().toLowerCase();
        if (cleanEmail && cleanEmail !== currentEmail) {
          return res.status(400).json({ message: 'Please verify your new email via OTP before updating your login email.' });
        }
        delete body.email;
      } else if (cleanEmail) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
          return res.status(400).json({ message: 'Please enter a valid email address' });
        }
        const escaped = cleanEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const dupEmailUser = await User.findOne({
          email: new RegExp(`^${escaped}$`, 'i'),
          userId: { $ne: id },
        }).lean();
        if (dupEmailUser) {
          return res.status(409).json({ message: 'This email address is already assigned to another user' });
        }
        body.email = cleanEmail;
      } else {
        body.email = '';
      }
    }
    const rawCurrentPassword = body.currentPassword !== undefined ? String(body.currentPassword) : null;
    delete body.currentPassword;

    let rawPassword = null;
    let passwordChanged = false;
    if (body.password !== undefined) {
      const pwd = String(body.password || '').trim();
      if (!pwd) {
        delete body.password;
      } else {
        if (pwd.length < 4) {
          return res.status(400).json({ message: 'Password must be at least 4 characters' });
        }
        rawPassword = pwd;
        passwordChanged = true;
      }
    }
    if (body.joiningDate !== undefined) {
      body.joiningDate = body.joiningDate ? normalizeIsoDate(body.joiningDate) : '';
    }
    if (body.salary !== undefined) {
      body.salary = body.salary === null ? '' : String(body.salary).trim();
    }
    // Aadhaar validation when provided
    if (body.aadhaar !== undefined) {
      const aadhaarDigits = String(body.aadhaar || '').replace(/\D/g, '');
      if (aadhaarDigits) {
        if (aadhaarDigits.length !== 12 || /^[01]/.test(aadhaarDigits)) {
          return res.status(400).json({ message: 'A valid 12-digit Aadhaar number is required (cannot start with 0 or 1)' });
        }
        body.aadhaar = aadhaarDigits;
      } else {
        body.aadhaar = '';
      }
    }
    if (body.dateOfBirth !== undefined) {
      body.dateOfBirth = body.dateOfBirth ? normalizeIsoDate(body.dateOfBirth) : '';
      if (body.dateOfBirth) {
        const age = computeAgeFromDob(body.dateOfBirth);
        if (age !== undefined) body.age = age;
      }
    }
    if (body.firstName || body.lastName) {
      const fn = (body.firstName || '').trim();
      const ln = (body.lastName || '').trim();
      body.name = [fn, ln].filter(Boolean).join(' ').trim();
      delete body.firstName;
      delete body.lastName;
    }

    const callerRole = String(req.user?.role || '').toLowerCase();
    // FIND EXISTING USER FIRST TO CHECK AUTHORIZATION, ROLE & SELF-EDIT
    const isPrivileged = ['admin', 'owner', 'param'].includes(callerRole);
    const isSuperOrAdmin = callerRole === 'param' || callerRole === 'admin';
    const findFilter = {
      $or: [
        { userId: id },
        { username: id },
        ...(mongoose.isValidObjectId(id) ? [{ _id: id }] : [])
      ]
    };
    if (req.companyId && !isSuperOrAdmin) findFilter.companyId = req.companyId;
    const existingUser = await User.findOne(findFilter).select('+password');
    if (!existingUser) return res.status(404).json({ message: 'User not found' });

    const isSelf =
      (req.user?.id && String(existingUser._id) === String(req.user.id)) ||
      (req.user?.userId && String(existingUser.userId) === String(req.user.userId));

    // Role change protection: never allow self-escalation or overwriting Owner/Admin to staff
    if (body.role !== undefined && !isSelf) {
      const requestedRole = String(body.role || '').trim().toLowerCase();
      const allowedEmployeeRoles = new Set(['staff', 'intern', 'freelancer']);
      if (callerRole !== 'param' && !allowedEmployeeRoles.has(requestedRole)) {
        return res.status(403).json({
          message: 'Only valid employee roles (staff, intern, freelancer) can be assigned here.',
        });
      }
      body.role = requestedRole;
    } else {
      delete body.role;
    }

    // Remove skills if present (no longer supported)
    delete body.skills;
    // Never overwrite immutable Employee ID / Staff ID during update
    delete body.userId;
    delete body.StaffId;
    // Status can only be changed by Super Admin via toggleUserStatus
    delete body.status;

    // Non-privileged employees can only edit their own profile & cannot change username/role/company/salary
    if (!isPrivileged) {
      if (!isSelf) {
        return res.status(403).json({ message: 'Forbidden: You can only edit your own profile' });
      }
      if (
        body.username !== undefined &&
        String(body.username).trim() !== String(existingUser.username || '').trim()
      ) {
        return res.status(400).json({ message: 'Username cannot be changed in employee profile' });
      }
      delete body.username;
      delete body.role;
      delete body.companyId;
      delete body.company;
      delete body.salary;
      delete body.department;
      delete body.designation;
      delete body.joiningDate;
    }

    // Verify current password if employee supplied it when changing password
    if (passwordChanged && rawCurrentPassword !== null) {
      const storedHash = existingUser.password ? String(existingUser.password) : '';
      if (!storedHash.startsWith('$2')) {
        return res.status(403).json({
          message: 'Legacy password format requires a password reset. Please use Forgot Password (OTP) or contact your administrator.',
        });
      }
      const ok = await bcrypt.compare(rawCurrentPassword, storedHash);
      if (!ok) {
        return res.status(401).json({ message: 'Current password is incorrect' });
      }
    }

    if (passwordChanged && rawPassword) {
      body.password = await bcrypt.hash(rawPassword, 10);
      body.mustChangePassword = Boolean(DEFAULT_PASSWORD && rawPassword === DEFAULT_PASSWORD);
    }

    // Username validation & case-insensitive uniqueness check
    let usernameChanged = false;
    if (body.username !== undefined) {
      const nextUsername = String(body.username || '').trim();
      if (!nextUsername) {
        return res.status(400).json({ message: 'Username cannot be empty' });
      }
      body.username = nextUsername;
      if (nextUsername.toLowerCase() !== String(existingUser.username || '').trim().toLowerCase()) {
        const escapedU = nextUsername.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const dupUser = await User.findOne({
          _id: { $ne: existingUser._id },
          username: new RegExp(`^${escapedU}$`, 'i')
        }).select('_id').lean();
        if (dupUser) {
          return res.status(409).json({ message: 'Username is already taken' });
        }
        usernameChanged = true;
      }
    }

    // Email validation & uniqueness check
    if (body.email !== undefined) {
      const nextEmail = String(body.email || '').trim().toLowerCase();
      body.email = nextEmail;
      if (nextEmail) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
          return res.status(400).json({ message: 'Invalid email address format' });
        }
        if (nextEmail !== String(existingUser.email || '').trim().toLowerCase()) {
          const escapedE = nextEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const dupEmail = await User.findOne({
            _id: { $ne: existingUser._id },
            email: new RegExp(`^${escapedE}$`, 'i')
          }).select('_id').lean();
          if (dupEmail) {
            return res.status(409).json({ message: 'Email address is already in use' });
          }
          body.emailVerified = false;
        }
      }
    }

    // Phone validation
    if (body.phone !== undefined) {
      const nextPhone = String(body.phone || '').trim();
      body.phone = nextPhone;
      if (nextPhone && !/^[\d+\-\s()]{7,18}$/.test(nextPhone)) {
        return res.status(400).json({ message: 'Invalid phone number format' });
      }
    }

    // Invalidate obsolete sessions/tokens whenever username or password changes
    if (usernameChanged || passwordChanged) {
      body.tokenVersion = Number(existingUser.tokenVersion || 0) + 1;
    }

    if (body.avatar !== undefined) {
      if (!body.avatar || body.avatar === 'null') {
        body.avatar = existingUser.avatar;
      } else if (body.avatar !== existingUser.avatar) {
        body.avatar = await normalizeAvatarInput(body.avatar, id || body.userId || body.username || body.name || 'user');
        body.lastAvatarUpdate = new Date();
      }
    }

    // Status management by SuperAdmin or Admin
    if (body.status !== undefined && isSuperOrAdmin) {
      const normalizedStatus = (body.status === 'inactive' || body.status === 'suspended') ? 'inactive' : 'active';
      body.status = normalizedStatus;
      if (normalizedStatus === 'inactive') {
        body.tokenVersion = Number(existingUser.tokenVersion || 0) + 1;
        if (existingUser.pgUserId) {
          query('UPDATE "UserAppAccess" SET "isActive" = false, "updatedAt" = NOW() WHERE "userId" = $1 AND "appId" = $2', [existingUser.pgUserId, REGEN_APP_ID]).catch(() => {});
        }
      } else {
        if (existingUser.pgUserId) {
          query('UPDATE "UserAppAccess" SET "isActive" = true, "updatedAt" = NOW() WHERE "userId" = $1 AND "appId" = $2', [existingUser.pgUserId, REGEN_APP_ID]).catch(() => {});
        }
      }
    }

    // SuperAdmin or Admin can change/assign company for a user
    if (isSuperOrAdmin && body.companyId !== undefined) {
      if (!body.companyId || body.companyId === 'none' || body.companyId === 'null') {
        body.companyId = null;
        body.company = '';
      } else {
        const comp = await Company.findById(body.companyId).select('name').lean();
        if (comp) {
          body.company = comp.name;
        }
      }
    }

    const updateFilter = { _id: existingUser._id };
    const user = await User.findOneAndUpdate(updateFilter, body, { new: true });
    if (!user) return res.status(404).json({ message: 'User not found' });

    // Keep PostgreSQL synchronized on updates (including new rawPassword & username)
    try {
      const syncResult = await syncMongoUserToPg(user, rawPassword);
      if (!syncResult?.success) {
        console.warn('[AUTH-INTEGRATION] PG sync on update failed:', syncResult?.error || 'Unknown error');
      }
    } catch (err) {
      console.warn('[AUTH-INTEGRATION] PG sync on update failed:', err.message);
    }

    res.status(200).json(sanitizeUser(user));
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const deleteUser = async (req, res) => {
  try {
    const callerRole = String(req.user?.role || '').toLowerCase();
    if (!['owner', 'admin', 'param'].includes(callerRole)) {
      return res.status(403).json({ message: 'Only Company Owners or Administrators can remove employees.' });
    }
    const reason = String(req.body?.reason || req.query?.reason || '').trim();
    if (reason.length < 3) {
      return res.status(400).json({ message: 'A removal reason is mandatory (minimum 3 characters).' });
    }

    const result = await executeEmployeeRemoval({
      companyId: callerRole === 'param' ? (req.body?.companyId || null) : req.companyId,
      employeeId: req.params.id,
      reason,
      actorId: req.user?.userId || req.user?.username || 'owner',
      actorRole: callerRole,
      actorCompanyId: req.companyId,
    });

    return res.status(200).json({
      message: 'Employee removed successfully',
      ...result,
    });
  } catch (error) {
    console.error('[deleteUser] Employee removal failed:', error);
    return res.status(error.statusCode || 500).json({ message: error.message });
  }
};

export const toggleUserStatus = async (req, res) => {
  try {
    const isPrivileged = req.user?.role === 'param' || req.user?.role === 'admin';
    if (!isPrivileged) {
      return res.status(403).json({ message: 'Only Super Admin or Admin can suspend or restore users' });
    }
    const { id } = req.params;
    const { action, status, companyId, company } = req.body; // 'suspend' | 'activate' | status

    const targetAction = action || (status === 'inactive' || status === 'suspended' ? 'suspend' : 'activate');

    const user = await User.findOne({
      $or: [
        { userId: id },
        { username: id },
        ...(mongoose.isValidObjectId(id) ? [{ _id: id }] : [])
      ]
    });
    if (!user) return res.status(404).json({ message: 'User not found' });

    if (user.role === 'param') {
      return res.status(400).json({ message: 'Super Admin cannot be suspended' });
    }

    if (targetAction === 'suspend') {
      user.status = 'inactive';
      user.deactivatedAt = new Date();
      // Preserve company affiliation on suspension so they can be reinstated with their company intact
      user.tokenVersion = Number(user.tokenVersion || 0) + 1;
      await user.save();

      if (user.pgUserId) {
        query('UPDATE "UserAppAccess" SET "isActive" = false, "updatedAt" = NOW() WHERE "userId" = $1 AND "appId" = $2', [user.pgUserId, REGEN_APP_ID]).catch(() => {});
      }

      return res.status(200).json({
        message: `User ${user.name || user.username} has been suspended`,
        user: sanitizeUser(user)
      });
    } else {
      user.status = 'active';
      user.deactivatedAt = undefined;
      if (companyId) {
        if (companyId === 'none' || companyId === 'null') {
          user.companyId = null;
          user.company = '';
        } else {
          user.companyId = companyId;
          const comp = await Company.findById(companyId);
          user.company = comp ? comp.name : (company || user.company || '');
        }
      } else if (!user.company && user.companyId) {
        const comp = await Company.findById(user.companyId);
        if (comp) user.company = comp.name;
      }
      await user.save();

      if (user.pgUserId) {
        query('UPDATE "UserAppAccess" SET "isActive" = true, "updatedAt" = NOW() WHERE "userId" = $1 AND "appId" = $2', [user.pgUserId, REGEN_APP_ID]).catch(() => {});
      }

      return res.status(200).json({
        message: `User ${user.name || user.username} access has been restored`,
        user: sanitizeUser(user)
      });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

