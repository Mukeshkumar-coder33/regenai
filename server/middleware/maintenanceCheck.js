import jwt from 'jsonwebtoken';
import SystemSetting from '../models/SystemSetting.js';
import User from '../models/User.js';
import { isLocalAuthPortReachable } from '../utils/portCheck.js';

export const maintenanceCheck = async (req, res, next) => {
  try {
    // If request contains Bearer token and req.user isn't populated yet, extract role
    if (!req.user && req.headers?.authorization?.startsWith('Bearer ')) {
      try {
        const token = req.headers.authorization.slice(7);
        const secret = process.env.JWT_SECRET;
        if (secret) {
          req.user = jwt.verify(token, secret);
        }
      } catch {}
    }

    const isAuthUp = await isLocalAuthPortReachable();
    if (!isAuthUp) {
      // Super Admin bypass so system control / emergency dashboard still functions
      if (req.user && req.user.role === 'param') {
        return next();
      }
      // Allow Super Admin login attempt through so they can authenticate and manage
      if (req.path === '/api/auth/login' && req.body?.identifier) {
        const ident = String(req.body.identifier).trim().toLowerCase();
        const envSaEmail = (process.env.SUPER_ADMIN_EMAIL || 'admin@krishub.in').trim().toLowerCase();
        const envSaUser = (process.env.SUPER_ADMIN_USERNAME || '').trim().toLowerCase();
        if (ident === envSaEmail || (envSaUser && ident === envSaUser)) {
          return next();
        }
        try {
          const { default: SuperAdmin } = await import('../models/SuperAdmin.js');
          const saExists = await SuperAdmin.exists({
            $or: [{ email: ident }, { username: req.body.identifier.trim() }, { adminId: req.body.identifier.trim() }]
          });
          if (saExists) return next();
        } catch {}
      }
      return res.status(503).json({ 
        message: 'Local Authentication Server is not running or reachable. Start the local authentication server on port 3004.',
        maintenance: true,
        portDown: true,
        authServerDown: true,
        authPort: Number(process.env.AUTH_PORT || 3004),
      });
    }

    // Check if maintenance mode is ON
    const setting = await SystemSetting.findOne({ key: 'maintenance_mode' });
    const isMaintenance = setting?.value === true;

    if (isMaintenance) {
      // Allow if the user is a Super Admin (from JWT)
      if (req.user && req.user.role === 'param') {
        return next();
      }

      return res.status(503).json({ 
        message: 'Server Under Maintenance',
        maintenance: true 
      });
    }

    next();
  } catch (error) {
    next(); // On error, allow request to proceed (safe fallback)
  }
};

