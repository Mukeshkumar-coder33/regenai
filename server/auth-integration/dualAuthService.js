import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Company from '../models/Company.js';
import { query, isPgConnected } from './pgClient.js';
import { REGEN_APP_ID } from './pgSyncService.js';
import { signToken } from '../middleware/authJwt.js';

const COMPANY_PORTAL_ROLES = new Set(['owner', 'admin']);
const EMPLOYEE_PORTAL_ROLES = new Set(['staff', 'intern', 'freelancer', 'employee']);

/**
 * Dual Database Authentication Service
 * Validates credentials across PostgreSQL (auth_service) and MongoDB (reGen),
 * respects blocked/inactive states, ensures Super Admin compatibility,
 * enforces Company vs Employee portal separation, and issues secure MERN JWTs.
 */
export async function authenticateUser({ identifier, password, ipAddress = null, deviceName = null, portal = 'company' }) {
  const cleanId = String(identifier || '').trim();
  const cleanPwd = String(password || '');
  const portalMode = String(portal || 'company').trim().toLowerCase();

  if (!cleanId || !cleanPwd) {
    const err = new Error('Identifier and password are required');
    err.statusCode = 400;
    throw err;
  }

  if (portalMode === 'employee' && !cleanId.includes('@')) {
    const err = new Error('Please sign in using your registered employee email address.');
    err.statusCode = 400;
    throw err;
  }

  // Check PG connectivity
  let pgAvailable = false;
  try {
    pgAvailable = await isPgConnected();
  } catch {
    pgAvailable = false;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. SUPER ADMIN / COMPANY OWNER CREDENTIAL CHECK (ENV ENFORCED)
  // ─────────────────────────────────────────────────────────────────────────────
  const targetSaUsername = (process.env.SUPER_ADMIN_USERNAME || 'Vyshwa').trim();
  const targetSaEmail = (process.env.SUPER_ADMIN_EMAIL || 'admin@krishub.in').trim().toLowerCase();
  const targetSaPassword = (process.env.SUPER_ADMIN_PASSWORD || '').trim();

  if (portalMode !== 'superadmin' && cleanId.toLowerCase() === targetSaEmail) {
    const err = new Error('Super Admin must sign in through the Super Admin Portal.');
    err.statusCode = 403;
    err.code = 'WRONG_PORTAL_SUPERADMIN';
    throw err;
  }

  const { default: SuperAdmin } = await import('../models/SuperAdmin.js');
  let saPreloaded = null;
  if (portalMode === 'superadmin') {
    saPreloaded = await SuperAdmin.findOne({
      $or: [
        { email: cleanId.toLowerCase() },
        { username: cleanId },
        { adminId: cleanId },
      ]
    }).select('+password');
  }

  const isSaIdentifier =
    portalMode === 'superadmin' &&
    (cleanId.toLowerCase() === targetSaEmail ||
     (Boolean(targetSaUsername) && cleanId.toLowerCase() === targetSaUsername.toLowerCase()) ||
     Boolean(saPreloaded));

  if (isSaIdentifier) {
    if (portalMode === 'employee') {
      const err = new Error('Company accounts must sign in through the Company Portal.');
      err.statusCode = 403;
      err.code = 'WRONG_PORTAL_COMPANY';
      throw err;
    }

    const envPwdMatch = Boolean(targetSaPassword) && cleanPwd === targetSaPassword;
    const dbPwdMatch = saPreloaded?.password ? await bcrypt.compare(cleanPwd, saPreloaded.password) : false;
    if (!envPwdMatch && !dbPwdMatch) {
      // Old password or wrong password must NEVER work
      const err = new Error('Invalid credentials');
      err.statusCode = 401;
      throw err;
    }

    // 1A. Ensure Super Admin's company exists
    let saCompany = await Company.findOne({ ownerId: targetSaUsername });
    if (!saCompany) {
      saCompany = await Company.findOne({ name: 'krish Tech Computer' });
    }
    if (!saCompany) {
      saCompany = await Company.create({
        name: 'krish Tech Computer',
        phoneNumber: '9092024444',
        email: 'info@krishub.in',
        city: 'CBE',
        category: 'it',
        ownerId: targetSaUsername,
        ownerName: targetSaUsername,
        status: 'active',
        companyPolicies: []
      });
    }

    // ─────────────────────────────────────────────────────────────────────────
    // CASE A: LOGGING IN THROUGH SUPER ADMIN PORTAL
    // Returns isolated SuperAdmin record with role 'param'
    // ─────────────────────────────────────────────────────────────────────────
    if (portal === 'superadmin') {
      let superAdmin = saPreloaded || await SuperAdmin.findOne({
        $or: [{ username: targetSaUsername }, { adminId: targetSaUsername }, { email: targetSaEmail }]
      }).select('+password');

      const pwdHash = await bcrypt.hash(cleanPwd, 10);
      if (!superAdmin) {
        superAdmin = await SuperAdmin.create({
          adminId: targetSaUsername,
          username: targetSaUsername,
          password: pwdHash,
          name: targetSaUsername,
          role: 'param',
          email: targetSaEmail,
          phone: '9092024444',
          avatar: '',
          status: 'active'
        });
      } else {
        let changed = false;
        if (superAdmin.username !== targetSaUsername || superAdmin.adminId !== targetSaUsername) {
          superAdmin.username = targetSaUsername;
          superAdmin.adminId = targetSaUsername;
          changed = true;
        }
        if (!superAdmin.email || superAdmin.email.toLowerCase() === 'info@krishub.in') {
          superAdmin.email = targetSaEmail;
          changed = true;
        }
        const isHashMatch = superAdmin.password ? await bcrypt.compare(cleanPwd, superAdmin.password) : false;
        if (!isHashMatch) {
          superAdmin.password = pwdHash;
          superAdmin.tokenVersion = Number(superAdmin.tokenVersion || 0) + 1;
          changed = true;
        }
        if (changed) {
          await superAdmin.save();
        }
      }

      if (pgAvailable) {
        try {
          await query(
            'UPDATE "AuthServiceAdmin" SET "passwordHash" = $1, "updatedAt" = NOW() WHERE LOWER("fullName") = LOWER($2) OR LOWER("email") = LOWER($3)',
            [pwdHash, targetSaUsername, targetSaEmail]
          );
        } catch {}
      }

      const token = signToken({
        userId: superAdmin.adminId,
        username: superAdmin.username,
        role: 'param',
        companyId: null,
        tokenVersion: superAdmin.tokenVersion
      });

      return {
        user: {
          _id: superAdmin._id,
          userId: superAdmin.adminId,
          username: superAdmin.username,
          name: superAdmin.name,
          role: 'param',
          companyId: null,
          company: 'ReGen Central',
          avatar: superAdmin.avatar,
          email: superAdmin.email,
          phone: superAdmin.phone,
          designation: superAdmin.designation,
          department: superAdmin.department,
          mustChangePassword: false,
          token
        },
        token,
        authSource: 'superadmin:isolated_sector'
      };
    }

    // ─────────────────────────────────────────────────────────────────────────
    // CASE B: LOGGING IN THROUGH NORMAL COMPANY LOGIN
    // Acts strictly as Company Owner (role 'owner') of his company
    // ─────────────────────────────────────────────────────────────────────────
    let companyOwner = await User.findOne({
      $or: [
        { userId: targetSaUsername },
        { username: targetSaUsername, role: 'owner' },
        { companyId: saCompany._id, role: 'owner' }
      ]
    }).select('+password');

    const ownerPwdHash = await bcrypt.hash(cleanPwd, 10);
    if (!companyOwner) {
      companyOwner = await User.create({
        userId: targetSaUsername,
        username: targetSaUsername,
        password: ownerPwdHash,
        mustChangePassword: false,
        name: targetSaUsername,
        role: 'owner',
        company: saCompany.name,
        companyId: saCompany._id,
        status: 'active',
        joiningDate: new Date().toISOString().slice(0, 10)
      });
    } else {
      let changed = false;
      if (companyOwner.role !== 'owner') {
        companyOwner.role = 'owner';
        changed = true;
      }
      if (companyOwner.username !== targetSaUsername || companyOwner.userId !== targetSaUsername) {
        companyOwner.username = targetSaUsername;
        companyOwner.userId = targetSaUsername;
        changed = true;
      }
      if (!companyOwner.companyId || String(companyOwner.companyId) !== String(saCompany._id)) {
        companyOwner.companyId = saCompany._id;
        companyOwner.company = saCompany.name;
        changed = true;
      }
      const isHashMatch = companyOwner.password ? await bcrypt.compare(cleanPwd, companyOwner.password) : false;
      if (!isHashMatch) {
        companyOwner.password = ownerPwdHash;
        companyOwner.tokenVersion = Number(companyOwner.tokenVersion || 0) + 1;
        changed = true;
      }
      if (changed) {
        await companyOwner.save();
      }
    }

    const token = signToken({
      userId: companyOwner.userId,
      username: companyOwner.username,
      role: 'owner',
      companyId: companyOwner.companyId,
      tokenVersion: companyOwner.tokenVersion
    });

    return {
      user: {
        _id: companyOwner._id,
        userId: companyOwner.userId,
        username: companyOwner.username,
        name: companyOwner.name,
        email: companyOwner.email || saCompany.email || '',
        emailVerified: Boolean(companyOwner.emailVerified || saCompany.emailVerified),
        role: 'owner',
        companyId: companyOwner.companyId,
        company: companyOwner.company,
        avatar: companyOwner.avatar,
        mustChangePassword: false,
        token
      },
      token,
      requiresEmailVerification: !(companyOwner.emailVerified || saCompany.emailVerified),
      requiresEmailSetup: !(companyOwner.email || saCompany.email),
      authSource: 'company_owner:isolated_sector'
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. QUERY BOTH DATABASES FOR USER ACCOUNT
  // ─────────────────────────────────────────────────────────────────────────────
  if (portalMode === 'superadmin') {
    const err = new Error('Only Super Admin accounts can sign in through the Super Admin Portal.');
    err.statusCode = 403;
    err.code = 'WRONG_PORTAL_SUPERADMIN';
    throw err;
  }

  const escaped = cleanId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const idRegex = new RegExp(`^${escaped}$`, 'i');

  let mongoUserPromise;
  if (portalMode === 'employee') {
    // Employee Portal strictly authenticates by email address
    mongoUserPromise = User.findOne({ email: idRegex }).select('+password');
  } else {
    // Company Portal authenticates by email address:
    // 1) Look up User by email directly
    // 2) If not found and identifier is an email, allow unmigrated Company.email lookup ONLY when the owner User has no email set yet
    // 3) If identifier is not an email, only allow legacy userId/username if neither User nor Company has an email on file
    mongoUserPromise = (async () => {
      if (cleanId.includes('@')) {
        let u = await User.findOne({ email: idRegex }).select('+password');
        if (!u) {
          const comp = await Company.findOne({ email: idRegex }).select('ownerId').lean();
          if (comp?.ownerId) {
            const candidate = await User.findOne({ userId: comp.ownerId }).select('+password');
            if (candidate && !String(candidate.email || '').trim()) {
              u = candidate;
            }
          }
        }
        return u;
      }
      return User.findOne({
        $or: [
          { userId: idRegex },
          { username: idRegex }
        ]
      }).select('+password');
    })();
  }

  let pgUserPromise = Promise.resolve(null);
  if (pgAvailable) {
    const pgSql = (portalMode === 'employee' || cleanId.includes('@'))
      ? `SELECT u.id, u.email, u.phone, u."passwordHash", u."firstName", u."lastName", 
                u."isBlocked", u."extraData", a."appRoleId", r.code as role_code, 
                a."isActive" as app_access_active
         FROM "User" u
         JOIN "UserAppAccess" a ON u.id = a."userId" AND a."appId" = $1
         JOIN "AppRole" r ON a."appRoleId" = r.id
         WHERE LOWER(u.email) = LOWER($2)
            OR (u.email IS NULL AND LOWER(u."extraData"->>'userId') IN (
              SELECT LOWER(owner_id) FROM (SELECT $2::text AS owner_id) t WHERE FALSE
            ))`
      : `SELECT u.id, u.email, u.phone, u."passwordHash", u."firstName", u."lastName", 
                u."isBlocked", u."extraData", a."appRoleId", r.code as role_code, 
                a."isActive" as app_access_active
         FROM "User" u
         JOIN "UserAppAccess" a ON u.id = a."userId" AND a."appId" = $1
         JOIN "AppRole" r ON a."appRoleId" = r.id
         WHERE u."extraData"->>'userId' = $2 
            OR u."extraData"->>'username' = $2`;
    pgUserPromise = (async () => {
      let row = await query(pgSql, [REGEN_APP_ID, cleanId])
        .then(res => res.rows[0] || null)
        .catch(() => null);
      // If logging in with unmigrated Company.email while PG User.email is still null, resolve PG User via owner's userId
      if (!row && portalMode === 'company' && cleanId.includes('@')) {
        const comp = await Company.findOne({ email: idRegex }).select('ownerId').lean();
        if (comp?.ownerId) {
          row = await query(
            `SELECT u.id, u.email, u.phone, u."passwordHash", u."firstName", u."lastName", 
                    u."isBlocked", u."extraData", a."appRoleId", r.code as role_code, 
                    a."isActive" as app_access_active
             FROM "User" u
             JOIN "UserAppAccess" a ON u.id = a."userId" AND a."appId" = $1
             JOIN "AppRole" r ON a."appRoleId" = r.id
             WHERE u.email IS NULL AND LOWER(u."extraData"->>'userId') = LOWER($2)`,
            [REGEN_APP_ID, comp.ownerId]
          ).then(res => res.rows[0] || null).catch(() => null);
        }
      }
      return row;
    })();
  }

  const [mongoUser, pgUser] = await Promise.all([mongoUserPromise, pgUserPromise]);

  // If neither database has this identifier
  if (!mongoUser && !pgUser) {
    const err = new Error('Invalid credentials');
    err.statusCode = 401;
    throw err;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 3. CASE: ACCOUNT FOUND IN BOTH DATABASES
  // ─────────────────────────────────────────────────────────────────────────────
  if (mongoUser && pgUser) {
    // Verify identity correspondence between MongoDB and PostgreSQL
    if (mongoUser.pgUserId && String(mongoUser.pgUserId) !== String(pgUser.id)) {
      const err = new Error('Identity mismatch between MongoDB and PostgreSQL');
      err.statusCode = 403;
      throw err;
    }
    const pgMappedUserId = pgUser.extraData?.userId;
    if (pgMappedUserId && String(pgMappedUserId).toLowerCase() !== String(mongoUser.userId || '').toLowerCase()) {
      const err = new Error('Identity mismatch between MongoDB and PostgreSQL');
      err.statusCode = 403;
      throw err;
    }

    // Check account status across both
    if (mongoUser.status === 'inactive') {
      const err = new Error('Your account is deactivated in MERN');
      err.statusCode = 403;
      throw err;
    }
    if (pgUser.isBlocked) {
      if (mongoUser.role !== 'param') {
        mongoUser.status = 'inactive';
        mongoUser.tokenVersion = Number(mongoUser.tokenVersion || 0) + 1;
        await mongoUser.save();
      }
      const err = new Error('Your account is blocked in PostgreSQL Auth Service');
      err.statusCode = 403;
      throw err;
    }
    if (!pgUser.app_access_active) {
      if (mongoUser.role !== 'param') {
        mongoUser.status = 'inactive';
        mongoUser.tokenVersion = Number(mongoUser.tokenVersion || 0) + 1;
        await mongoUser.save();
      }
      const err = new Error('Your access to ReGen application is revoked in Auth Service');
      err.statusCode = 403;
      throw err;
    }

    // Verify password against Mongo password
    let valid = false;
    if (mongoUser.password) {
      valid = await bcrypt.compare(cleanPwd, mongoUser.password);
    }
    // Also try PG password if Mongo didn't match (in case changed in Auth Service)
    if (!valid && pgUser.passwordHash) {
      valid = await bcrypt.compare(cleanPwd, pgUser.passwordHash);
      if (valid) {
        // Sync new password to MongoDB safely
        mongoUser.password = await bcrypt.hash(cleanPwd, 10);
        await mongoUser.save();
      }
    }

    if (!valid) {
      const err = new Error('Invalid credentials');
      err.statusCode = 401;
      throw err;
    }

    // Enforce strict Company vs Employee portal separation (never trust frontend alone)
    const userRole = String(mongoUser.role || '').trim().toLowerCase();
    if (portalMode === 'company' && !COMPANY_PORTAL_ROLES.has(userRole)) {
      const err = new Error('Employee accounts must sign in through the Employee Portal.');
      err.statusCode = 403;
      err.code = 'WRONG_PORTAL_EMPLOYEE';
      throw err;
    }
    if (portalMode === 'employee' && !EMPLOYEE_PORTAL_ROLES.has(userRole)) {
      const err = new Error('Company accounts must sign in through the Company Portal.');
      err.statusCode = 403;
      err.code = 'WRONG_PORTAL_COMPANY';
      throw err;
    }
    if (portalMode === 'company') {
      const ownerEmail = String(mongoUser.email || '').trim();
      const compDoc = mongoUser.companyId
        ? await Company.findById(mongoUser.companyId).select('email').lean()
        : null;
      const compEmail = String(compDoc?.email || '').trim();
      const knownEmail = ownerEmail || compEmail;
      if (knownEmail && cleanId.toLowerCase() !== knownEmail.toLowerCase()) {
        const err = new Error('Please sign in using your company email address.');
        err.statusCode = 401;
        throw err;
      }
    }

    // Check email verification / setup status for existing accounts
    let compEmailVerified = Boolean(mongoUser.emailVerified);
    let effectiveEmail = mongoUser.email || '';
    if (COMPANY_PORTAL_ROLES.has(userRole) && mongoUser.companyId) {
      const comp = await Company.findById(mongoUser.companyId).select('email emailVerified').lean();
      if (comp) {
        if (!effectiveEmail && comp.email) effectiveEmail = comp.email;
        if (comp.emailVerified) compEmailVerified = true;
      }
    }

    // Passwords match and active in both
    const token = signToken(mongoUser);
    return {
      user: mongoUser,
      token,
      requiresEmailVerification: !compEmailVerified,
      requiresEmailSetup: !effectiveEmail,
      accountEmail: effectiveEmail,
      authSource: 'dual:synchronized'
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 4. CASE: ACCOUNT FOUND IN MONGODB ONLY
  //
  // Strictly reject BOTH normal employees AND Company Owners if their matching
  // identity is missing from PostgreSQL or PostgreSQL is unavailable.
  // ─────────────────────────────────────────────────────────────────────────────
  if (mongoUser && !pgUser) {
    if (mongoUser.status === 'inactive') {
      const err = new Error('Your account is deactivated');
      err.statusCode = 403;
      throw err;
    }

    if (!pgAvailable) {
      const err = new Error('Authentication service (PostgreSQL) is currently unavailable');
      err.statusCode = 503;
      throw err;
    }

    console.warn(`[AUTH-INTEGRATION] Rejected MongoDB-only login (missing from PostgreSQL Auth Service): identifier="${cleanId}", role="${mongoUser.role}"`);
    const err = new Error('Account not authorized in PostgreSQL Auth Service or ReGen access is missing');
    err.statusCode = 403;
    throw err;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // 5. CASE: ACCOUNT FOUND IN POSTGRESQL ONLY (not in MongoDB regen_db)
  //
  // Strictly reject: never auto-provision or recreate a MongoDB user during login.
  // ─────────────────────────────────────────────────────────────────────────────
  if (!mongoUser && pgUser) {
    console.warn(`[AUTH-INTEGRATION] Rejected PostgreSQL-only login (missing from MongoDB regen_db): identifier="${cleanId}"`);
    const err = new Error('Account not found in ReGen database. Please contact your administrator.');
    err.statusCode = 401;
    throw err;
  }

  const err = new Error('Invalid credentials');
  err.statusCode = 401;
  throw err;
}
