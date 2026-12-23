// ReGen Backend Server Entry Point
import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import http from 'http';
import { TOTP } from 'otpauth';
import rateLimit from 'express-rate-limit';
import { initSocketIO, emitToCompany } from './socket.js';

import userRoutes from './routes/users.js';
import taskRoutes from './routes/tasks.js';
import attendanceRoutes from './routes/attendance.js';
import companyRoutes from './routes/company.js';
import leavesRoutes from './routes/leaves.js';
import notificationRoutes from './routes/notifications.js';
import messageRoutes from './routes/messages.js';
import dmRoutes from './routes/dm.js';
import meetingNoteRoutes from './routes/meetingNotes.js';
import scrumRoutes from './routes/scrum.js';
import holidayRoutes from './routes/holidays.js';
import payrollRoutes from './routes/payroll.js';
import policyRoutes from './routes/policyRoutes.js';
import projectRoutes from './routes/projects.js';
import salesRoutes from './routes/sales.js';
import subscriptionRoutes from './routes/subscription.js';
import superAdminSubscriptionRoutes from './routes/superAdminSubscription.js';
import { razorpayWebhookHandler } from './controllers/subscriptionController.js';
import { requireActiveSubscription } from './middleware/subscriptionAuth.js';
import { requirePolicyCompliance } from './middleware/policyAuth.js';
import wfhRoutes from './routes/wfh.js';
import { runSubscriptionExpiryJob } from './services/subscriptionExpiryJob.js';
import supportRoutes from './routes/support.js';
import { runBirthdayReminderJob } from './controllers/notificationController.js';
import { finalizeDayEndAttendance } from './controllers/attendanceController.js';
import { runDailyPayrollProcessing } from './controllers/payrollController.js';
import SystemSetting from './models/SystemSetting.js';
import { maintenanceCheck } from './middleware/maintenanceCheck.js';
import { globalInputValidator } from './middleware/inputValidation.js';
import { isPort3004Reachable } from './utils/portCheck.js';
import {
  createAndSendOtp,
  verifyOtp as verifyEmailOtp,
  consumeVerificationToken,
  normalizeEmail,
  isValidEmail,
} from './utils/otpService.js';
import { verifyGstinLive } from './utils/gstService.js';
import { signToken, verifyToken } from './middleware/authJwt.js';
import { companyScope } from './middleware/companyScope.js';
import User from './models/User.js';
import Company from './models/Company.js';
import Task from './models/Task.js';
import { isTaskExpired } from './controllers/taskController.js';
import { authenticateUser } from './auth-integration/dualAuthService.js';
import { closePgPool } from './auth-integration/pgClient.js';
import { isPgConnected } from './auth-integration/pgClient.js';
import { syncMongoUserToPg } from './auth-integration/pgSyncService.js';
import { startDeletionSyncWorker } from './auth-integration/pgDeletionSyncService.js';
import { initializeFcmStartup } from './utils/fcmPush.js';
import { exec } from 'child_process';
import { promisify } from 'util';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '.env') });

const fcmBoot = initializeFcmStartup();
if (fcmBoot.configured) {
  console.log(`[FCM] Ready (project=${fcmBoot.projectId}, source=${fcmBoot.source})`);
} else {
  console.log(`[FCM] Push disabled (${fcmBoot.error || 'not configured'})`);
}

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 5006;
const DEFAULT_PASSWORD = (process.env.DEFAULT_PASSWORD || '').trim();
const SUPER_ADMIN_USERNAME = process.env.SUPER_ADMIN_USERNAME || 'Vyshwa';

async function hasSuperAdminAccess(user) {
  if (!user) return false;
  if (String(user.role || '').toLowerCase() === 'param') return true;
  const uid = String(user.userId || '').trim();
  const uname = String(user.username || '').trim();
  if (!uid && !uname) return false;
  try {
    const { default: SuperAdmin } = await import('./models/SuperAdmin.js');
    const exists = await SuperAdmin.exists({
      $or: [
        ...(uid ? [{ adminId: uid }, { username: uid }] : []),
        ...(uname ? [{ adminId: uname }, { username: uname }] : []),
      ],
      status: { $ne: 'inactive' },
    });
    return Boolean(exists);
  } catch {
    return false;
  }
}

// === In-Memory System Log Buffer ===
const MAX_LOG_ENTRIES = 500;
const systemLogs = [];

export function pushLog(level, message, meta = '') {
  const now = new Date();
  const time = now.toLocaleTimeString('en-GB', { hour12: false });
  const entry = {
    ts: now.toISOString(),
    time,
    level: level.toUpperCase(),
    message,
    meta,
  };
  systemLogs.unshift(entry); // newest first
  if (systemLogs.length > MAX_LOG_ENTRIES) systemLogs.length = MAX_LOG_ENTRIES;
}

// Seed startup log
pushLog('INFO', 'Server process started', `Port ${process.env.PORT || 5006}`);

const ALLOWED_ORIGINS = [
  process.env.FRONTEND_BASE_URL || 'https://regen.krishub.in',
  'https://regen.krishub.in',
  'http://regen.krishub.in',
  'http://103.186.230.7',
  'https://103.186.230.7',
];
const LAN_OR_PUBLIC_ORIGIN_REGEX =
  /^https?:\/\/(([a-z0-9-]+\.)*krishub\.in|103\.186\.230\.7|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+|localhost|127\.0\.0\.1)(:\d+)?$/i;

app.use(cors({
  origin: (origin, cb) => {
    // Allow native/server-to-server requests (no Origin) and verified local LAN / public origins
    if (!origin || ALLOWED_ORIGINS.includes(origin) || LAN_OR_PUBLIC_ORIGIN_REGEX.test(origin)) {
      return cb(null, true);
    }
    cb(null, false);
  },
  credentials: true,
}));
// Razorpay webhook must receive raw JSON body before express.json() for HMAC verification
app.post(
  '/api/subscription/webhook/razorpay',
  express.raw({ type: 'application/json' }),
  razorpayWebhookHandler
);

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(globalInputValidator);

// Setup attachment directory & profiles directory
const assetsDir = path.resolve(__dirname, '..', 'assets');
const profilesDir = path.resolve(assetsDir, 'profiles');
if (!fs.existsSync(assetsDir)) {
  fs.mkdirSync(assetsDir, { recursive: true });
}
if (!fs.existsSync(profilesDir)) {
  fs.mkdirSync(profilesDir, { recursive: true });
}

// Setup uploads directory with safety check against corrupted files
const uploadsDir = path.resolve(__dirname, '..', 'uploads');
try {
  if (fs.existsSync(uploadsDir) && !fs.statSync(uploadsDir).isDirectory()) {
    fs.unlinkSync(uploadsDir);
  }
} catch (e) {}
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

app.use(
  '/assets',
  (req, res, next) => {
    if (/^\/proj-/i.test(req.path)) {
      return res.status(401).json({ message: 'Authentication required' });
    }
    return next();
  },
  express.static(assetsDir)
);
app.use('/profiles', express.static(profilesDir));
app.use('/uploads/assets/profiles', express.static(profilesDir));
app.use('/uploads/profiles', express.static(profilesDir));
app.use('/uploads', express.static(uploadsDir));
app.use('/uploads', express.static(profilesDir));
app.get(/^\/avatar-[^/]+\.(jpg|jpeg|png|gif|webp)$/i, (req, res) => {
  const fileName = path.basename(req.path);
  const profilePath = path.join(profilesDir, fileName);
  if (fs.existsSync(profilePath)) return res.sendFile(profilePath);
  const filePath = path.join(uploadsDir, fileName);
  if (fs.existsSync(filePath)) return res.sendFile(filePath);
  return res.status(404).end();
});

// Configure multer for avatar & company logo uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, profilesDir);
  },
  filename: (req, file, cb) => {
    const id = req.body.userId || req.params.userId || req.params.companyId || req.body.companyId || Date.now();
    const ext = path.extname(file.originalname) || '.png';
    const isLogo = req.path?.includes('logo') || req.baseUrl?.includes('logo') || file.fieldname === 'logo';
    const prefix = isLogo ? 'logo' : 'avatar';
    cb(null, `${prefix}-${id}-${Date.now()}${ext}`);
  }
});
const upload = multer({ 
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req, file, cb) => {
    const allowedTypes = /jpeg|jpg|png|gif|webp/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    if (mimetype && extname) {
      return cb(null, true);
    }
    cb(new Error('Only image files are allowed'));
  }
});

// Seed Super Admin & Company Owner into separate sectors
async function seedSuperAdmin() {
  try {
    const targetUsername = (process.env.SUPER_ADMIN_USERNAME || 'Vyshwa').trim();
    const targetEmail = (process.env.SUPER_ADMIN_EMAIL || 'admin@krishub.in').trim().toLowerCase();
    const targetPassword = (process.env.SUPER_ADMIN_PASSWORD || '').trim();
    const pwdHash = targetPassword ? await bcrypt.hash(targetPassword, 10) : null;

    // 1. Ensure Super Admin's inbuild company exists
    let saCompany = await Company.findOne({ ownerId: targetUsername });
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
        ownerId: targetUsername,
        ownerName: targetUsername,
        status: 'active',
        companyPolicies: []
      });
      pushLog('INFO', `Super Admin inbuild company created: ${saCompany._id}`);
    } else {
      if (saCompany.ownerId !== targetUsername || saCompany.ownerName !== targetUsername) {
        saCompany.ownerId = targetUsername;
        saCompany.ownerName = targetUsername;
        await saCompany.save();
      }
    }

    // 2. SECTOR 1: Super Admin (Isolated in SuperAdmin collection)
    const { default: SuperAdmin } = await import('./models/SuperAdmin.js');
    let superAdmin = await SuperAdmin.findOne({
      $or: [{ username: targetUsername }, { adminId: targetUsername }]
    }).select('+password');

    if (!superAdmin) {
      if (!pwdHash) {
        pushLog('WARN', 'SUPER_ADMIN_PASSWORD not set in environment; skipping SuperAdmin seed creation.');
      } else {
        superAdmin = await SuperAdmin.create({
          adminId: targetUsername,
          username: targetUsername,
          password: pwdHash,
          name: targetUsername,
          role: 'param',
          email: targetEmail,
          phone: '9092024444',
          avatar: '/assets/profiles/avatar-Vyshwa-1792750287056.png',
          status: 'active'
        });
        pushLog('INFO', `Super Admin sector created with email: ${targetEmail}`);
      }
    } else {
      let changed = false;
      if (superAdmin.username !== targetUsername || superAdmin.adminId !== targetUsername) {
        superAdmin.username = targetUsername;
        superAdmin.adminId = targetUsername;
        changed = true;
      }
      if (!superAdmin.email || superAdmin.email.toLowerCase() === 'info@krishub.in') {
        superAdmin.email = targetEmail;
        changed = true;
      }
      if (targetPassword && pwdHash) {
        const isMatch = superAdmin.password ? await bcrypt.compare(targetPassword, superAdmin.password) : false;
        if (!isMatch) {
          superAdmin.password = pwdHash;
          superAdmin.tokenVersion = Number(superAdmin.tokenVersion || 0) + 1;
          changed = true;
        }
      }
      if (changed) {
        await superAdmin.save();
        pushLog('INFO', `Super Admin sector synchronized from .env for "${targetEmail}"`);
      }
    }

    // 3. SECTOR 2: Company Owner (Isolated in User collection with role: 'owner')
    let companyOwner = await User.findOne({
      $or: [
        { userId: targetUsername },
        { username: targetUsername, role: 'owner' },
        { companyId: saCompany._id, role: 'owner' }
      ]
    }).select('+password');

    let ownerChanged = false;
    if (!companyOwner) {
      companyOwner = await User.create({
        userId: targetUsername,
        username: targetUsername,
        password: pwdHash,
        mustChangePassword: false,
        name: targetUsername,
        role: 'owner',
        company: saCompany.name,
        companyId: saCompany._id,
        status: 'active',
        joiningDate: new Date().toISOString().slice(0, 10)
      });
      ownerChanged = true;
      pushLog('INFO', `Company Owner account created for "${targetUsername}" in company "${saCompany.name}"`);
    } else {
      let changed = false;
      if (companyOwner.role !== 'owner') {
        companyOwner.role = 'owner';
        changed = true;
      }
      if (companyOwner.username !== targetUsername || companyOwner.userId !== targetUsername) {
        companyOwner.username = targetUsername;
        companyOwner.userId = targetUsername;
        changed = true;
      }
      if (!companyOwner.companyId || String(companyOwner.companyId) !== String(saCompany._id)) {
        companyOwner.companyId = saCompany._id;
        companyOwner.company = saCompany.name;
        changed = true;
      }
      const isMatch = companyOwner.password ? await bcrypt.compare(targetPassword, companyOwner.password) : false;
      if (!isMatch) {
        companyOwner.password = pwdHash;
        companyOwner.tokenVersion = Number(companyOwner.tokenVersion || 0) + 1;
        changed = true;
      }
      if (changed) {
        await companyOwner.save();
        ownerChanged = true;
        pushLog('INFO', `Company Owner account synchronized from .env for "${targetUsername}"`);
      }
    }

    if (companyOwner && (ownerChanged || !companyOwner.syncedWithPg || !companyOwner.pgUserId)) {
      await syncMongoUserToPg(companyOwner, targetPassword || null).catch((err) => {
        pushLog('WARN', 'Company Owner PG sync notice', err.message);
      });
    }

    // 4. Clean up any stray param records from User collection
    const cleaned = await User.deleteMany({ role: 'param' });
    if (cleaned.deletedCount > 0) {
      pushLog('WARN', `Removed ${cleaned.deletedCount} legacy param accounts from User collection`);
    }

    // 5. Also synchronize PostgreSQL AuthServiceAdmin if connected
    try {
      const { isPgConnected, query } = await import('./auth-integration/pgClient.js');
      if (await isPgConnected()) {
        await query(
          'UPDATE "AuthServiceAdmin" SET "passwordHash" = $1, "fullName" = $2, "updatedAt" = NOW() WHERE LOWER("fullName") = LOWER($2) OR LOWER("fullName") = \'vyshwa\'',
          [pwdHash, targetUsername]
        );
      }
    } catch {}

    pushLog('INFO', 'Super Admin and Company Owner sector check complete');
  } catch (e) {
    console.error('seedSuperAdmin failed:', e.message);
    pushLog('ERROR', 'seedSuperAdmin failed', e.message);
  }
}

async function seedMaintenanceMode() {
  try {
    const existing = await SystemSetting.findOne({ key: 'maintenance_mode' });
    if (!existing) {
      await SystemSetting.create({ key: 'maintenance_mode', value: false });
    }
  } catch (e) {
    console.error('seedMaintenanceMode failed:', e.message);
    pushLog('ERROR', 'seedMaintenanceMode failed', e.message);
  }
}

let dbInitDone = false;
async function runDbInit() {
  if (dbInitDone) return;
  dbInitDone = true;

  pushLog('INFO', 'MongoDB connection ready, executing startup tasks');
  await seedSuperAdmin();
  await seedMaintenanceMode();

  // Startup initialization complete

  try {
    await runBirthdayReminderJob();
    pushLog('CRON', 'Birthday reminder job initialized');
  } catch {
    // no-op
  }

  try {
    await runSubscriptionExpiryJob();
    pushLog('CRON', 'Subscription expiry reminder job initialized');
  } catch {
    // no-op
  }

  const scheduleDaily = () => {
    const now = new Date();
    const next = new Date(now);
    next.setDate(now.getDate() + 1);
    next.setHours(0, 5, 0, 0);
    const delay = Math.max(0, next.getTime() - now.getTime());
    setTimeout(async () => {
      try {
        await runBirthdayReminderJob();
        pushLog('CRON', 'Daily birthday reminder job executed');
      } catch {
        // no-op
      }
      try {
        await runSubscriptionExpiryJob();
        pushLog('CRON', 'Daily subscription expiry reminder job executed');
      } catch {
        // no-op
      }
      scheduleDaily();
    }, delay);
  };

  scheduleDaily();

  // Run day-end unapproved absence finalization on startup (for yesterday/past-cutoff today) & every 15m
  const runDayEndFinalization = async () => {
    try {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const pad2 = (n) => String(n).padStart(2, '0');
      const yStr = `${yesterday.getFullYear()}-${pad2(yesterday.getMonth() + 1)}-${pad2(yesterday.getDate())}`;
      await finalizeDayEndAttendance({ targetDate: yStr });
      await finalizeDayEndAttendance();
      await runDailyPayrollProcessing({ targetDate: yStr });
      await runDailyPayrollProcessing();
    } catch {
      // no-op
    }
  };
  runDayEndFinalization();
  setInterval(runDayEndFinalization, 15 * 60 * 1000);

  isPgConnected().then(connected => {
    if (connected) {
      pushLog('INFO', 'PostgreSQL Auth Service connection established');
      console.log('PostgreSQL Auth Service (auth_service) connected successfully');
    } else {
      pushLog('WARN', 'PostgreSQL Auth Service not reachable at startup');
      console.warn('PostgreSQL Auth Service connection warning: service not reachable');
    }
    // Start background PostgreSQL user deletion & reconciliation worker
    startDeletionSyncWorker();
  }).catch(() => {});
}

// Database Connection
mongoose.connect(process.env.MONGODB_URI)
  .then(async () => {
    console.log('Connected to MongoDB');
    pushLog('INFO', 'Database connection established', `URI: ${process.env.MONGODB_URI?.replace(/\/\/.*@/, '//***@')}`);
    await runDbInit();
  })
  .catch((err) => {
    console.error('MongoDB connection error:', err);
    pushLog('ERROR', 'Database connection failed', err.message);
  });

if (mongoose.connection.readyState === 1) {
  runDbInit();
} else {
  mongoose.connection.once('open', runDbInit);
}

// Routes
app.get('/', async (req, res) => {
  const is3004Up = await isPort3004Reachable().catch(() => false);
  const maint = await isMaintenanceMode().catch(() => false);
  if (!is3004Up || maint) {
    return res.status(503).send(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Server Under Maintenance</title>
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <style>
            body { margin: 0; background: #111111; color: #ffffff; display: flex; align-items: center; justify-content: center; height: 100vh; font-family: system-ui, -apple-system, sans-serif; text-align: center; }
            h1 { font-size: 2.5rem; font-weight: 800; margin: 0 0 1rem 0; color: #ffffff; }
            p { font-size: 1.125rem; color: #ffffff; opacity: 0.9; margin: 0; }
          </style>
        </head>
        <body>
          <div>
            <h1>Server Under Maintenance</h1>
            <p>Our services are currently undergoing maintenance. Please check back shortly.</p>
          </div>
        </body>
      </html>
    `);
  }
  res.send('ReGen Backend Running');
});

let _maintenanceCache = { value: false, ts: 0 };
const isMaintenanceMode = async (force = false) => {
  const is3004Up = await isPort3004Reachable(force);
  if (!is3004Up) return true;
  if (!force && (Date.now() - _maintenanceCache.ts < 2000)) return _maintenanceCache.value;
  const setting = await SystemSetting.findOne({ key: 'maintenance_mode' });
  _maintenanceCache = { value: setting?.value === true, ts: Date.now() };
  return _maintenanceCache.value;
};

// Monitor port 3004 reachability regularly
setInterval(() => {
  isPort3004Reachable(true).catch(() => {});
}, 1500);

// Auto-check and expire incomplete tasks every 3 seconds
setInterval(async () => {
  try {
    const activeTasks = await Task.find({
      status: { $nin: ['done', 'completed', 'not_completed', 'notCompleted'] }
    });
    for (const t of activeTasks) {
      if (isTaskExpired(t)) {
        await Task.updateOne({ _id: t._id }, { status: 'not_completed' });
        emitToCompany('task:change', t.companyId, { action: 'expired', id: t.id });
      }
    }
  } catch (err) {
    // ignore
  }
}, 3000);

// Maintenance status check endpoint (bypasses auth and maintenance check)
app.get('/api/system/maintenance', async (req, res) => {
  try {
    const isAuthUp = await isPort3004Reachable(false);
    if (!isAuthUp) {
      return res.status(503).json({
        maintenance: true,
        portDown: true,
        authServerDown: true,
        authPort: Number(process.env.AUTH_PORT || 3004),
        message: 'Local Authentication Server is not running or reachable. Start the local authentication server on port 3004.',
      });
    }
    const status = await isMaintenanceMode(false);
    if (status) {
      return res.status(503).json({ maintenance: true, message: 'Server Under Maintenance' });
    }
    res.json({ maintenance: false });
  } catch (e) {
    res.status(503).json({ maintenance: true, message: 'Server Under Maintenance', error: e.message });
  }
});

// Maintenance Mode Middleware — applied BEFORE all API operations (blocks with HTTP 503 if maintenance active)
app.use((req, res, next) => {
  const bypass = [
    '/api/health',
    '/api/system/maintenance'
  ];
  if (bypass.some(p => req.path.startsWith(p))) return next();
  maintenanceCheck(req, res, next);
});

// Rate limiter for auth endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,  // 15 minutes
  max: process.env.NODE_ENV === 'production' ? 10 : 200, // 200 in dev
  message: { message: 'Too many attempts. Please try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
  try {
    const identifier = String(req.body?.identifier || '').trim();
    const password = String(req.body?.password || '');
    const portal = req.body?.portal || req.headers['x-portal-view'] || (req.headers.referer?.includes('/superadmin') ? 'superadmin' : 'company');
    if (!identifier || !password) {
      return res.status(400).json({ message: 'Identifier and password are required' });
    }

    // Maintenance Mode Check
    const maintenance = await isMaintenanceMode();

    // Authenticate across PostgreSQL (Auth Service) and MongoDB securely with isolated sector resolution
    const authResult = await authenticateUser({
      identifier,
      password,
      ipAddress: req.ip,
      deviceName: req.headers['user-agent'],
      portal
    });

    const user = authResult.user;

    // Maintenance check: only Super Admin (param) can login during maintenance
    if (maintenance && user.role !== 'param') {
      return res.status(503).json({ message: 'Maintenance Process Ongoing. Only Super Admin can login currently.' });
    }

    // Check if user is suspended
    if (user.role !== 'param' && user.status === 'inactive') {
      return res.status(403).json({ message: 'Your account has been suspended by the Super Admin. Please contact system administrator.', code: 'USER_SUSPENDED' });
    }

    // Resolve companyId if missing (for owner users)
    if (!user.companyId && user.role === 'owner') {
      const comp = await Company.findOne({ ownerId: user.userId });
      if (comp) {
        user.companyId = comp._id;
        await User.updateOne({ userId: user.userId }, { companyId: comp._id });
      }
    }

    // Check if user's company is blocked (skip for SuperAdmin/param)
    if (user.role !== 'param' && user.companyId) {
      const company = await Company.findById(user.companyId).lean();
      if (company && company.status === 'blocked') {
        return res.status(403).json({ message: 'Your company has been blocked. Please contact system admin (ReGen) for assistance.', code: 'COMPANY_BLOCKED' });
      }
    }

    // Update lastLogin and lastActive timestamps in the appropriate sector
    const loginNow = new Date();
    if (user.role === 'param') {
      const { default: SuperAdmin } = await import('./models/SuperAdmin.js');
      await SuperAdmin.updateOne({ _id: user._id }, { $set: { lastLogin: loginNow, lastActive: loginNow } });
    } else {
      await User.updateOne({ _id: user._id }, { $set: { lastLogin: loginNow, lastActive: loginNow } });
    }

    pushLog('AUTH', `User logged in: ${user.username}`, `role=${user.role}, portal=${portal}, source=${authResult.authSource}`);

    const token = authResult.token || signToken(user);
    const canSwitchToSuperAdmin = await hasSuperAdminAccess(user);
    res.status(200).json({
      _id: user._id,
      userId: user.userId,
      username: user.username,
      name: user.name,
      email: user.email || authResult.accountEmail || '',
      emailVerified: Boolean(user.emailVerified || !authResult.requiresEmailVerification),
      role: user.role,
      canSwitchToSuperAdmin,
      companyId: user.companyId,
      company: user.company,
      avatar: user.avatar,
      mustChangePassword: user.mustChangePassword || false,
      requiresEmailVerification: Boolean(authResult.requiresEmailVerification),
      requiresEmailSetup: Boolean(authResult.requiresEmailSetup),
      navSlots: user.navSlots || [],
      token,
      authSource: authResult.authSource
    });
  } catch (e) {
    if (e.statusCode) {
      return res.status(e.statusCode).json({ message: e.message, code: e.code });
    }
    pushLog('WARN', 'Login error:', e.message);
    res.status(500).json({ message: e.message });
  }
});

app.post('/api/auth/change-password', authLimiter, async (req, res) => {
  try {
    const identifier = String(req.body?.identifier || '').trim();
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    if (!identifier || !currentPassword || !newPassword) {
      return res.status(400).json({ message: 'Identifier, currentPassword and newPassword are required' });
    }
    if (newPassword.length < 4) {
      return res.status(400).json({ message: 'Password must be at least 4 characters' });
    }

    const user = await User.findOne({ $or: [{ userId: identifier }, { username: identifier }] }).select('+password');
    if (!user) return res.status(404).json({ message: 'User not found' });

    const stored = user.password ? String(user.password) : '';
    if (!stored.startsWith('$2')) {
      return res.status(403).json({
        message: 'Legacy password format requires a password reset. Please use Forgot Password (OTP) or contact your administrator.',
      });
    }
    const ok = await bcrypt.compare(currentPassword, stored);
    if (!ok) return res.status(401).json({ message: 'Invalid current password' });

    user.password = await bcrypt.hash(newPassword, 10);
    user.mustChangePassword = Boolean(DEFAULT_PASSWORD && newPassword === DEFAULT_PASSWORD);
    user.tokenVersion = Number(user.tokenVersion || 0) + 1;
    user.resetTokenHash = undefined;
    user.resetTokenExpiresAt = undefined;
    await user.save();

    // Synchronize new password to PostgreSQL Auth Service
    await syncMongoUserToPg(user, newPassword).catch(err => {
      console.warn('[AUTH-INTEGRATION] PG sync on password change failed:', err.message);
    });

    res.status(200).json({
      message: 'Password changed successfully',
      token: signToken(user),
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Admin resets a user's password directly (no admin password prompt needed)
app.post('/api/auth/admin-reset-password', verifyToken, async (req, res) => {
  try {
    const adminId = String(req.user?.userId || '').trim();
    const targetIdentifier = String(req.body?.targetIdentifier || '').trim();
    const newPassword = String(req.body?.newPassword || '').trim() || DEFAULT_PASSWORD;

    if (!adminId || !targetIdentifier) {
      return res.status(400).json({ message: 'Admin header and targetIdentifier are required' });
    }
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ message: 'A new password of at least 6 characters is required' });
    }

    const admin = await User.findOne({ $or: [{ userId: adminId }, { username: adminId }] });
    if (!admin || !['admin', 'owner', 'param'].includes(String(admin.role))) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const target = await User.findOne({ $or: [{ userId: targetIdentifier }, { username: targetIdentifier }] }).select('+password');
    if (!target) return res.status(404).json({ message: 'Target user not found' });

    // Company isolation: non-param admins can only reset users in their own company
    if (admin.role !== 'param') {
      const adminCid = admin.companyId ? admin.companyId.toString() : null;
      const targetCid = target.companyId ? target.companyId.toString() : null;
      if (!adminCid || !targetCid || adminCid !== targetCid) {
        return res.status(403).json({ message: 'Cannot reset password for users in another company' });
      }
    }

    target.password = await bcrypt.hash(newPassword, 10);
    target.mustChangePassword = Boolean(DEFAULT_PASSWORD && newPassword === DEFAULT_PASSWORD);
    target.tokenVersion = Number(target.tokenVersion || 0) + 1;
    target.resetTokenHash = undefined;
    target.resetTokenExpiresAt = undefined;
    await target.save();

    // Synchronize new password to PostgreSQL Auth Service
    syncMongoUserToPg(target, newPassword).catch(err => {
      console.warn('[AUTH-INTEGRATION] PG sync on admin password reset failed:', err.message);
    });

    res.status(200).json({ message: 'Password reset successfully' });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

app.post('/api/auth/reset-link', authLimiter, async (req, res) => {
  try {
    const adminIdentifier = String(req.body?.adminIdentifier || '').trim();
    const adminPassword = String(req.body?.adminPassword || '');
    const targetIdentifier = String(req.body?.targetIdentifier || '').trim();
    if (!adminIdentifier || !adminPassword || !targetIdentifier) {
      return res.status(400).json({ message: 'adminIdentifier, adminPassword and targetIdentifier are required' });
    }

    const admin = await User.findOne({ $or: [{ userId: adminIdentifier }, { username: adminIdentifier }] }).select('+password');
    if (!admin) return res.status(401).json({ message: 'Invalid admin credentials' });

    const adminStored = admin.password ? String(admin.password) : '';
    if (!adminStored.startsWith('$2')) {
      return res.status(403).json({
        message: 'Legacy admin password format requires a password reset before generating reset links.',
      });
    }
    const adminOk = await bcrypt.compare(adminPassword, adminStored);
    if (!adminOk) return res.status(401).json({ message: 'Invalid admin credentials' });
    if (!['admin', 'owner', 'param'].includes(String(admin.role))) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const target = await User.findOne({ $or: [{ userId: targetIdentifier }, { username: targetIdentifier }] }).select('+resetTokenHash');
    if (!target) return res.status(404).json({ message: 'Target user not found' });

    // Company isolation: non-param admins can only generate reset links for their own company's users
    if (admin.role !== 'param') {
      const adminCid = admin.companyId ? admin.companyId.toString() : null;
      const targetCid = target.companyId ? target.companyId.toString() : null;
      if (!adminCid || !targetCid || adminCid !== targetCid) {
        return res.status(403).json({ message: 'Cannot reset password for users in another company' });
      }
    }

    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    target.resetTokenHash = tokenHash;
    target.resetTokenExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await target.save();

    const base = process.env.FRONTEND_BASE_URL || `https://regen.krishub.in`;
    const link = `${base}/?resetToken=${token}`;
    res.status(200).json({ link, expiresInMinutes: 60 });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

app.post('/api/auth/reset-password', authLimiter, async (req, res) => {
  try {
    const token = String(req.body?.token || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    if (!token || !newPassword) {
      return res.status(400).json({ message: 'token and newPassword are required' });
    }
    if (newPassword.length < 4) {
      return res.status(400).json({ message: 'Password must be at least 4 characters' });
    }

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const user = await User.findOne({
      resetTokenHash: tokenHash,
      resetTokenExpiresAt: { $gt: new Date() }
    }).select('+resetTokenHash +password');
    if (!user) return res.status(400).json({ message: 'Invalid or expired reset token' });

    user.password = await bcrypt.hash(newPassword, 10);
    user.mustChangePassword = Boolean(DEFAULT_PASSWORD && newPassword === DEFAULT_PASSWORD);
    user.tokenVersion = Number(user.tokenVersion || 0) + 1;
    user.resetTokenHash = undefined;
    user.resetTokenExpiresAt = undefined;
    await user.save();

    await syncMongoUserToPg(user, newPassword).catch((err) => {
      console.error('[AUTH] reset-password PG sync warning:', err?.message || err);
    });

    res.status(200).json({ message: 'Password reset successfully', userId: user.userId });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ─── Public Email OTP, GST Verification, Company Registration & Password Recovery ───
const COMPANY_PORTAL_ROLES = ['owner', 'admin'];
const EMPLOYEE_PORTAL_ROLES = ['staff', 'intern', 'freelancer', 'employee'];

app.post('/api/auth/verify-gst', authLimiter, async (req, res) => {
  try {
    const gstNumber = String(req.body?.gstNumber || req.body?.gst || '').trim();
    if (!gstNumber) {
      return res.status(400).json({ message: 'GST number is required for verification' });
    }
    const result = await verifyGstinLive(gstNumber);
    res.status(200).json(result);
  } catch (e) {
    res.status(e.statusCode || 500).json({ message: e.message, code: e.code });
  }
});

app.post('/api/auth/send-otp', authLimiter, async (req, res) => {
  try {
    const cleanEmail = normalizeEmail(req.body?.email);
    const purpose = String(req.body?.purpose || 'company_register').trim();
    const allowedPurposes = ['company_register', 'company_verify', 'employee_verify'];
    if (!allowedPurposes.includes(purpose)) {
      return res.status(400).json({ message: 'Invalid OTP purpose' });
    }
    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({ message: 'Please enter a valid email address' });
    }

    const escaped = cleanEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const emailRegex = new RegExp(`^${escaped}$`, 'i');

    if (purpose === 'company_register') {
      const [existingUser, existingCompany] = await Promise.all([
        User.findOne({ $or: [{ email: emailRegex }, { username: emailRegex }, { userId: emailRegex }] }).lean(),
        Company.findOne({ email: emailRegex }).lean(),
      ]);
      if (existingUser || existingCompany) {
        return res.status(409).json({ message: 'An account or company with this email already exists. Please sign in instead.' });
      }
    }

    const result = await createAndSendOtp({
      email: cleanEmail,
      purpose,
      recipientName: String(req.body?.companyName || req.body?.name || '').trim(),
    });
    res.status(200).json({ ...result, email: cleanEmail, purpose });
  } catch (e) {
    res.status(e.statusCode || 500).json({ message: e.message, retryAfterSeconds: e.retryAfterSeconds });
  }
});

app.post('/api/auth/verify-otp', authLimiter, async (req, res) => {
  try {
    const cleanEmail = normalizeEmail(req.body?.email);
    const purpose = String(req.body?.purpose || 'company_register').trim();
    const otp = String(req.body?.otp || '').trim();
    const allowedPurposes = ['company_register', 'company_verify', 'employee_verify'];
    if (!allowedPurposes.includes(purpose)) {
      return res.status(400).json({ message: 'Invalid OTP purpose' });
    }
    const result = await verifyEmailOtp({ email: cleanEmail, purpose, otp });
    res.status(200).json(result);
  } catch (e) {
    res.status(e.statusCode || 500).json({ message: e.message });
  }
});

app.post('/api/auth/register-company', authLimiter, async (req, res) => {
  try {
    const companyName = String(req.body?.companyName || req.body?.name || '').trim();
    const address = String(req.body?.address || '').trim();
    const mobile = String(req.body?.mobile || req.body?.phoneNumber || '').trim();
    const cleanEmail = normalizeEmail(req.body?.email);
    const verificationToken = String(req.body?.verificationToken || '').trim();
    const gstNumber = String(req.body?.gstNumber || req.body?.gst || '').trim();
    const password = String(req.body?.password || '');
    const confirmPassword = String(req.body?.confirmPassword || '');

    if (!companyName || !address || !mobile || !cleanEmail || !verificationToken || !password) {
      return res.status(400).json({ message: 'Company name, address, mobile number, verified email, and password are required' });
    }
    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({ message: 'Valid company email address is required' });
    }
    if (!/^[0-9+\-\s()]{7,18}$/.test(mobile)) {
      return res.status(400).json({ message: 'Please enter a valid mobile number' });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }
    if (confirmPassword && password !== confirmPassword) {
      return res.status(400).json({ message: 'Password and confirm password do not match' });
    }

    const escaped = cleanEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const emailRegex = new RegExp(`^${escaped}$`, 'i');
    const [existingUser, existingCompany] = await Promise.all([
      User.findOne({ $or: [{ email: emailRegex }, { username: emailRegex }, { userId: emailRegex }] }).lean(),
      Company.findOne({ email: emailRegex }).lean(),
    ]);
    if (existingUser || existingCompany) {
      return res.status(409).json({ message: 'A company or user with this email already exists' });
    }

    // Verify GST live on the backend if GSTIN was supplied (never trust frontend flags)
    let gstVerified = false;
    let gstLegalName = '';
    let normalizedGst = '';
    let gstVerifiedAt = null;
    if (gstNumber) {
      const gstRes = await verifyGstinLive(gstNumber);
      gstVerified = true;
      normalizedGst = gstRes.gstNumber;
      gstLegalName = gstRes.legalName;
      gstVerifiedAt = new Date();
    }

    // Consume single-use backend OTP verification token only after input/GST checks pass
    await consumeVerificationToken({
      email: cleanEmail,
      purpose: 'company_register',
      verificationToken,
    });

    const baseSlug = companyName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 14) || 'company';
    const userId = `${baseSlug}_${crypto.randomBytes(3).toString('hex')}`;
    const hashedPassword = await bcrypt.hash(password, 10);

    const ownerUser = new User({
      userId,
      StaffId: userId,
      username: cleanEmail,
      email: cleanEmail,
      emailVerified: true,
      password: hashedPassword,
      mustChangePassword: false,
      name: String(req.body?.ownerName || companyName).trim(),
      phone: mobile,
      address,
      role: 'owner',
      company: companyName,
      designation: 'Owner',
      status: 'active',
      joiningDate: new Date().toISOString().slice(0, 10),
    });
    await ownerUser.save();

    const inferredCity = String(req.body?.city || '').trim() ||
      address.split(',').map((s) => s.trim()).filter(Boolean).slice(-1)[0] ||
      'Headquarters';

    const company = new Company({
      name: companyName,
      ownerId: userId,
      ownerName: ownerUser.name,
      email: cleanEmail,
      emailVerified: true,
      emailVerifiedAt: new Date(),
      phoneNumber: mobile,
      address,
      city: inferredCity,
      gst: normalizedGst || undefined,
      gstVerified,
      gstLegalName,
      gstVerifiedAt,
      status: 'active',
    });
    await company.save();

    ownerUser.companyId = company._id;
    await ownerUser.save();

    // Synchronize owner user to PostgreSQL Auth Service (roll back Mongo docs on failure)
    const syncResult = await syncMongoUserToPg(ownerUser, password);
    if (!syncResult || !syncResult.success || !syncResult.pgUserId) {
      await Company.deleteOne({ _id: company._id }).catch(() => {});
      await User.deleteOne({ _id: ownerUser._id }).catch(() => {});
      return res.status(502).json({
        message: 'Failed to synchronize company owner with PostgreSQL Auth Service. Registration was rolled back.',
        error: syncResult?.error || 'PostgreSQL synchronization failed',
      });
    }

    const token = signToken(ownerUser);
    pushLog('AUTH', `New company registered: ${companyName}`, `email=${cleanEmail}, gstVerified=${gstVerified}`);

    res.status(201).json({
      message: 'Company registered successfully',
      token,
      user: {
        _id: ownerUser._id,
        userId: ownerUser.userId,
        username: ownerUser.username,
        name: ownerUser.name,
        email: ownerUser.email,
        emailVerified: true,
        role: ownerUser.role,
        companyId: company._id,
        company: company.name,
        mustChangePassword: false,
      },
      company,
    });
  } catch (e) {
    res.status(e.statusCode || 500).json({ message: e.message, code: e.code });
  }
});

app.post('/api/auth/forgot-password/send-otp', authLimiter, async (req, res) => {
  try {
    const cleanEmail = normalizeEmail(req.body?.email);
    const portal = String(req.body?.portal || '').trim().toLowerCase();
    if (!['company', 'employee'].includes(portal)) {
      return res.status(400).json({ message: 'Valid portal ("company" or "employee") is required' });
    }
    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({ message: 'Please enter a valid registered email address' });
    }

    const escaped = cleanEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const emailRegex = new RegExp(`^${escaped}$`, 'i');

    let targetUser = await User.findOne({ email: emailRegex });
    if (!targetUser && portal === 'company') {
      const comp = await Company.findOne({ email: emailRegex }).select('ownerId').lean();
      if (comp?.ownerId) {
        targetUser = await User.findOne({ userId: comp.ownerId });
      }
    }

    if (!targetUser) {
      return res.status(404).json({ message: 'No account found with this email address' });
    }
    if (targetUser.status === 'inactive') {
      return res.status(403).json({ message: 'This account is inactive. Please contact administrator.' });
    }

    const role = String(targetUser.role || '').trim().toLowerCase();
    if (portal === 'company' && !COMPANY_PORTAL_ROLES.includes(role)) {
      return res.status(403).json({ message: 'Employee accounts must recover their password through the Employee Portal.' });
    }
    if (portal === 'employee' && !EMPLOYEE_PORTAL_ROLES.includes(role)) {
      return res.status(403).json({ message: 'Company accounts must recover their password through the Company Portal.' });
    }

    const purpose = portal === 'company' ? 'company_forgot_password' : 'employee_forgot_password';
    const result = await createAndSendOtp({
      email: cleanEmail,
      purpose,
      recipientName: targetUser.name || targetUser.username,
      targetUserId: targetUser.userId,
    });
    res.status(200).json({ ...result, email: cleanEmail, portal });
  } catch (e) {
    res.status(e.statusCode || 500).json({ message: e.message, retryAfterSeconds: e.retryAfterSeconds });
  }
});

app.post('/api/auth/forgot-password/verify-otp', authLimiter, async (req, res) => {
  try {
    const cleanEmail = normalizeEmail(req.body?.email);
    const portal = String(req.body?.portal || '').trim().toLowerCase();
    const otp = String(req.body?.otp || '').trim();
    if (!['company', 'employee'].includes(portal)) {
      return res.status(400).json({ message: 'Valid portal ("company" or "employee") is required' });
    }
    const purpose = portal === 'company' ? 'company_forgot_password' : 'employee_forgot_password';
    const result = await verifyEmailOtp({ email: cleanEmail, purpose, otp });
    res.status(200).json(result);
  } catch (e) {
    res.status(e.statusCode || 500).json({ message: e.message });
  }
});

app.post('/api/auth/forgot-password/reset', authLimiter, async (req, res) => {
  try {
    const cleanEmail = normalizeEmail(req.body?.email);
    const portal = String(req.body?.portal || '').trim().toLowerCase();
    const verificationToken = String(req.body?.verificationToken || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    const confirmPassword = String(req.body?.confirmPassword || '');

    if (!['company', 'employee'].includes(portal)) {
      return res.status(400).json({ message: 'Valid portal ("company" or "employee") is required' });
    }
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ message: 'New password must be at least 6 characters' });
    }
    if (confirmPassword && newPassword !== confirmPassword) {
      return res.status(400).json({ message: 'New password and confirm password do not match' });
    }

    const purpose = portal === 'company' ? 'company_forgot_password' : 'employee_forgot_password';
    const record = await consumeVerificationToken({
      email: cleanEmail,
      purpose,
      verificationToken,
    });

    const escaped = cleanEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const emailRegex = new RegExp(`^${escaped}$`, 'i');
    let user = record.targetUserId
      ? await User.findOne({ userId: record.targetUserId }).select('+password')
      : await User.findOne({ email: emailRegex }).select('+password');

    if (!user) {
      return res.status(404).json({ message: 'Target account not found' });
    }

    const role = String(user.role || '').trim().toLowerCase();
    if (portal === 'company' && !COMPANY_PORTAL_ROLES.includes(role)) {
      return res.status(403).json({ message: 'Invalid portal for this account role' });
    }
    if (portal === 'employee' && !EMPLOYEE_PORTAL_ROLES.includes(role)) {
      return res.status(403).json({ message: 'Invalid portal for this account role' });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    user.mustChangePassword = false;
    user.tokenVersion = Number(user.tokenVersion || 0) + 1;
    user.resetTokenHash = undefined;
    user.resetTokenExpiresAt = undefined;
    await user.save();

    await syncMongoUserToPg(user, newPassword).catch((err) => {
      console.error('[AUTH] forgot-password PG sync warning:', err?.message || err);
    });

    pushLog('AUTH', `Password reset via email OTP for ${user.userId}`, `portal=${portal}`);
    res.status(200).json({ message: 'Password updated successfully. Please sign in with your new password.' });
  } catch (e) {
    res.status(e.statusCode || 500).json({ message: e.message });
  }
});

app.post('/api/auth/verify-account-email', verifyToken, authLimiter, async (req, res) => {
  try {
    const actorId = req.user?.userId;
    if (!actorId) return res.status(401).json({ message: 'Unauthorized' });

    const cleanEmail = normalizeEmail(req.body?.email);
    const verificationToken = String(req.body?.verificationToken || '').trim();
    const targetUserId = String(req.body?.targetUserId || actorId).trim();

    if (!isValidEmail(cleanEmail) || !verificationToken) {
      return res.status(400).json({ message: 'Valid email and verificationToken are required' });
    }

    const actor = await User.findOne({ userId: actorId });
    if (!actor) return res.status(401).json({ message: 'User not found' });

    const isSelf = targetUserId === actor.userId;
    const isAdminOrOwner = ['owner', 'admin', 'param'].includes(String(actor.role || '').toLowerCase());
    if (!isSelf && !isAdminOrOwner) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const targetUser = isSelf ? actor : await User.findOne({ userId: targetUserId });
    if (!targetUser) return res.status(404).json({ message: 'Target user not found' });
    if (!isSelf && actor.role !== 'param' && String(targetUser.companyId || '') !== String(actor.companyId || '')) {
      return res.status(403).json({ message: 'Cannot modify user from another company' });
    }

    const escaped = cleanEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const emailRegex = new RegExp(`^${escaped}$`, 'i');
    const dupUser = await User.findOne({ email: emailRegex, _id: { $ne: targetUser._id } }).lean();
    if (dupUser) {
      return res.status(409).json({ message: 'This email is already associated with another account' });
    }

    const purpose = ['owner', 'admin'].includes(String(targetUser.role || '').toLowerCase())
      ? 'company_verify'
      : 'employee_verify';

    await consumeVerificationToken({ email: cleanEmail, purpose, verificationToken });

    targetUser.email = cleanEmail;
    targetUser.emailVerified = true;
    await targetUser.save();

    if (['owner', 'admin'].includes(String(targetUser.role || '').toLowerCase()) && targetUser.companyId) {
      await Company.updateOne(
        { _id: targetUser.companyId },
        { $set: { email: cleanEmail, emailVerified: true, emailVerifiedAt: new Date() } }
      );
    }

    await syncMongoUserToPg(targetUser, null).catch((err) => {
      console.error('[AUTH] verify-account-email PG sync warning:', err?.message || err);
    });

    pushLog('AUTH', `Email verified and linked successfully for ${targetUser.userId}`);
    res.status(200).json({
      message: 'Email verified and linked successfully',
      email: cleanEmail,
      emailVerified: true,
      userId: targetUser.userId,
    });
  } catch (e) {
    res.status(e.statusCode || 500).json({ message: e.message });
  }
});

// ─── Authenticated Profile Email Update (Company Owner & Employee) ───
app.post('/api/auth/profile/email/send-otp', verifyToken, authLimiter, async (req, res) => {
  try {
    const actorId = req.user?.userId;
    if (!actorId) return res.status(401).json({ message: 'Unauthorized' });

    const newEmail = normalizeEmail(req.body?.newEmail || req.body?.email);
    if (!isValidEmail(newEmail)) {
      return res.status(400).json({ message: 'Please enter a valid new email address' });
    }

    const user = await User.findOne({ userId: actorId });
    if (!user) return res.status(404).json({ message: 'User account not found' });

    if (user.email && user.email.trim().toLowerCase() === newEmail && user.emailVerified) {
      return res.status(400).json({ message: 'This email is already your verified login email' });
    }

    const escaped = newEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const emailRegex = new RegExp(`^${escaped}$`, 'i');
    const duplicate = await User.findOne({ email: emailRegex, _id: { $ne: user._id } }).lean();
    if (duplicate) {
      return res.status(409).json({ message: 'This email address is already associated with another account' });
    }

    const purpose = ['owner', 'admin'].includes(String(user.role || '').toLowerCase())
      ? 'company_verify'
      : 'employee_verify';

    const result = await createAndSendOtp({
      email: newEmail,
      purpose,
      recipientName: user.name || user.username,
      targetUserId: user.userId,
    });
    res.status(200).json({ ...result, newEmail, purpose });
  } catch (e) {
    res.status(e.statusCode || 500).json({ message: e.message, retryAfterSeconds: e.retryAfterSeconds });
  }
});

app.post('/api/auth/profile/email/verify-otp', verifyToken, authLimiter, async (req, res) => {
  try {
    const actorId = req.user?.userId;
    if (!actorId) return res.status(401).json({ message: 'Unauthorized' });

    const newEmail = normalizeEmail(req.body?.newEmail || req.body?.email);
    const otp = String(req.body?.otp || '').trim();
    const user = await User.findOne({ userId: actorId }).select('role').lean();
    if (!user) return res.status(404).json({ message: 'User account not found' });

    const purpose = ['owner', 'admin'].includes(String(user.role || '').toLowerCase())
      ? 'company_verify'
      : 'employee_verify';

    const result = await verifyEmailOtp({ email: newEmail, purpose, otp });
    res.status(200).json(result);
  } catch (e) {
    res.status(e.statusCode || 500).json({ message: e.message });
  }
});

app.post('/api/auth/profile/email/update', verifyToken, authLimiter, async (req, res) => {
  try {
    const actorId = req.user?.userId;
    if (!actorId) return res.status(401).json({ message: 'Unauthorized' });

    const newEmail = normalizeEmail(req.body?.newEmail || req.body?.email);
    const verificationToken = String(req.body?.verificationToken || '').trim();
    if (!isValidEmail(newEmail) || !verificationToken) {
      return res.status(400).json({ message: 'Valid newEmail and verificationToken are required' });
    }

    const user = await User.findOne({ userId: actorId });
    if (!user) return res.status(404).json({ message: 'User account not found' });

    const escaped = newEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const emailRegex = new RegExp(`^${escaped}$`, 'i');
    const duplicate = await User.findOne({ email: emailRegex, _id: { $ne: user._id } }).lean();
    if (duplicate) {
      return res.status(409).json({ message: 'This email address is already associated with another account' });
    }

    const purpose = ['owner', 'admin'].includes(String(user.role || '').toLowerCase())
      ? 'company_verify'
      : 'employee_verify';

    await consumeVerificationToken({ email: newEmail, purpose, verificationToken });

    const prevEmail = user.email || '';
    const prevUsername = user.username || '';
    const prevVerified = Boolean(user.emailVerified);

    user.email = newEmail;
    user.emailVerified = true;
    if (prevEmail && prevUsername.toLowerCase() === prevEmail.toLowerCase()) {
      user.username = newEmail;
    }
    await user.save();

    const syncResult = await syncMongoUserToPg(user, null);
    if (syncResult && syncResult.success === false && !String(syncResult.error || '').includes('not connected')) {
      user.email = prevEmail;
      user.username = prevUsername;
      user.emailVerified = prevVerified;
      await user.save().catch(() => {});
      return res.status(502).json({
        message: 'Failed to synchronize updated email with PostgreSQL Auth Service. Email update was rolled back.',
        error: syncResult.error,
      });
    }

    if (['owner', 'admin'].includes(String(user.role || '').toLowerCase()) && user.companyId) {
      const comp = await Company.findById(user.companyId).select('email').lean();
      if (comp && !comp.email) {
        await Company.updateOne(
          { _id: user.companyId },
          { $set: { email: newEmail, emailVerified: true, emailVerifiedAt: new Date() } }
        );
      }
    }

    pushLog('AUTH', `Profile email updated via OTP for ${user.userId}`);
    res.status(200).json({
      message: 'Email updated and verified successfully',
      email: user.email,
      emailVerified: true,
      userId: user.userId,
    });
  } catch (e) {
    res.status(e.statusCode || 500).json({ message: e.message });
  }
});

// ─── Complete Logout (Server-side JWT revocation via tokenVersion) ───
app.post('/api/auth/logout', verifyToken, async (req, res) => {
  try {
    const actorId = req.user?.userId;
    const role = String(req.user?.role || '').toLowerCase();
    if (!actorId) {
      return res.status(200).json({ message: 'Logged out' });
    }
    if (role === 'param') {
      const { default: SuperAdmin } = await import('./models/SuperAdmin.js');
      await SuperAdmin.updateOne(
        { $or: [{ adminId: actorId }, { username: actorId }] },
        { $inc: { tokenVersion: 1 } }
      );
    } else {
      await User.updateOne(
        { userId: actorId },
        { $inc: { tokenVersion: 1 } }
      );
    }
    res.status(200).json({ message: 'Session revoked and logged out successfully' });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Lightweight health check: BEFORE auth so clients & monitors can probe reachability safely
app.get('/api/health', async (req, res) => {
  try {
    const state = mongoose.connection.readyState; // 1=connected
    const isProd = process.env.NODE_ENV === 'production';
    const environment = isProd ? 'production' : 'local';
    const serverId = (process.env.SERVER_ID || (isProd ? 'regen-prod-krishub' : 'regen-local-pc')).trim();
    const database = mongoose.connection?.name || 'regen_db';
    const databaseConnected = state === 1;
    const authServerReachable = await isPort3004Reachable(false).catch(() => false);
    res.json({
      status: 'ok',
      service: 'regen-backend',
      environment,
      serverId,
      database,
      databaseConnected,
      mongoConnected: databaseConnected,
      mongoDbName: database,
      authPort: Number(process.env.AUTH_PORT || 3004),
      authServerReachable,
      timestamp: new Date().toISOString(),
    });
  } catch (_) {
    res.status(503).json({ status: 'error', service: 'regen-backend', databaseConnected: false });
  }
});

// JWT Authentication Middleware — applies to all routes below
app.use(verifyToken);
// Company data isolation — resolves companyId for the current user
app.use(companyScope);

// Switch from Super Admin console to Company Owner (EMS App)
app.post('/api/auth/switch-to-ems', async (req, res) => {
  try {
    if (req.user?.role !== 'param') {
      return res.status(403).json({ message: 'Only Super Admin can switch to EMS Company Owner mode' });
    }
    const targetUsername = (process.env.SUPER_ADMIN_USERNAME || 'Vyshwa').trim();
    let saCompany = await Company.findOne({ ownerId: targetUsername });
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
        ownerId: targetUsername,
        ownerName: targetUsername,
        status: 'active',
        companyPolicies: []
      });
    }

    let companyOwner = await User.findOne({
      $or: [
        { userId: targetUsername },
        { username: targetUsername, role: 'owner' },
        { companyId: saCompany._id, role: 'owner' }
      ]
    }).select('+password');

    const targetPassword = (process.env.SUPER_ADMIN_PASSWORD || '').trim();
    const { default: SuperAdmin } = await import('./models/SuperAdmin.js');
    const saAccount = await SuperAdmin.findOne({
      $or: [{ adminId: req.user.userId }, { username: req.user.username }]
    }).select('+password');
    const ownerPwdHash = targetPassword
      ? await bcrypt.hash(targetPassword, 10)
      : (saAccount?.password || '');

    if (!companyOwner) {
      if (!ownerPwdHash) {
        return res.status(500).json({ message: 'Company owner account could not be initialized without configured credentials' });
      }
      companyOwner = await User.create({
        userId: targetUsername,
        username: targetUsername,
        password: ownerPwdHash,
        mustChangePassword: false,
        name: targetUsername,
        role: 'owner',
        company: saCompany.name,
        companyId: saCompany._id,
        status: 'active',
        joiningDate: new Date().toISOString().slice(0, 10)
      });
    } else {
      if (companyOwner.role !== 'owner' || companyOwner.companyId?.toString() !== saCompany._id.toString()) {
        companyOwner.role = 'owner';
        companyOwner.companyId = saCompany._id;
        companyOwner.company = saCompany.name;
        await companyOwner.save();
      }
    }

    await SuperAdmin.updateOne(
      { $or: [{ adminId: req.user.userId }, { username: req.user.username }] },
      { $inc: { tokenVersion: 1 } }
    ).catch(() => {});

    const token = signToken({
      userId: companyOwner.userId,
      username: companyOwner.username,
      role: 'owner',
      canSwitchToSuperAdmin: true,
      companyId: companyOwner.companyId,
      tokenVersion: companyOwner.tokenVersion
    });

    res.status(200).json({
      _id: companyOwner._id,
      userId: companyOwner.userId,
      username: companyOwner.username,
      name: companyOwner.name,
      role: 'owner',
      canSwitchToSuperAdmin: true,
      companyId: companyOwner.companyId,
      company: companyOwner.company,
      avatar: companyOwner.avatar,
      token,
      redirect: '/?view=ems'
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Switch from Company Owner back to Super Admin console
app.post('/api/auth/switch-to-superadmin', async (req, res) => {
  try {
    const isSaUser = await hasSuperAdminAccess(req.user);

    if (!isSaUser) {
      return res.status(403).json({ message: 'Unauthorized to switch to Super Admin console' });
    }

    const targetUsername = (req.user?.username || req.user?.userId || process.env.SUPER_ADMIN_USERNAME || '').trim();
    const targetEmail = (process.env.SUPER_ADMIN_EMAIL || 'admin@krishub.in').trim().toLowerCase();
    const { default: SuperAdmin } = await import('./models/SuperAdmin.js');
    let sa = await SuperAdmin.findOne({
      $or: [
        ...(targetUsername ? [{ adminId: targetUsername }, { username: targetUsername }] : []),
        { email: targetEmail }
      ]
    });

    if (!sa) {
      const targetPassword = (process.env.SUPER_ADMIN_PASSWORD || '').trim();
      if (!targetPassword) {
        return res.status(500).json({ message: 'Super Admin credentials are not configured on the server' });
      }
      const pwdHash = await bcrypt.hash(targetPassword, 10);
      sa = await SuperAdmin.create({
        adminId: targetUsername,
        username: targetUsername,
        password: pwdHash,
        name: targetUsername,
        role: 'param',
        email: targetEmail,
        phone: '9092024444',
        status: 'active'
      });
    }

    await User.updateOne(
      { userId: req.user.userId },
      { $inc: { tokenVersion: 1 } }
    ).catch(() => {});

    const token = signToken({
      userId: sa.adminId,
      username: sa.username,
      role: 'param',
      companyId: null,
      tokenVersion: sa.tokenVersion
    });

    res.status(200).json({
      _id: sa._id,
      userId: sa.adminId,
      username: sa.username,
      name: sa.name,
      role: 'param',
      companyId: null,
      company: 'ReGen Central',
      avatar: sa.avatar,
      token,
      redirect: '/superadmin'
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Dedicated Super Admin Profile Get
app.get('/api/superadmin/profile', async (req, res) => {
  try {
    if (req.user?.role !== 'param') {
      return res.status(403).json({ message: 'Super Admin access required' });
    }
    const { default: SuperAdmin } = await import('./models/SuperAdmin.js');
    const sa = await SuperAdmin.findOne({
      $or: [{ adminId: req.user.userId }, { username: req.user.username }]
    }).lean();
    if (!sa) return res.status(404).json({ message: 'Super Admin record not found' });
    res.status(200).json({
      _id: sa._id,
      userId: sa.adminId,
      username: sa.username,
      name: sa.name,
      role: 'param',
      companyId: null,
      company: 'ReGen Central',
      email: sa.email,
      phone: sa.phone,
      designation: sa.designation,
      department: sa.department,
      avatar: sa.avatar,
      status: sa.status
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Dedicated Super Admin Profile Update (Only touches SuperAdmin sector)
app.put('/api/superadmin/profile', async (req, res) => {
  try {
    if (req.user?.role !== 'param') {
      return res.status(403).json({ message: 'Super Admin access required' });
    }
    const { default: SuperAdmin } = await import('./models/SuperAdmin.js');
    const sa = await SuperAdmin.findOne({
      $or: [{ adminId: req.user.userId }, { username: req.user.username }]
    });
    if (!sa) return res.status(404).json({ message: 'Super Admin record not found' });
    if (req.body.name !== undefined) sa.name = req.body.name;
    if (req.body.email !== undefined) sa.email = req.body.email;
    if (req.body.phone !== undefined) sa.phone = req.body.phone;
    if (req.body.designation !== undefined) sa.designation = req.body.designation;
    if (req.body.department !== undefined) sa.department = req.body.department;
    if (req.body.avatar !== undefined) sa.avatar = req.body.avatar;
    await sa.save();
    res.status(200).json({
      _id: sa._id,
      userId: sa.adminId,
      username: sa.username,
      name: sa.name,
      role: 'param',
      companyId: null,
      company: 'ReGen Central',
      email: sa.email,
      phone: sa.phone,
      designation: sa.designation,
      department: sa.department,
      avatar: sa.avatar,
      status: sa.status
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Dedicated Super Admin Avatar Upload (Only touches SuperAdmin sector)
app.post('/api/superadmin/avatar', (req, res, next) => {
  upload.single('avatar')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ message: err.code === 'LIMIT_FILE_SIZE' ? 'File too large (max 5MB)' : err.message });
    }
    if (err) return res.status(400).json({ message: err.message });
    next();
  });
}, async (req, res) => {
  try {
    if (req.user?.role !== 'param') {
      if (req.file) fs.unlinkSync(req.file.path);
      return res.status(403).json({ message: 'Super Admin access required' });
    }
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }
    const avatarPath = `/assets/profiles/${req.file.filename}`;
    try {
      const uploadCopy = path.join(uploadsDir, req.file.filename);
      fs.copyFileSync(req.file.path, uploadCopy);
    } catch {}

    const { default: SuperAdmin } = await import('./models/SuperAdmin.js');
    const sa = await SuperAdmin.findOneAndUpdate(
      { $or: [{ adminId: req.user.userId }, { username: req.user.username }] },
      { avatar: avatarPath, lastAvatarUpdate: new Date() },
      { new: true }
    );
    res.status(200).json({
      message: 'Super Admin avatar updated successfully',
      avatar: avatarPath,
      user: {
        userId: sa.adminId,
        username: sa.username,
        name: sa.name,
        avatar: sa.avatar
      }
    });
  } catch (err) {
    if (req.file) {
      try { fs.unlinkSync(req.file.path); } catch {}
    }
    res.status(500).json({ message: err.message });
  }
});

app.post('/api/users/:userId/avatar', (req, res, next) => {
  upload.single('avatar')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ message: err.code === 'LIMIT_FILE_SIZE' ? 'File too large (max 5MB)' : err.message });
    }
    if (err) return res.status(400).json({ message: err.message });
    next();
  });
}, async (req, res) => {
  try {
    const userId = req.params.userId;
    const isSuperAdmin = req.user?.role === 'param';

    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    const avatarPath = `/assets/profiles/${req.file.filename}`;
    try {
      const uploadCopy = path.join(uploadsDir, req.file.filename);
      fs.copyFileSync(req.file.path, uploadCopy);
    } catch (e) {}

    // If caller is Super Admin updating their own profile, update SuperAdmin collection ONLY
    if (isSuperAdmin && (userId === req.user?.userId || userId === req.user?.username)) {
      const { default: SuperAdmin } = await import('./models/SuperAdmin.js');
      const sa = await SuperAdmin.findOneAndUpdate(
        { $or: [{ adminId: userId }, { username: userId }] },
        { avatar: avatarPath, lastAvatarUpdate: new Date() },
        { new: true }
      );
      return res.status(200).json({
        message: 'Super Admin avatar updated successfully',
        avatar: avatarPath,
        user: {
          userId: sa.adminId,
          username: sa.username,
          name: sa.name,
          avatar: sa.avatar
        }
      });
    }

    const filter = { userId };
    if (req.companyId && !isSuperAdmin) filter.companyId = req.companyId;
    const existingUser = await User.findOne(filter);
    if (!existingUser) {
      if (req.file) fs.unlinkSync(req.file.path);
      return res.status(404).json({ message: 'User not found' });
    }
    
    // Update user's avatar field in User collection
    const avatarFilter = { userId };
    if (req.companyId && !isSuperAdmin) avatarFilter.companyId = req.companyId;
    const user = await User.findOneAndUpdate(
      avatarFilter,
      { avatar: avatarPath, lastAvatarUpdate: new Date() },
      { new: true }
    );
    if (user && user.companyId && user.role === 'owner') {
      await Company.findByIdAndUpdate(user.companyId, { logo: avatarPath }).catch(() => {});
    }
    
    res.status(200).json({ 
      message: 'Avatar uploaded successfully', 
      avatar: avatarPath,
      user: {
        userId: user.userId,
        username: user.username,
        name: user.name,
        avatar: user.avatar
      }
    });
  } catch (error) {
    if (req.file) {
      try { fs.unlinkSync(req.file.path); } catch (e) {}
    }
    res.status(500).json({ message: error.message });
  }
});

// Company Logo Upload Endpoint
app.post(['/api/company/:companyId/logo', '/api/company/logo'], (req, res, next) => {
  upload.single('logo')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ message: err.code === 'LIMIT_FILE_SIZE' ? 'File too large (max 5MB)' : err.message });
    }
    if (err) return res.status(400).json({ message: err.message });
    next();
  });
}, async (req, res) => {
  try {
    const companyId = req.params.companyId || req.companyId;
    if (!companyId) {
      if (req.file) fs.unlinkSync(req.file.path);
      return res.status(400).json({ message: 'Company ID is required' });
    }
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    const logoPath = `/assets/profiles/${req.file.filename}`;
    try {
      const uploadCopy = path.join(uploadsDir, req.file.filename);
      fs.copyFileSync(req.file.path, uploadCopy);
    } catch (e) {}

    const company = await Company.findByIdAndUpdate(
      companyId,
      { logo: logoPath },
      { new: true }
    );
    if (!company) {
      if (req.file) fs.unlinkSync(req.file.path);
      return res.status(404).json({ message: 'Company not found' });
    }

    await User.updateMany(
      { $or: [{ userId: company.ownerId }, { companyId: company._id, role: 'owner' }] },
      { $set: { avatar: logoPath } }
    ).catch(() => {});

    res.status(200).json({
      message: 'Company logo uploaded successfully',
      logo: logoPath,
      company
    });
  } catch (error) {
    if (req.file) {
      try { fs.unlinkSync(req.file.path); } catch (e) {}
    }
    res.status(500).json({ message: error.message });
  }
});

// Protected API routes (all behind verifyToken + companyScope + maintenanceCheck)
app.use('/api/subscription', subscriptionRoutes);
app.use('/api/superadmin/subscriptions', superAdminSubscriptionRoutes);
app.use('/api/users', userRoutes);
app.use('/api/tasks', requireActiveSubscription, requirePolicyCompliance, taskRoutes);
app.use('/api/attendance', requireActiveSubscription, requirePolicyCompliance, attendanceRoutes);
app.use('/api/company', companyRoutes);
app.use('/api/companies', companyRoutes);
app.use('/api/leaves', requireActiveSubscription, requirePolicyCompliance, leavesRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/messages', requireActiveSubscription, messageRoutes);
app.use('/api/dm', requireActiveSubscription, dmRoutes);
app.use('/api/meeting-notes', requireActiveSubscription, requirePolicyCompliance, meetingNoteRoutes);
app.use('/api/scrum', requireActiveSubscription, requirePolicyCompliance, scrumRoutes);
app.use('/api/holidays', requireActiveSubscription, requirePolicyCompliance, holidayRoutes);
app.use('/api/payroll', requireActiveSubscription, requirePolicyCompliance, payrollRoutes);
app.use('/api/policies', requireActiveSubscription, policyRoutes);
app.use('/api/wfh', requireActiveSubscription, wfhRoutes);
app.use('/api/projects', requireActiveSubscription, requirePolicyCompliance, projectRoutes);
app.use('/api/sales', requireActiveSubscription, requirePolicyCompliance, salesRoutes);
app.use('/api/support', supportRoutes);

// === SuperAdmin Deploy Endpoints ===
const execAsync = promisify(exec);

const REPO_DIR = process.env.REPO_DIR || '/home/vyshwa/web/reGen';
const LIVE_DIR = process.env.LIVE_DIR || '/web/regen_live';

const isSuperAdmin = (req) => req.user?.role === 'param';

const verifySuperAdminOtp = (otpCode) => {
  const secret = process.env.TOTP_SECRET;
  if (!secret) {
    return { ok: false, status: 500, message: 'TOTP not configured on server' };
  }
  const token = String(otpCode || '').trim();
  if (!token) {
    return { ok: false, status: 400, message: 'Authenticator code is required' };
  }

  
  const totp = new TOTP({ issuer: 'reGen', label: 'SuperAdmin', secret, algorithm: 'SHA1', digits: 6, period: 30 });
  const delta = totp.validate({ token, window: 1 });
  if (delta === null) {
    return { ok: false, status: 403, message: 'Invalid authenticator code' };
  }
  return { ok: true };
};

app.post('/api/deploy/git-pull', async (req, res) => {
  if (!isSuperAdmin(req)) return res.status(403).json({ message: 'Forbidden' });
  const otp = verifySuperAdminOtp(req.body?.otpCode);
  if (!otp.ok) return res.status(otp.status).json({ message: otp.message });
  try {
    const { stdout, stderr } = await execAsync('git pull origin main', { cwd: REPO_DIR, timeout: 30000 });
    res.json({ success: true, output: stdout + (stderr || '') });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message, output: e.stderr || e.stdout || '' });
  }
});

app.post('/api/deploy/rebuild', async (req, res) => {
  if (!isSuperAdmin(req)) return res.status(403).json({ message: 'Forbidden' });
  const otp = verifySuperAdminOtp(req.body?.otpCode);
  if (!otp.ok) return res.status(otp.status).json({ message: otp.message });
  try {
    // 1. Build frontend
    const buildResult = await execAsync('npm run build', { cwd: path.join(REPO_DIR, 'frontend'), timeout: 120000 });

    // 2. Sync to live directory (nginx root)
    await execAsync(`rm -rf ${LIVE_DIR}/assets ${LIVE_DIR}/index.html ${LIVE_DIR}/logo.png`, { cwd: REPO_DIR });
    await execAsync(`cp -r ${REPO_DIR}/frontend/dist/* ${LIVE_DIR}/`, { cwd: REPO_DIR });
    await execAsync(`cp -r ${REPO_DIR}/server/* ${LIVE_DIR}/server/`, { cwd: REPO_DIR });

    // 3. Install server deps if needed
    await execAsync('npm install --production', { cwd: path.join(LIVE_DIR, 'server'), timeout: 60000 });

    res.json({ success: true, output: 'Build & deploy complete.\n' + buildResult.stdout });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message, output: e.stderr || e.stdout || '' });
  }
});

// === SuperAdmin System Control ===
app.post('/api/system/maintenance/toggle', async (req, res) => {
  if (!isSuperAdmin(req)) return res.status(403).json({ message: 'Forbidden' });
  const otp = verifySuperAdminOtp(req.body?.otpCode);
  if (!otp.ok) return res.status(otp.status).json({ message: otp.message });
  try {
    const current = await isMaintenanceMode();
    await SystemSetting.findOneAndUpdate(
      { key: 'maintenance_mode' },
      { value: !current },
      { upsert: true }
    );
    pushLog('SYSTEM', `Maintenance mode ${!current ? 'ENABLED' : 'DISABLED'}`, `by Super Admin`);
    _maintenanceCache = { value: !current, ts: Date.now() }; // update cache immediately
    res.json({ success: true, maintenance: !current });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});
// === System Logs API ===
app.get('/api/system/logs', (req, res) => {
  if (!isSuperAdmin(req)) return res.status(403).json({ message: 'Forbidden' });
  const limit = parseInt(req.query.limit) || 50;
  res.json({ logs: systemLogs.slice(0, limit), total: systemLogs.length });
});

app.get('/api/system/logs/download', (req, res) => {
  if (!isSuperAdmin(req)) return res.status(403).json({ message: 'Forbidden' });
  const lines = systemLogs
    .map(e => `[${e.ts}] [${e.level.padEnd(6)}] ${e.message}${e.meta ? ' | ' + e.meta : ''}`)
    .join('\n');
  const filename = `regen-system-logs-${new Date().toISOString().split('T')[0]}.txt`;
  res.setHeader('Content-Type', 'text/plain');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(lines);
});

// === Critical Actions ===
app.post('/api/system/flush-cache', async (req, res) => {
  if (!isSuperAdmin(req)) return res.status(403).json({ message: 'Forbidden' });
  const otp = verifySuperAdminOtp(req.body?.otpCode);
  if (!otp.ok) return res.status(otp.status).json({ message: otp.message });
  try {
    pushLog('SYSTEM', 'System cache flush requested by Super Admin');
    res.json({ success: true, message: 'System cache flushed successfully' });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

app.post('/api/system/restart', async (req, res) => {
  if (!isSuperAdmin(req)) return res.status(403).json({ message: 'Forbidden' });
  const otp = verifySuperAdminOtp(req.body?.otpCode);
  if (!otp.ok) return res.status(otp.status).json({ message: otp.message });
  try {
    pushLog('SYSTEM', 'Module restart triggered by Super Admin');
    res.json({ success: true, message: 'Restarting modules... System will be back in a few seconds.' });
    
    // Graceful exit - assuming PM2 or similar will restart the process
    setTimeout(() => {
      process.exit(0);
    }, 1000);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

app.get('/api/system/pm2-status', async (req, res) => {
  if (!isSuperAdmin(req)) return res.status(403).json({ message: 'Forbidden' });
  try {
    const { stdout } = await execAsync('pm2 jlist', { timeout: 5000 });
    const processes = JSON.parse(stdout);
    const data = processes.map(p => ({
      name: p.name,
      pid: p.pid,
      status: p.pm2_env?.status || 'unknown',
      cpu: p.monit?.cpu ?? 0,
      memory: p.monit?.memory ?? 0,
      uptime: p.pm2_env?.pm_uptime ?? 0,
      restarts: p.pm2_env?.restart_time ?? 0,
      version: p.pm2_env?.version || '—',
      node: p.pm2_env?.node_version || '—',
      mode: p.pm2_env?.exec_mode === 'cluster_mode' ? 'cluster' : 'fork',
    }));
    res.json({ success: true, processes: data, timestamp: Date.now() });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

app.post('/api/system/factory-reset', async (req, res) => {
  if (!isSuperAdmin(req)) return res.status(403).json({ message: 'Forbidden' });
  const otp = verifySuperAdminOtp(req.body?.otpCode);
  if (!otp.ok) return res.status(otp.status).json({ message: otp.message });
  try {
    // 1. Clear all major collections
    const collections = mongoose.connection.collections;
    
    for (const key in collections) {
      if (key === 'users') {
        // Keep only the Super Admin
        await User.deleteMany({ username: { $ne: SUPER_ADMIN_USERNAME } });
      } else if (key === 'systemsettings') {
        // Keep maintenance mode setting
        await SystemSetting.deleteMany({ key: { $ne: 'maintenance_mode' } });
      } else {
        await collections[key].deleteMany({});
      }
    }
    
    pushLog('CRITICAL', 'Factory Global Reset executed by Super Admin — all data wiped');
    res.json({ success: true, message: 'Factory Global Reset completed. All data except Super Admin has been wiped.' });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Global error handler — prevent leaking internal details to clients
app.use((err, req, res, _next) => {
  pushLog('ERROR', `Unhandled: ${req.method} ${req.path}`, err.message);
  const status = err.status || 500;
  res.status(status).json({
    message: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
  });
});

const server = http.createServer(app);
// Keep-alive longer than Nginx default (65s) to avoid intermittent 502s during Socket.IO polling/REST
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;
initSocketIO(server);

// Graceful shutdown
let isShuttingDown = false;
const shutdown = (signal) => {
  if (isShuttingDown) return;
  isShuttingDown = true;
  pushLog('SYSTEM', `${signal} received — shutting down gracefully`);
  server.close(async () => {
    try {
      await Promise.allSettled([
        mongoose.connection.close(false),
        closePgPool(),
      ]);
    } catch (_) {}
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref(); // force exit after 10s
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  const msg = reason instanceof Error ? reason.stack || reason.message : String(reason);
  pushLog('ERROR', 'Unhandled Promise Rejection', msg);
  console.error('[unhandledRejection]', msg);
});
process.on('uncaughtException', (err) => {
  const msg = err instanceof Error ? err.stack || err.message : String(err);
  pushLog('ERROR', 'Uncaught Exception — shutting down', msg);
  console.error('[uncaughtException]', msg);
  shutdown('uncaughtException');
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n[PORT CONFLICT] Port ${PORT} is already in use by another running process.`);
    console.error(`Please terminate the conflicting process or choose a different port.\n`);
  } else {
    console.error('Server startup error:', err);
  }
  process.exit(1);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on http://0.0.0.0:${PORT} (with WebSocket)`);
  pushLog('INFO', `Server listening on 0.0.0.0:${PORT}`);
});
