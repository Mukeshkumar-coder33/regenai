import mongoose from 'mongoose';
import Company from '../models/Company.js';
import User from '../models/User.js';
import Task from '../models/Task.js';
import Attendance from '../models/Attendance.js';
import Leave from '../models/Leave.js';
import MeetingNote from '../models/MeetingNote.js';
import Message from '../models/Message.js';
import Notification from '../models/Notification.js';
import ScrumNote from '../models/ScrumNote.js';
import Holiday from '../models/Holiday.js';
import Conversation from '../models/Conversation.js';
import DirectMessage from '../models/DirectMessage.js';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import archiver from 'archiver';
import { TOTP } from 'otpauth';
import { sendCompanyCredentials } from '../utils/mailer.js';
import { syncPolicyAcknowledgmentsForCompany } from './policyController.js';
import { syncMongoUserToPg } from '../auth-integration/pgSyncService.js';
import { emitToCompany } from '../socket.js';
import { verifyGstinLive } from '../utils/gstService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKUPS_DIR = path.resolve(__dirname, '..', '..', 'backups');

function requireSuperAdminMode(req, res, message = 'Only Super Admin can perform this action') {
  if (!req.user || req.user.role !== 'param') {
    res.status(403).json({ message });
    return false;
  }
  if (req.companyId) {
    res.status(403).json({ message: 'Super Admin permissions are not available in Company Owner mode' });
    return false;
  }
  return true;
}

export const createCompany = async (req, res) => {
  try {
    // Only SuperAdmin (param) in Super Admin mode can create companies directly
    if (!requireSuperAdminMode(req, res, 'Only SuperAdmin can create companies')) return;

    const ownerId = req.body.ownerId || req.user?.userId;
    if (!ownerId) return res.status(400).json({ message: 'Owner ID is required' });

    // Enforce 5 company limit per owner
    const count = await Company.countDocuments({ ownerId });
    if (count >= 5) {
      return res.status(403).json({ message: 'Maximum limit of 5 companies reached for this owner.' });
    }

    const company = new Company({ ...req.body, ownerId });
    await company.save();
    res.status(201).json(company);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

/**
 * SuperAdmin creates a company + auto-creates an owner user + sends credentials via email.
 */
export const superAdminCreateCompany = async (req, res) => {
  try {
    if (!requireSuperAdminMode(req, res, 'Only Super Admin can create companies')) return;
    const { name, ownerName, gst, phoneNumber, email, category, about, address, city, state, zip, logo } = req.body;
    if (!name || !ownerName || !phoneNumber || !city || !category || !logo) {
      return res.status(400).json({ message: 'Company name, owner name, phone number, city, category, and company logo are required' });
    }

    // Generate a username from company name (lowercase, no spaces, append random suffix)
    const baseUsername = name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 15) || 'company';
    const suffix = crypto.randomBytes(2).toString('hex');
    const username = `${baseUsername}_${suffix}`;
    const userId = username; // userId == username for simplicity
    const tempPassword = crypto.randomBytes(4).toString('hex'); // 8-char hex password

    // Check if username already exists (very unlikely with random suffix)
    const existingUser = await User.findOne({ $or: [{ userId }, { username }] });
    if (existingUser) {
      return res.status(409).json({ message: 'Generated username collision, please try again' });
    }

    // Create the owner user
    const hashedPassword = await bcrypt.hash(tempPassword, 10);
    const ownerUser = new User({
      userId,
      StaffId: userId,
      username,
      password: hashedPassword,
      mustChangePassword: true,
      name: String(ownerName).trim(),
      email: email || '',
      phone: phoneNumber || '',
      role: 'owner',
      company: name,
      designation: 'Owner',
      status: 'active',
      avatar: logo || '',
      joiningDate: new Date().toISOString().slice(0, 10),
    });
    await ownerUser.save();

    // Create the company linked to this owner
    const company = new Company({
      name,
      ownerName: String(ownerName).trim(),
      gst, phoneNumber, email, category, about, address, city, state, zip,
      logo: logo || '',
      ownerId: userId,
    });
    await company.save();

    // Link companyId back to user
    ownerUser.companyId = company._id;
    await ownerUser.save();

    // Synchronize company owner to PostgreSQL Auth Service synchronously
    const syncResult = await syncMongoUserToPg(ownerUser, tempPassword);
    if (!syncResult || !syncResult.success || !syncResult.pgUserId) {
      await User.deleteOne({ _id: ownerUser._id }).catch(() => {});
      await Company.deleteOne({ _id: company._id }).catch(() => {});
      return res.status(502).json({
        message: 'Failed to provision company owner in PostgreSQL Auth Service. Company creation was rolled back.',
        error: syncResult?.error || 'PostgreSQL synchronization failed'
      });
    }
    ownerUser.pgUserId = syncResult.pgUserId;
    ownerUser.syncedWithPg = true;

    // Send credentials email
    const loginUrl = process.env.FRONTEND_BASE_URL || 'https://regen.krishub.in';
    let emailResult = { sent: false, reason: 'No email address' };
    if (email) {
      emailResult = await sendCompanyCredentials({
        to: email,
        companyName: name,
        username,
        password: tempPassword,
        loginUrl,
      });
    }

    res.status(201).json({
      company,
      owner: { userId, username, email: email || '' },
      tempPassword,
      emailSent: emailResult.sent,
      emailNote: emailResult.sent ? 'Credentials sent via email' : (emailResult.reason || 'Email not sent'),
    });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

/**
 * Propagate company profile updates (name, ownerName, email, phoneNumber, logo)
 * to the linked MongoDB User records and synchronize them to PostgreSQL.
 */
async function syncCompanyProfileUpdatesToUsers(company, updates) {
  if (!company) return;
  const ownerFilter = { $or: [{ userId: company.ownerId }, { companyId: company._id, role: 'owner' }] };

  if (updates.name) {
    await User.updateMany(
      { $or: [{ companyId: company._id }, { userId: company.ownerId }] },
      { $set: { company: updates.name } }
    );
  }

  const ownerSet = {};
  if (updates.ownerName) {
    ownerSet.name = String(updates.ownerName).trim();
  }
  if (updates.email !== undefined) {
    ownerSet.email = updates.email ? String(updates.email).trim().toLowerCase() : '';
  }
  if (updates.phoneNumber !== undefined) {
    ownerSet.phone = updates.phoneNumber ? String(updates.phoneNumber).trim() : '';
  }
  if (updates.logo) {
    ownerSet.avatar = updates.logo;
  }

  if (Object.keys(ownerSet).length > 0) {
    await User.updateMany(ownerFilter, { $set: ownerSet });
  }

  // Sync affected users to PostgreSQL
  const pgUsersFilter = updates.name
    ? { $or: [{ companyId: company._id }, { userId: company.ownerId }] }
    : ownerFilter;

  if (updates.name || Object.keys(ownerSet).length > 0) {
    const usersToSync = await User.find(pgUsersFilter);
    for (const u of usersToSync) {
      await syncMongoUserToPg(u, null).catch((err) => {
        console.warn(`[AUTH-INTEGRATION] PG sync on company update failed for ${u.userId}:`, err.message);
      });
    }
  }
}

export const updateCompany = async (req, res) => {
  try {
    const { id } = req.params;
    const userRole = req.user?.role;
    const userCompanyId = req.companyId ? req.companyId.toString() : null;
    const isSuperAdminMode = userRole === 'param' && !userCompanyId;

    // SuperAdmin (in Super Admin mode) can update any company
    // Owners/admins (or param switched to Company Owner mode) can only update their own company
    if (isSuperAdminMode) {
      // allowed
    } else if (userRole === 'param' || userRole === 'owner' || userRole === 'admin') {
      if (!userCompanyId || userCompanyId !== id) {
        return res.status(403).json({ message: 'You can only edit your own company profile' });
      }
    } else {
      return res.status(403).json({ message: 'Only owners and admins can update company profiles' });
    }

    // Prevent non-SuperAdmin-mode from changing sensitive fields
    const updates = { ...req.body };
    if (updates.phone && !updates.phoneNumber) {
      updates.phoneNumber = String(updates.phone).trim();
    }
    delete updates.phone;
    if (!isSuperAdminMode) {
      delete updates.ownerId;
      delete updates.status;
    }
    if (updates.logo !== undefined && (!updates.logo || updates.logo === 'null')) {
      delete updates.logo;
    }

    if (updates.officeLocation) {
      const isNullOrEmpty = (v) => v === null || v === undefined || v === '';
      const lat = isNullOrEmpty(updates.officeLocation.latitude) ? NaN : Number(updates.officeLocation.latitude);
      const lon = isNullOrEmpty(updates.officeLocation.longitude) ? NaN : Number(updates.officeLocation.longitude);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
        return res.status(400).json({ message: 'Valid latitude (-90 to 90) and longitude (-180 to 180) are required' });
      }
      const rawRadius = Number(updates.officeLocation.radius);
      const parsedRadius = Number.isFinite(rawRadius) && rawRadius > 0 && rawRadius <= 50000
        ? Math.round(rawRadius * 100) / 100
        : 5;
      const officeLocation = {
        latitude: lat,
        longitude: lon,
        address: updates.officeLocation.address ? String(updates.officeLocation.address).trim() : '',
        radius: parsedRadius,
        enabled: updates.officeLocation.enabled !== false,
        updatedAt: new Date(),
      };
      updates.officeLocation = officeLocation;
      updates.attendanceLocation = officeLocation;
      try {
        const isOid = mongoose.isValidObjectId(id);
        const filter = isOid ? { $or: [{ _id: new mongoose.Types.ObjectId(id) }, { ownerId: id }] } : { ownerId: id };
        await Company.collection.updateOne(filter, {
          $set: { officeLocation, attendanceLocation: officeLocation },
        });
      } catch (e) {
        console.warn('Direct collection officeLocation update warning:', e.message);
      }
    }

    const company = await Company.findByIdAndUpdate(id, updates, { new: true });
    if (!company) return res.status(404).json({ message: 'Company not found' });

    await syncCompanyProfileUpdatesToUsers(company, updates);

    if (updates.companyPolicies) {
      syncPolicyAcknowledgmentsForCompany(company._id, req.app.get('io')).catch(e => console.error('[SYNC-POLICY-ERR]', e));
    }

    res.status(200).json(company);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const superAdminUpdateCompany = async (req, res) => {
  try {
    if (!requireSuperAdminMode(req, res, 'Only Super Admin can update companies via admin endpoint')) return;
    const { id } = req.params;
    const updates = { ...req.body };
    if (updates.phone && !updates.phoneNumber) {
      updates.phoneNumber = String(updates.phone).trim();
    }
    delete updates.phone;
    if (updates.logo !== undefined && (!updates.logo || updates.logo === 'null')) {
      delete updates.logo;
    }
    const company = await Company.findByIdAndUpdate(id, updates, { new: true });
    if (!company) return res.status(404).json({ message: 'Company not found' });

    await syncCompanyProfileUpdatesToUsers(company, updates);

    res.status(200).json(company);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const toggleCompanyStatus = async (req, res) => {
  try {
    if (!requireSuperAdminMode(req, res, 'Only Super Admin can toggle company status')) return;
    const { id } = req.params;
    const { otpCode } = req.body;
    if (!otpCode) return res.status(400).json({ message: 'Authenticator code is required' });

    const secret = process.env.TOTP_SECRET;
    if (!secret) return res.status(500).json({ message: 'TOTP not configured on server' });

    const totp = new TOTP({ issuer: 'reGen', label: 'SuperAdmin', secret, algorithm: 'SHA1', digits: 6, period: 30 });
    const delta = totp.validate({ token: otpCode, window: 1 });
    if (delta === null) return res.status(403).json({ message: 'Invalid authenticator code' });

    const company = await Company.findById(id);
    if (!company) return res.status(404).json({ message: 'Company not found' });

    company.status = company.status === 'blocked' ? 'active' : 'blocked';
    await company.save();

    // If blocked, emit force-logout to all users of this company
    if (company.status === 'blocked') {
      // Revoke existing JWT sessions for all users in this company
      await User.updateMany(
        { companyId: company._id, role: { $ne: 'param' } },
        { $inc: { tokenVersion: 1 } }
      );

      emitToCompany('company:blocked', company._id, {
        companyId: company._id.toString(),
        companyName: company.name,
        message: 'Your company has been blocked by the system administrator. Please contact ReGen for assistance.'
      });
    }

    res.status(200).json(company);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const getTotpQr = async (req, res) => {
  try {
    if (!requireSuperAdminMode(req, res, 'Only Super Admin can access TOTP setup')) return;
    const secret = process.env.TOTP_SECRET;
    if (!secret) return res.status(500).json({ message: 'TOTP not configured' });
    const totp = new TOTP({ issuer: 'reGen', label: 'SuperAdmin', secret, algorithm: 'SHA1', digits: 6, period: 30 });
    const otpauthUri = totp.toString();
    res.status(200).json({ otpauth: otpauthUri, secret });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const deleteCompany = async (req, res) => {
  try {
    // Only SuperAdmin can delete companies
    if (!requireSuperAdminMode(req, res, 'Only Super Admin can delete companies')) return;

    const { id } = req.params;
    const { otpCode, employeeAction = 'detach', targetCompanyId } = req.body;

    // Require TOTP code or superadmin confirmation
    if (!otpCode) return res.status(400).json({ message: 'Authenticator code is required' });
    const secret = process.env.TOTP_SECRET;
    if (!secret) return res.status(500).json({ message: 'TOTP not configured on server' });
    const totp = new TOTP({ issuer: 'reGen', label: 'SuperAdmin', secret, algorithm: 'SHA1', digits: 6, period: 30 });
    const delta = totp.validate({ token: otpCode, window: 1 });
    if (delta === null) {
      return res.status(403).json({ message: 'Invalid authenticator code' });
    }

    // Find company
    const company = await Company.findById(id);
    if (!company) return res.status(404).json({ message: 'Company not found' });
    const companyId = company._id;

    // ---- Create backup ZIP of ALL company data ----
    await fs.promises.mkdir(BACKUPS_DIR, { recursive: true });
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeName = (company.name || 'company').replace(/[^a-zA-Z0-9]/g, '_').slice(0, 30);
    const zipFilename = `${safeName}_${timestamp}.zip`;
    const zipPath = path.join(BACKUPS_DIR, zipFilename);

    // Gather all related data
    const allCollections = {
      company: [company.toObject()],
      users: await User.find({ companyId }).lean(),
      tasks: await Task.find({ companyId }).lean(),
      attendance: await Attendance.find({ companyId }).lean(),
      leaves: await Leave.find({ companyId }).lean(),
      meetingNotes: await MeetingNote.find({ companyId }).lean(),
      messages: await Message.find({ companyId }).lean(),
      notifications: await Notification.find({ companyId }).lean(),
      scrumNotes: await ScrumNote.find({ companyId }).lean(),
      holidays: await Holiday.find({ companyId }).lean(),
      conversations: await Conversation.find({ companyId }).lean(),
      directMessages: await DirectMessage.find({ companyId }).lean(),
    };

    // Write the ZIP
    await new Promise((resolve, reject) => {
      const output = fs.createWriteStream(zipPath);
      const archive = archiver('zip', { zlib: { level: 9 } });
      output.on('close', resolve);
      archive.on('error', reject);
      archive.pipe(output);
      for (const [collectionName, docs] of Object.entries(allCollections)) {
        archive.append(JSON.stringify(docs, null, 2), { name: `${collectionName}.json` });
      }
      archive.finalize();
    });

    // ---- Handle Employee Records Safely (Do NOT accidentally delete employees) ----
    if (employeeAction === 'reassign' && targetCompanyId) {
      const targetCompany = await Company.findById(targetCompanyId);
      if (targetCompany) {
        await User.updateMany(
          { companyId },
          { $set: { companyId: targetCompany._id, company: targetCompany.name } }
        );
      } else {
        await User.updateMany(
          { companyId },
          { $unset: { companyId: 1 }, $set: { company: '' } }
        );
      }
    } else if (employeeAction === 'delete') {
      await User.deleteMany({ companyId });
    } else {
      // Default safe behavior: Detach / unassign employees rather than deleting them
      await User.updateMany(
        { companyId },
        { $unset: { companyId: 1 }, $set: { company: '' } }
      );
    }

    // Clean up company-scoped ancillary records
    await Task.deleteMany({ companyId });
    await Attendance.deleteMany({ companyId });
    await Leave.deleteMany({ companyId });
    await MeetingNote.deleteMany({ companyId });
    await Message.deleteMany({ companyId });
    await Notification.deleteMany({ companyId });
    await ScrumNote.deleteMany({ companyId });
    await Holiday.deleteMany({ companyId });
    await Conversation.deleteMany({ companyId });
    await DirectMessage.deleteMany({ companyId });
    await Company.findByIdAndDelete(id);

    const counts = {};
    for (const [k, v] of Object.entries(allCollections)) counts[k] = v.length;

    res.status(200).json({
      message: `Company "${company.name}" removed successfully. Backup archive saved.`,
      backup: zipFilename,
      deletedCounts: counts,
    });
  } catch (error) {
    console.error('deleteCompany error:', error);
    res.status(500).json({ message: error.message });
  }
};

export const replaceCompany = async (req, res) => {
  try {
    if (!requireSuperAdminMode(req, res, 'Only Super Admin can replace companies')) return;

    const { id } = req.params;
    const { targetCompanyId, newName, newCategory, newCity, action = 'reassign' } = req.body;

    const sourceCompany = await Company.findById(id);
    if (!sourceCompany) return res.status(404).json({ message: 'Source company not found' });

    if (action === 'reassign' && targetCompanyId) {
      const targetCompany = await Company.findById(targetCompanyId);
      if (!targetCompany) return res.status(404).json({ message: 'Target company not found' });

      // Transfer all employees
      const userUpdateResult = await User.updateMany(
        { companyId: sourceCompany._id },
        { $set: { companyId: targetCompany._id, company: targetCompany.name } }
      );

      // Transfer associated tasks and messages
      await Task.updateMany({ companyId: sourceCompany._id }, { $set: { companyId: targetCompany._id } });
      await Attendance.updateMany({ companyId: sourceCompany._id }, { $set: { companyId: targetCompany._id } });
      await Leave.updateMany({ companyId: sourceCompany._id }, { $set: { companyId: targetCompany._id } });
      await Message.updateMany({ companyId: sourceCompany._id }, { $set: { companyId: targetCompany._id } });

      return res.status(200).json({
        message: `Successfully transferred ${userUpdateResult.modifiedCount || 0} employees from "${sourceCompany.name}" to "${targetCompany.name}".`,
        reassignedCount: userUpdateResult.modifiedCount || 0,
        targetCompany
      });
    }

    if (action === 'rename_merge' && newName) {
      sourceCompany.name = newName.trim();
      if (newCategory) sourceCompany.category = newCategory;
      if (newCity) sourceCompany.city = newCity;
      await sourceCompany.save();

      await User.updateMany(
        { companyId: sourceCompany._id },
        { $set: { company: sourceCompany.name } }
      );
      await User.updateMany(
        { userId: sourceCompany.ownerId },
        { $set: { company: sourceCompany.name, name: sourceCompany.name } }
      );

      return res.status(200).json({
        message: `Company replaced with "${sourceCompany.name}" and all records updated.`,
        company: sourceCompany
      });
    }

    res.status(400).json({ message: 'Invalid replace parameters. Provide targetCompanyId or newName.' });
  } catch (error) {
    console.error('replaceCompany error:', error);
    res.status(500).json({ message: error.message });
  }
};

export const listBackups = async (req, res) => {
  try {
    if (!requireSuperAdminMode(req, res, 'Only Super Admin can view backups')) return;
    await fs.promises.mkdir(BACKUPS_DIR, { recursive: true });
    const files = await fs.promises.readdir(BACKUPS_DIR);
    const backups = [];
    for (const f of files) {
      if (!f.endsWith('.zip')) continue;
      const stat = await fs.promises.stat(path.join(BACKUPS_DIR, f));
      backups.push({ filename: f, size: stat.size, createdAt: stat.birthtime || stat.mtime });
    }
    backups.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.status(200).json(backups);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const downloadBackup = async (req, res) => {
  try {
    if (!requireSuperAdminMode(req, res, 'Only Super Admin can download backups')) return;
    const { filename } = req.params;
    const { otpCode } = req.query;
    if (!otpCode) return res.status(400).json({ message: 'Authenticator code is required' });

    const secret = process.env.TOTP_SECRET;
    if (!secret) return res.status(500).json({ message: 'TOTP not configured on server' });
    const totp = new TOTP({ issuer: 'reGen', label: 'SuperAdmin', secret, algorithm: 'SHA1', digits: 6, period: 30 });
    const delta = totp.validate({ token: otpCode, window: 1 });
    if (delta === null) return res.status(403).json({ message: 'Invalid authenticator code' });

    const safeName = path.basename(filename);
    const zipPath = path.join(BACKUPS_DIR, safeName);
    if (!fs.existsSync(zipPath)) return res.status(404).json({ message: 'Backup file not found' });

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    const stream = fs.createReadStream(zipPath);
    stream.pipe(res);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const deleteBackup = async (req, res) => {
  try {
    if (!requireSuperAdminMode(req, res, 'Only Super Admin can delete backups')) return;
    const { filename } = req.params;
    const { otpCode } = req.body;
    if (!otpCode) return res.status(400).json({ message: 'Authenticator code is required' });

    const secret = process.env.TOTP_SECRET;
    if (!secret) return res.status(500).json({ message: 'TOTP not configured on server' });
    const totp = new TOTP({ issuer: 'reGen', label: 'SuperAdmin', secret, algorithm: 'SHA1', digits: 6, period: 30 });
    const delta = totp.validate({ token: otpCode, window: 1 });
    if (delta === null) return res.status(403).json({ message: 'Invalid authenticator code' });

    const safeName = path.basename(filename);
    const zipPath = path.join(BACKUPS_DIR, safeName);
    if (!fs.existsSync(zipPath)) return res.status(404).json({ message: 'Backup file not found' });

    await fs.promises.unlink(zipPath);
    res.status(200).json({ message: `Backup "${safeName}" deleted successfully` });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const restoreCompany = async (req, res) => {
  try {
    if (!requireSuperAdminMode(req, res, 'Only Super Admin can restore companies')) return;

    const { filename, otpCode } = req.body;
    if (!filename) return res.status(400).json({ message: 'Backup filename is required' });
    if (!otpCode) return res.status(400).json({ message: 'Authenticator code is required' });

    const secret = process.env.TOTP_SECRET;
    if (!secret) return res.status(500).json({ message: 'TOTP not configured on server' });
    const totp = new TOTP({ issuer: 'reGen', label: 'SuperAdmin', secret, algorithm: 'SHA1', digits: 6, period: 30 });
    const delta = totp.validate({ token: otpCode, window: 1 });
    if (delta === null) return res.status(403).json({ message: 'Invalid authenticator code' });

    const zipPath = path.join(BACKUPS_DIR, path.basename(filename));
    if (!fs.existsSync(zipPath)) return res.status(404).json({ message: 'Backup file not found' });

    // Extract ZIP in memory using Node's built-in or archiver-related tooling
    const { default: unzipper } = await import('unzipper');
    const directory = await unzipper.Open.file(zipPath);

    const restoredCounts = {};
    const modelMap = {
      'company.json': Company,
      'users.json': User,
      'tasks.json': Task,
      'attendance.json': Attendance,
      'leaves.json': Leave,
      'meetingNotes.json': MeetingNote,
      'messages.json': Message,
      'notifications.json': Notification,
      'scrumNotes.json': ScrumNote,
      'holidays.json': Holiday,
      'conversations.json': Conversation,
      'directMessages.json': DirectMessage,
    };

    for (const entry of directory.files) {
      const Model = modelMap[entry.path];
      if (!Model) continue;

      const content = await entry.buffer();
      const docs = JSON.parse(content.toString());
      if (!Array.isArray(docs) || docs.length === 0) continue;

      // Strip _id to avoid duplicate key errors — Mongo will generate new ones
      // But keep companyId references intact
      const cleaned = docs.map(doc => {
        const { _id, __v, ...rest } = doc;
        return rest;
      });

      // For company: check if it already exists by name to avoid duplicates
      if (entry.path === 'company.json') {
        const existing = await Company.findOne({ name: cleaned[0].name });
        if (existing) {
          restoredCounts['company'] = `skipped (already exists: ${existing._id})`;
          // Use existing company's _id for other collections
          continue;
        }
      }

      await Model.insertMany(cleaned, { ordered: false }).catch(() => { });
      if (entry.path === 'users.json') {
        const userIds = cleaned.map((d) => d.userId).filter(Boolean);
        if (userIds.length > 0) {
          const restoredUsers = await User.find({ userId: { $in: userIds } });
          for (const ru of restoredUsers) {
            await syncMongoUserToPg(ru, null).catch(() => {});
          }
        }
      }
      restoredCounts[entry.path.replace('.json', '')] = docs.length;
    }

    res.status(200).json({
      message: 'Company data restored from backup',
      restoredCounts,
    });
  } catch (error) {
    console.error('restoreCompany error:', error);
    res.status(500).json({ message: error.message });
  }
};

export const getAllCompanies = async (req, res) => {
  try {
    const isSuperAdminMonitoring = req.user?.role === 'param' && 
      (req.headers['x-portal-view'] === 'superadmin' || (!req.headers['x-portal-view'] && req.headers.referer?.includes('/superadmin')));
    let query = {};
    if (isSuperAdminMonitoring) {
      // SuperAdmin central monitoring sees all companies
      query = {};
    } else if (req.companyId) {
      // All other users (or SuperAdmin switched to EMS) see only their own company
      query = { _id: req.companyId };
    } else {
      // Fallback: owner without companyId set yet
      const ownerId = req.user?.userId;
      if (ownerId) query = { ownerId };
      else return res.status(200).json([]);
    }
    const companies = await Company.find(query).lean();
    const enriched = await Promise.all(companies.map(async (c) => {
      let ownerName = c.ownerName;
      if (!ownerName && c.ownerId) {
        const ownerUser = await User.findOne({ userId: c.ownerId }).select('name').lean();
        if (ownerUser && ownerUser.name) {
          ownerName = ownerUser.name;
        }
      }
      return { ...c, ownerName: ownerName || '' };
    }));
    res.status(200).json(enriched);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateOfficeLocation = async (req, res) => {
  try {
    const { id } = req.params;
    const userRole = req.user?.role;
    const userCompanyId = req.companyId ? req.companyId.toString() : null;

    if (userRole === 'param') {
      // Super Admin allowed
    } else if (userRole === 'owner' || userRole === 'admin') {
      if (!userCompanyId || userCompanyId !== id) {
        return res.status(403).json({ message: 'You can only edit your own company office location' });
      }
    } else {
      return res.status(403).json({ message: 'Only owners and admins can update office location' });
    }

    const { latitude, longitude, address, radius, enabled } = req.body;
    const isNullOrEmpty = (v) => v === null || v === undefined || v === '';
    const isOid = mongoose.isValidObjectId(id);
    const filter = isOid ? { $or: [{ _id: new mongoose.Types.ObjectId(id) }, { ownerId: id }] } : { ownerId: id };

    // Allow toggling location requirement ON/OFF without re-submitting coordinates
    if (typeof enabled === 'boolean' && isNullOrEmpty(latitude) && isNullOrEmpty(longitude)) {
      const existingCompany = await Company.findOne(filter).select('attendanceLocation officeLocation').lean();
      if (!existingCompany) return res.status(404).json({ message: 'Company not found' });
      const prevLoc =
        existingCompany.attendanceLocation?.latitude != null
          ? existingCompany.attendanceLocation
          : (existingCompany.officeLocation || {});
      if (enabled === true && (typeof prevLoc.latitude !== 'number' || typeof prevLoc.longitude !== 'number')) {
        return res.status(400).json({ message: 'Please set office coordinates before enabling location-based attendance' });
      }
      const toggledPayload = {
        ...prevLoc,
        radius: Number(prevLoc.radius) > 0 ? Number(prevLoc.radius) : 5,
        enabled,
        updatedAt: new Date(),
      };
      await Company.collection.updateOne(filter, {
        $set: {
          officeLocation: toggledPayload,
          attendanceLocation: toggledPayload,
        },
      }).catch(() => {});
      const updatedCompany = await Company.findOne(filter);
      return res.status(200).json({
        message: `Company attendance location ${enabled ? 'enabled' : 'disabled'} successfully`,
        officeLocation: toggledPayload,
        attendanceLocation: toggledPayload,
        company: updatedCompany,
      });
    }

    const lat = isNullOrEmpty(latitude) ? NaN : Number(latitude);
    const lon = isNullOrEmpty(longitude) ? NaN : Number(longitude);

    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      return res.status(400).json({ message: 'Valid latitude (-90 to 90) and longitude (-180 to 180) are required' });
    }

    let parsedRadius = 5;
    if (!isNullOrEmpty(radius)) {
      const r = Number(radius);
      if (!Number.isFinite(r) || r <= 0 || r > 50000) {
        return res.status(400).json({ message: 'Attendance radius must be a positive number in metres (1 - 50000)' });
      }
      parsedRadius = Math.round(r * 100) / 100;
    }

    const locPayload = {
      latitude: lat,
      longitude: lon,
      address: address ? String(address).trim() : '',
      radius: parsedRadius,
      enabled: enabled !== false,
      updatedAt: new Date(),
    };

    await Company.collection.updateOne(filter, {
      $set: {
        officeLocation: locPayload,
        attendanceLocation: locPayload,
      },
    }).catch(() => {});
    const company = await Company.findOne(filter);
    if (!company) return res.status(404).json({ message: 'Company not found' });

    res.status(200).json({
      message: `Company attendance location and ${parsedRadius}-metre geofence saved successfully`,
      officeLocation: locPayload,
      attendanceLocation: locPayload,
      company,
    });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const getOfficeLocation = async (req, res) => {
  try {
    const { id } = req.params;
    const userRole = req.user?.role;
    const userCompanyId = req.companyId ? req.companyId.toString() : null;
    if (userRole !== 'param' && (!userCompanyId || userCompanyId !== id)) {
      return res.status(403).json({ message: 'You can only view your own company attendance location' });
    }
    const company = await Company.findById(id).select('attendanceLocation officeLocation name').lean();
    if (!company) return res.status(404).json({ message: 'Company not found' });
    const rawLoc = company.attendanceLocation?.latitude != null || company.attendanceLocation?.enabled === false
      ? company.attendanceLocation
      : (company.officeLocation || null);
    const loc = rawLoc
      ? {
          ...rawLoc,
          enabled:
            company.attendanceLocation?.enabled !== false &&
            company.officeLocation?.enabled !== false &&
            rawLoc.enabled !== false,
        }
      : null;
    res.status(200).json({
      attendanceLocation: loc,
      officeLocation: loc,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const verifyCompanyGst = async (req, res) => {
  try {
    const gstNumber = String(req.body?.gstNumber || req.body?.gst || '').trim();
    if (!gstNumber) {
      return res.status(400).json({ message: 'GST number is required for verification' });
    }
    const result = await verifyGstinLive(gstNumber);
    res.status(200).json(result);
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.message, code: error.code });
  }
};

export const updateCompanyGst = async (req, res) => {
  try {
    const { id } = req.params;
    const userRole = String(req.user?.role || '').toLowerCase();
    const userCompanyId = req.companyId ? req.companyId.toString() : null;
    if (!['owner', 'admin', 'param'].includes(userRole)) {
      return res.status(403).json({ message: 'Only company owner or admin can update GST details' });
    }
    if (userRole !== 'param' && (!userCompanyId || userCompanyId !== id)) {
      return res.status(403).json({ message: 'You can only update GST details for your own company' });
    }

    const gstNumber = String(req.body?.gstNumber || req.body?.gst || '').trim();
    if (!gstNumber) {
      return res.status(400).json({ message: 'GST number is required' });
    }

    const gstRes = await verifyGstinLive(gstNumber);
    const company = await Company.findByIdAndUpdate(
      id,
      {
        $set: {
          gst: gstRes.gstNumber,
          gstVerified: true,
          gstLegalName: gstRes.legalName,
          gstVerifiedAt: new Date(),
        },
      },
      { new: true }
    );
    if (!company) return res.status(404).json({ message: 'Company not found' });

    res.status(200).json({
      message: 'GST details verified and updated successfully',
      gst: company.gst,
      gstVerified: company.gstVerified,
      gstLegalName: company.gstLegalName,
      company,
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.message, code: error.code });
  }
};

