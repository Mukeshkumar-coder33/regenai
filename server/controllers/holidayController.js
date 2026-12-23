import Holiday from '../models/Holiday.js';
import User from '../models/User.js';
import { resolveCompanyId } from '../utils/resolveCompanyId.js';
import { emitToCompany } from '../socket.js';
import { createAndSendNotification } from './notificationController.js';

const HOLIDAY_MANAGER_ROLES = new Set(['owner', 'admin', 'param']);

function requireHolidayManager(req, res) {
  const role = String(req.user?.role || '').toLowerCase().trim();
  if (!req.user || !HOLIDAY_MANAGER_ROLES.has(role)) {
    res.status(403).json({ message: 'Only company owners and administrators can manage holidays.' });
    return null;
  }
  if (!req.companyId) {
    res.status(403).json({ message: 'Company context is required to manage holidays.' });
    return null;
  }
  return req.companyId;
}

export const addHoliday = async (req, res) => {
  try {
    const companyId = requireHolidayManager(req, res);
    if (!companyId) return;
    const body = { ...req.body, companyId };
    const h = new Holiday(body);
    await h.save();
    emitToCompany('payroll:change', h.companyId, { action: 'holiday_added', date: h.date });

    try {
      if (h.companyId) {
        const holidayName = String(h.name || h.title || 'Company Holiday').trim();
        const actorId = req.user?.userId;
        const users = await User.find({
          companyId: h.companyId,
          status: { $ne: 'inactive' },
          ...(actorId ? { userId: { $ne: actorId } } : {}),
        }).select('userId').lean();
        for (const u of users) {
          await createAndSendNotification({
            id: `holiday-${h.id || h._id}-${u.userId}`,
            companyId: h.companyId,
            userId: u.userId,
            type: 'holiday',
            title: `Holiday Added: ${holidayName}`,
            message: `${holidayName} has been scheduled on ${h.date}.`,
            senderId: actorId || '',
            senderName: req.user?.name || req.user?.username || 'Admin',
            metadata: { holidayId: h.id, date: h.date, name: holidayName },
          });
        }
      }
    } catch (_) {}

    res.status(201).json(h);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const updateHoliday = async (req, res) => {
  try {
    const companyId = requireHolidayManager(req, res);
    if (!companyId) return;
    const id = req.params.id || req.body.id;
    const updates = { ...req.body };
    delete updates.companyId;
    const h = await Holiday.findOneAndUpdate({ id, companyId }, updates, { new: true });
    if (!h) return res.status(404).json({ message: 'Holiday not found' });
    emitToCompany('payroll:change', h.companyId, { action: 'holiday_updated', date: h.date });
    res.status(200).json(h);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const deleteHoliday = async (req, res) => {
  try {
    const companyId = requireHolidayManager(req, res);
    if (!companyId) return;
    const id = req.params.id;
    const h = await Holiday.findOneAndDelete({ id, companyId });
    if (!h) return res.status(404).json({ message: 'Holiday not found' });
    emitToCompany('payroll:change', h.companyId, { action: 'holiday_deleted', date: h.date });
    res.status(200).json({ message: 'Holiday deleted' });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const getAllHolidays = async (req, res) => {
  try {
    const isSuperAdminMode = req.user?.role === 'param' && !req.companyId;
    if (!isSuperAdminMode && !req.companyId) {
      return res.status(200).json([]);
    }
    const filter = isSuperAdminMode ? {} : { companyId: req.companyId };
    const holidays = await Holiday.find(filter).sort({ date: 1 });
    res.status(200).json(holidays);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const seedSundays = async (req, res) => {
  try {
    const companyId = requireHolidayManager(req, res);
    if (!companyId) return;
    const name = req.body.name || 'Sunday';
    const startDate = req.body.startDate ? String(req.body.startDate) : null;
    const endDate = req.body.endDate ? String(req.body.endDate) : null;
    const year = Number(req.body.year) || new Date().getFullYear();
    const start = startDate ? new Date(`${startDate}T00:00:00.000Z`) : new Date(`${year}-01-01T00:00:00.000Z`);
    const end = endDate ? new Date(`${endDate}T23:59:59.999Z`) : new Date(`${year}-12-31T23:59:59.999Z`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      return res.status(400).json({ message: 'Invalid startDate/endDate' });
    }

    const ops = [];
    for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
      if (d.getUTCDay() === 0) {
        const dateStr = d.toISOString().slice(0, 10);
        const id = `holiday-sunday-${dateStr}-${companyId}`;
        const doc = { id, name, date: dateStr, companyId };
        ops.push({
          updateOne: {
            filter: { id, companyId },
            update: { $set: doc },
            upsert: true
          }
        });
      }
    }
    if (ops.length > 0) {
      await Holiday.bulkWrite(ops);
    }
    res.status(200).json({ message: 'Seeded Sundays', startDate: start.toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10), count: ops.length });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};
