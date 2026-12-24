import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Project from '../models/Project.js';
import Task from '../models/Task.js';
import User from '../models/User.js';
import Company from '../models/Company.js';
import Notification from '../models/Notification.js';
import { createAndSendNotification } from './notificationController.js';
import { safeRandomUUID } from '../utils/safeRandomUUID.js';
import { sendReportEmail } from '../utils/mailer.js';
import {
  assertCompanyReportAccess,
  resolveReportWindow,
  isDateInWindow,
  normalizeDateOnly,
  buildCompanyUserLookup,
  matchesEmployeeFilter,
  paginateItems,
  buildCsvDocument,
  getTodayDateStr,
  validateReportDates,
  buildExcelWorkbookBuffer,
} from '../utils/reportHelpers.js';
import {
  getClearedRangesForCompany,
  isDateInClearedRanges,
} from '../utils/reportClearHelper.js';

/**
 * Controller: Get all projects for current company
 */
export const getProjects = async (req, res) => {
  try {
    const isEmsView = req.headers['x-portal-view'] === 'ems' || req.query.portalView === 'ems';
    const isSuperAdmin = req.user?.role === 'param' || req.user?.role === 'admin';
    const companyId = req.query.companyId || req.companyId;

    if (!companyId && (!isSuperAdmin || isEmsView)) {
      return res.status(400).json({ message: 'Company context required' });
    }

    const filter = companyId ? { companyId } : {};
    const projects = await Project.find(filter).sort({ createdAt: -1 }).lean();

    // Enrich each project with task counts
    const projectIds = projects.map(p => p.id);
    const taskFilter = { projectId: { $in: projectIds } };
    if (companyId) taskFilter.companyId = companyId;

    const tasks = await Task.find(taskFilter).lean();

    const taskMap = new Map();
    tasks.forEach(t => {
      const pId = t.projectId;
      if (!taskMap.has(pId)) {
        taskMap.set(pId, { total: 0, completed: 0, inProgress: 0 });
      }
      const entry = taskMap.get(pId);
      entry.total += 1;
      const status = typeof t.status === 'string' ? t.status : Object.keys(t.status || {})[0];
      if (status === 'done' || status === 'completed') entry.completed += 1;
      else if (status === 'in_progress') entry.inProgress += 1;
    });

    const enriched = projects.map(p => ({
      ...p,
      taskMetrics: taskMap.get(p.id) || { total: 0, completed: 0, inProgress: 0 }
    }));

    res.status(200).json(enriched);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Controller: Create Project
 */
export const createProject = async (req, res) => {
  try {
    const companyId = req.companyId;
    const { name, description, assignedEmployees = [], priority = 'medium', startDate, dueDate, attachments = [] } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Project name is required' });
    }

    if (!companyId) {
      return res.status(400).json({ message: 'Company context required' });
    }

    const projectId = safeRandomUUID();
    const creator = req.user?.name || req.user?.username || 'Company Admin';

    const savedAttachments = [];
    if (Array.isArray(attachments) && attachments.length > 0) {
      const __dir = path.dirname(fileURLToPath(import.meta.url));
      const assetsDir = path.resolve(__dir, '..', 'assets');
      await fs.promises.mkdir(assetsDir, { recursive: true });
      for (let i = 0; i < attachments.length; i++) {
        const att = attachments[i];
        const raw = String(att?.data || att?.url || att?.dataUrl || '');
        const match = /^data:([^;]+);base64,(.+)$/.exec(raw);
        if (match) {
          const safeName = String(att?.name || `project-doc-${i}`)
            .replace(/[^a-zA-Z0-9._-]/g, '_')
            .slice(0, 80);
          const filename = `proj-${projectId.slice(0, 8)}-${Date.now()}-${i}-${safeName}`;
          await fs.promises.writeFile(path.join(assetsDir, filename), Buffer.from(match[2], 'base64'));
          savedAttachments.push({
            path: `/assets/${filename}`,
            name: String(att?.name || safeName),
            type: String(att?.type || match[1] || 'application/octet-stream'),
            size: Number(att?.size || 0),
            uploadedBy: req.user?.userId || creator,
            uploadedAt: new Date().toISOString(),
          });
        } else if (att?.path && String(att.path).startsWith('/assets/')) {
          savedAttachments.push({
            path: String(att.path),
            name: String(att.name || 'document'),
            type: String(att.type || 'application/octet-stream'),
            size: Number(att.size || 0),
            uploadedBy: req.user?.userId || creator,
            uploadedAt: new Date().toISOString(),
          });
        }
      }
    }

    const project = new Project({
      id: projectId,
      companyId,
      name: name.trim(),
      description: description ? description.trim() : '',
      assignedEmployees,
      priority,
      startDate: startDate || '',
      dueDate: dueDate || '',
      attachments: savedAttachments,
      createdBy: creator
    });

    await project.save();

    // Send notifications to all assigned employees
    for (const emp of assignedEmployees) {
      const uId = emp.userId;
      if (!uId) continue;

      await createAndSendNotification({
        id: safeRandomUUID(),
        companyId,
        userId: uId,
        title: `Added to Project: ${project.name}`,
        message: `You have been assigned as a team member on project "${project.name}".`,
        type: 'project',
        senderName: creator,
        metadata: { projectId: project.id, projectName: project.name }
      });
    }

    const io = req.app.get('io');
    if (io) {
      io.to(`company:${companyId}`).emit('project:created', project);
    }

    res.status(201).json(project);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Controller: Update Project
 */
export const updateProject = async (req, res) => {
  try {
    const companyId = req.companyId;
    const { id } = req.params;
    const updates = { ...req.body };

    const project = await Project.findOneAndUpdate(
      { id, companyId },
      updates,
      { new: true }
    );

    if (!project) return res.status(404).json({ message: 'Project not found' });

    // Update projectName on all existing tasks if name changed
    if (updates.name) {
      await Task.updateMany(
        { projectId: id, companyId },
        { $set: { projectName: updates.name.trim() } }
      );
    }

    const io = req.app.get('io');
    if (io) {
      io.to(`company:${companyId}`).emit('project:updated', project);
    }

    res.status(200).json(project);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Controller: Delete Project
 */
export const deleteProject = async (req, res) => {
  try {
    const companyId = req.companyId;
    const { id } = req.params;

    const project = await Project.findOneAndDelete({ id, companyId });
    if (!project) return res.status(404).json({ message: 'Project not found' });

    // Unlink tasks
    await Task.updateMany(
      { projectId: id, companyId },
      { $unset: { projectId: 1, projectName: 1 }, $set: { isProjectTask: false } }
    );

    const io = req.app.get('io');
    if (io) {
      io.to(`company:${companyId}`).emit('project:deleted', { id });
    }

    res.status(200).json({ message: 'Project deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Controller: Create Task(s) inside a Project
 * Supports assigning to an individual project member OR assigning to ALL employees in the project!
 */
export const createProjectTask = async (req, res) => {
  try {
    const companyId = req.companyId;
    const { id } = req.params; // projectId
    const {
      title,
      description,
      priority = 'medium',
      durationValue,
      durationUnit = 'days',
      startDate,
      endDate,
      dueTime,
      assignToAll = false,
      assignedTo, // userId if individual
      attachments = []
    } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ message: 'Task title is required' });
    }

    const project = await Project.findOne({ id, companyId });
    if (!project) return res.status(404).json({ message: 'Project not found' });

    const assignor = req.user?.name || req.user?.username || 'Project Lead';
    const durVal = parseFloat(durationValue);
    const validDuration = !isNaN(durVal) && durVal > 0 ? durVal : undefined;

    // Determine target assignees
    let targetAssignees = [];
    if (assignToAll) {
      if (!project.assignedEmployees || project.assignedEmployees.length === 0) {
        return res.status(400).json({ message: 'Project has no assigned team members to assign task to' });
      }
      targetAssignees = project.assignedEmployees.map(e => ({
        userId: e.userId,
        name: e.name || e.username || e.userId
      }));
    } else {
      if (!assignedTo) {
        return res.status(400).json({ message: 'Please select an employee for this project task' });
      }
      const member = (project.assignedEmployees || []).find(e => e.userId === assignedTo);
      targetAssignees = [{
        userId: assignedTo,
        name: member?.name || member?.username || assignedTo
      }];
    }

    const createdTasks = [];
    const io = req.app.get('io');

    for (const assignee of targetAssignees) {
      const taskId = safeRandomUUID();
      const normalizedAttachments = Array.isArray(attachments)
        ? attachments
            .filter((a) => a && (a.data || a.url))
            .map((a) => ({
              name: String(a.name || 'attachment'),
              url: a.url ? String(a.url) : '',
              fileType: String(a.fileType || a.type || 'application/octet-stream'),
              size: Number(a.size || 0),
              data: a.data ? String(a.data) : '',
            }))
        : [];

      const newTask = new Task({
        id: taskId,
        companyId,
        title: title.trim(),
        description: description ? description.trim() : '',
        assignedTo: assignee.userId,
        assignorName: assignor,
        priority,
        durationValue: validDuration,
        durationUnit,
        startDate: startDate || new Date().toISOString().split('T')[0],
        endDate: endDate || '',
        dueTime: dueTime || '',
        endTime: dueTime || '',
        status: 'todo',
        projectId: project.id,
        projectName: project.name,
        isProjectTask: true,
        attachments: normalizedAttachments
      });

      await newTask.save();
      createdTasks.push(newTask);

      // Send project_task notification to employee
      await createAndSendNotification({
        id: safeRandomUUID(),
        companyId,
        userId: assignee.userId,
        targetRole: 'user',
        senderId: req.user?.userId || '',
        title: `Project Task: ${title.trim()}`,
        message: `You have been assigned "${title.trim()}" in project "${project.name}".`,
        type: 'project_task',
        senderName: assignor,
        metadata: {
          taskId,
          projectId: project.id,
          projectName: project.name,
          title: title.trim(),
          dueDate: endDate || ''
        }
      });

      if (io) {
        io.to(`company:${companyId}`).emit('task:created', newTask);
      }
    }

    res.status(201).json({
      message: `Created ${createdTasks.length} task(s) under project "${project.name}"`,
      tasks: createdTasks
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Builds complete historical Project Report data across all company projects and associated tasks.
 */
export const buildProjectReportData = async (companyId, query = {}) => {
  const projectFilterId = String(query.projectId || 'all').trim();
  const employeeFilter = query.userId || query.employeeId || 'all';
  const departmentFilter = String(query.department || 'all').trim();
  const statusFilter = String(query.status || 'all').toLowerCase().trim();
  const priorityFilter = String(query.priority || 'all').toLowerCase().trim();
  const searchQuery = String(query.search || '').trim().toLowerCase();

  const [company, rawAllProjects, allProjectTasks, userLookup, clearedProjectRanges] = await Promise.all([
    Company.findById(companyId).select('name createdAt').lean(),
    Project.find({ companyId }).sort({ createdAt: -1 }).lean(),
    Task.find({
      companyId,
      $or: [{ isProjectTask: true }, { projectId: { $nin: [null, ''] } }],
    }).sort({ createdAt: -1 }).lean(),
    buildCompanyUserLookup(companyId),
    getClearedRangesForCompany(companyId, 'projects'),
  ]);
  const allProjects = clearedProjectRanges.length > 0
    ? rawAllProjects.filter((p) => {
        const refDate = normalizeDateOnly(p.startDate || p.dueDate || p.createdAt);
        return !isDateInClearedRanges(refDate, clearedProjectRanges);
      })
    : rawAllProjects;

  const companyName = company?.name || 'Company';
  const todayStr = getTodayDateStr();
  const earliestProjectDate = allProjects.reduce((min, p) => {
    const d = normalizeDateOnly(p.startDate || p.createdAt);
    return d && (!min || d < min) ? d : min;
  }, '') || normalizeDateOnly(company?.createdAt);
  const window = resolveReportWindow(query, earliestProjectDate);

  // Index tasks by projectId
  const tasksByProject = new Map();
  for (const t of allProjectTasks) {
    if (!t.projectId) continue;
    if (!tasksByProject.has(t.projectId)) tasksByProject.set(t.projectId, []);
    tasksByProject.get(t.projectId).push(t);
  }

  let projectEntries = allProjects
    .filter((p) => {
      if (projectFilterId !== 'all' && p.id !== projectFilterId) return false;
      if (priorityFilter !== 'all' && String(p.priority || 'medium').toLowerCase() !== priorityFilter) return false;
      if (window.period !== 'all') {
        const s = normalizeDateOnly(p.startDate || p.createdAt);
        const e = normalizeDateOnly(p.dueDate);
        const c = normalizeDateOnly(p.createdAt);
        const spanMatch = window.startDate && window.endDate && s && (e || s) &&
          s <= window.endDate && (e || s) >= window.startDate;
        const pointMatch = [s, e, c].some((d) => d && isDateInWindow(d, window));
        const projectTasks = tasksByProject.get(p.id) || [];
        const hasTaskInWindow = projectTasks.some((t) => {
          const ts = normalizeDateOnly(t.startDate || t.createdAt);
          const te = normalizeDateOnly(t.endDate || t.dueDate || t.completedAt);
          return [ts, te].some((d) => d && isDateInWindow(d, window));
        });
        if (!spanMatch && !pointMatch && !hasTaskInWindow) return false;
      }
      return true;
    })
    .map((p) => {
      const rawTasks = tasksByProject.get(p.id) || [];
      const memberMap = new Map();

      for (const m of (p.assignedEmployees || [])) {
        const emp = userLookup.resolveUser(m.userId, m.name || m.username);
        memberMap.set(emp.userId, emp);
      }

      const enrichedTasks = rawTasks.map((t) => {
        const emp = userLookup.resolveUser(t.assignedTo, t.completionReport?.employeeName);
        if (!memberMap.has(emp.userId)) memberMap.set(emp.userId, emp);

        const rawStatus = typeof t.status === 'string' ? t.status : 'todo';
        const isCompleted = rawStatus === 'done' || rawStatus === 'completed';
        const dueStr = t.endDate || t.dueDate || '';
        const isOverdue = !isCompleted && dueStr && dueStr < todayStr;

        return {
          id: t.id,
          title: t.title,
          description: t.description || '',
          assignedTo: emp.userId,
          employeeId: emp.staffId,
          employeeName: emp.name,
          department: emp.department,
          designation: emp.designation,
          employeeStatus: emp.employeeStatus,
          assignorName: t.assignorName || p.createdBy || 'Project Lead',
          status: rawStatus,
          priority: t.priority || 'medium',
          progressPercentage: Number(t.progressPercentage) || (isCompleted ? 100 : 0),
          startDate: t.startDate || '',
          dueDate: dueStr,
          dueTime: t.dueTime || t.endTime || '',
          startedAt: t.startedAt || '',
          completedAt: t.completedAt || '',
          workingTime: t.workingTime || t.completionTime || '',
          isCompleted,
          isOverdue,
          progressUpdates: Array.isArray(t.progressUpdates) ? t.progressUpdates : [],
          completionReport: t.completionReport || null,
          extensionRequest: t.extensionRequest || null,
          createdAt: t.createdAt || null,
          updatedAt: t.updatedAt || null,
        };
      });

      // Compute employee contribution matrix strictly from project tasks & assignments
      const contribMap = new Map();
      for (const emp of memberMap.values()) {
        contribMap.set(emp.userId, {
          userId: emp.userId,
          staffId: emp.staffId,
          name: emp.name,
          department: emp.department,
          designation: emp.designation,
          joiningDate: emp.joiningDate,
          employeeStatus: emp.employeeStatus,
          assignedTasks: 0,
          completedTasks: 0,
          inProgressTasks: 0,
          pendingTasks: 0,
          overdueTasks: 0,
          avgProgress: 0,
          _progressSum: 0,
        });
      }
      for (const t of enrichedTasks) {
        const entry = contribMap.get(t.assignedTo);
        if (!entry) continue;
        entry.assignedTasks += 1;
        entry._progressSum += t.progressPercentage;
        if (t.isCompleted) entry.completedTasks += 1;
        else if (t.status === 'in_progress' || t.status === 'paused') entry.inProgressTasks += 1;
        else entry.pendingTasks += 1;
        if (t.isOverdue) entry.overdueTasks += 1;
      }
      const employeeContributions = Array.from(contribMap.values()).map(({ _progressSum, ...c }) => ({
        ...c,
        avgProgress: c.assignedTasks > 0 ? Math.round(_progressSum / c.assignedTasks) : 0,
      }));

      const totalTasks = enrichedTasks.length;
      const completedTasks = enrichedTasks.filter((t) => t.isCompleted).length;
      const inProgressTasks = enrichedTasks.filter((t) => t.status === 'in_progress' || t.status === 'paused').length;
      const pendingTasks = totalTasks - completedTasks - inProgressTasks;
      const overdueTasks = enrichedTasks.filter((t) => t.isOverdue).length;
      const averageProgress = totalTasks > 0
        ? Math.round(enrichedTasks.reduce((sum, t) => sum + t.progressPercentage, 0) / totalTasks)
        : (p.status === 'completed' ? 100 : 0);
      const completionRate = totalTasks > 0
        ? Math.round((completedTasks / totalTasks) * 100)
        : (p.status === 'completed' ? 100 : 0);

      const isDelayed = p.status !== 'completed' && p.dueDate && p.dueDate < todayStr;
      let overdueDays = 0;
      if (isDelayed) {
        const dDue = new Date(`${p.dueDate}T00:00:00`);
        const dNow = new Date(`${todayStr}T00:00:00`);
        if (!isNaN(dDue.getTime()) && !isNaN(dNow.getTime())) {
          overdueDays = Math.max(0, Math.round((dNow.getTime() - dDue.getTime()) / 86400000));
        }
      }

      // Chronological activity history strictly from real stored project & task records
      const activityHistory = [];
      if (p.createdAt) {
        activityHistory.push({
          type: 'project_created',
          timestamp: new Date(p.createdAt).toISOString(),
          actor: p.createdBy || 'Company Admin',
          detail: `Project "${p.name}" created (${memberMap.size} members)`,
        });
      }
      for (const t of enrichedTasks) {
        if (t.createdAt) {
          activityHistory.push({
            type: 'task_created',
            timestamp: new Date(t.createdAt).toISOString(),
            actor: t.assignorName,
            detail: `Task "${t.title}" assigned to ${t.employeeName}`,
          });
        }
        for (const pu of t.progressUpdates) {
          activityHistory.push({
            type: 'task_progress',
            timestamp: pu.date || '',
            actor: pu.employeeName || t.employeeName,
            detail: `"${t.title}" ${pu.percentage ?? 0}% — ${pu.updateText || 'Update'}`,
          });
        }
        if (t.completedAt) {
          activityHistory.push({
            type: 'task_completed',
            timestamp: String(t.completedAt),
            actor: t.completionReport?.employeeName || t.employeeName,
            detail: `Task "${t.title}" completed`,
          });
        }
      }
      activityHistory.sort((a, b) => String(a.timestamp || '').localeCompare(String(b.timestamp || '')));

      const deptList = Array.from(
        new Set(Array.from(memberMap.values()).map((m) => m.department).filter(Boolean)),
      ).sort();

      const mgrUser = p.createdBy ? userLookup.resolveUser(p.createdBy) : null;
      return {
        id: p.id,
        name: p.name,
        description: p.description || '',
        projectManager: (mgrUser?.name && mgrUser.name !== p.createdBy ? mgrUser.name : p.createdBy) || 'Company Admin',
        status: p.status || 'active',
        priority: p.priority || 'medium',
        startDate: p.startDate || normalizeDateOnly(p.createdAt),
        dueDate: p.dueDate || '',
        createdAt: p.createdAt || null,
        updatedAt: p.updatedAt || null,
        isDelayed,
        overdueDays,
        departments: deptList,
        assignedEmployees: Array.from(memberMap.values()).map((m) => ({
          userId: m.userId,
          staffId: m.staffId,
          name: m.name,
          department: m.department,
          designation: m.designation,
          joiningDate: m.joiningDate,
          employeeStatus: m.employeeStatus,
        })),
        taskMetrics: {
          total: totalTasks,
          completed: completedTasks,
          inProgress: inProgressTasks,
          pending: pendingTasks,
          overdue: overdueTasks,
          completionRate,
          averageProgress,
        },
        tasks: enrichedTasks,
        employeeContributions,
        activityHistory,
        _memberMap: memberMap,
      };
    });

  // Apply employee, department, status, and search filters
  if (employeeFilter && employeeFilter !== 'all') {
    projectEntries = projectEntries.filter((p) =>
      Array.from(p._memberMap.values()).some((m) => matchesEmployeeFilter(m, employeeFilter)),
    );
  }
  if (departmentFilter && departmentFilter !== 'all') {
    projectEntries = projectEntries.filter((p) =>
      p.departments.some((d) => d.toLowerCase() === departmentFilter.toLowerCase()),
    );
  }
  const PROJECT_STATUSES = new Set(['planning', 'active', 'completed', 'on_hold', 'delayed']);
  const TASK_STATUSES = new Set(['todo', 'in_progress', 'paused', 'blocked', 'review', 'done', 'not_completed']);

  if (statusFilter !== 'all') {
    if (statusFilter === 'delayed') {
      projectEntries = projectEntries.filter((p) => p.isDelayed);
    } else if (PROJECT_STATUSES.has(statusFilter)) {
      projectEntries = projectEntries.filter((p) => (p.status || '').toLowerCase() === statusFilter);
    } else if (TASK_STATUSES.has(statusFilter)) {
      projectEntries = projectEntries.filter((p) =>
        (p.tasks || []).some((t) => String(t.status || '').toLowerCase() === statusFilter),
      );
    }
  }
  if (searchQuery) {
    projectEntries = projectEntries.filter((p) =>
      (p.name || '').toLowerCase().includes(searchQuery) ||
      (p.description || '').toLowerCase().includes(searchQuery) ||
      (p.projectManager || '').toLowerCase().includes(searchQuery) ||
      p.departments.some((d) => d.toLowerCase().includes(searchQuery)) ||
      p.assignedEmployees.some((e) => (e.name || '').toLowerCase().includes(searchQuery)) ||
      p.tasks.some((t) => (t.title || '').toLowerCase().includes(searchQuery)),
    );
  }

  const cleanProjects = projectEntries.map(({ _memberMap, ...rest }) => rest);

  const totalProjects = cleanProjects.length;
  const activeProjects = cleanProjects.filter((p) => p.status === 'active').length;
  const completedProjects = cleanProjects.filter((p) => p.status === 'completed').length;
  const planningProjects = cleanProjects.filter((p) => p.status === 'planning').length;
  const onHoldProjects = cleanProjects.filter((p) => p.status === 'on_hold').length;
  const delayedProjects = cleanProjects.filter((p) => p.isDelayed).length;
  const totalProjectTasks = cleanProjects.reduce((sum, p) => sum + p.taskMetrics.total, 0);
  const completedProjectTasks = cleanProjects.reduce((sum, p) => sum + p.taskMetrics.completed, 0);
  const overallCompletionRate = totalProjectTasks > 0
    ? Math.round((completedProjectTasks / totalProjectTasks) * 100)
    : (totalProjects > 0 ? Math.round((completedProjects / totalProjects) * 100) : 0);

  const flatRecords = cleanProjects.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    projectManager: p.projectManager,
    departments: p.departments.join(', '),
    teamCount: p.assignedEmployees.length,
    startDate: p.startDate,
    dueDate: p.dueDate,
    status: p.status,
    priority: p.priority,
    isDelayed: p.isDelayed,
    overdueDays: p.overdueDays,
    totalTasks: p.taskMetrics.total,
    completedTasks: p.taskMetrics.completed,
    pendingTasks: p.taskMetrics.pending,
    overdueTasks: p.taskMetrics.overdue,
    completionRate: p.taskMetrics.completionRate,
  }));

  const csvHeaders = [
    'Project ID', 'Project Name', 'Project Manager', 'Departments', 'Team Size',
    'Start Date', 'Due Date', 'Status', 'Priority', 'Delayed', 'Overdue Days',
    'Total Tasks', 'Completed Tasks', 'Pending Tasks', 'Completion (%)',
  ];
  const csvRows = flatRecords.map((r) => [
    r.id,
    r.name,
    r.projectManager,
    r.departments || 'General',
    r.teamCount,
    r.startDate,
    r.dueDate,
    r.status,
    r.priority,
    r.isDelayed ? 'Yes' : 'No',
    r.overdueDays,
    r.totalTasks,
    r.completedTasks,
    r.pendingTasks,
    `${r.completionRate}%`,
  ]);

  const csvContent = buildCsvDocument(
    [
      `# ${companyName} - Historical Project Report`,
      `# Period: ${window.periodLabel}`,
      `# Generated: ${new Date().toLocaleString()}`,
      `# Summary: Projects: ${totalProjects} | Active: ${activeProjects} | Completed: ${completedProjects} | Delayed: ${delayedProjects} | Tasks Completed: ${completedProjectTasks}/${totalProjectTasks}`,
    ],
    csvHeaders,
    csvRows,
  );

  const paged = paginateItems(cleanProjects, query);
  const projectOptions = allProjects
    .map((p) => ({ id: p.id, name: p.name, status: p.status }))
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

  const taskIdFilter = String(query.projectTaskId || query.taskId || '').trim().toLowerCase();
  const taskPriorityFilter = String(query.priority || 'all').trim().toLowerCase();
  const assignedByFilter = String(query.assignedBy || '').trim().toLowerCase();
  const assignedDateFilter = normalizeDateOnly(query.assignedDate);
  const dueDateFilter = normalizeDateOnly(query.dueDate);

  let taskRecords = [];
  for (const p of cleanProjects) {
    for (const t of (p.tasks || [])) {
      const empMeta = userLookup.resolveUser(t.assignedTo, t.employeeName);
      taskRecords.push({
        projectId: p.id,
        projectName: p.name,
        projectStatus: p.status,
        isProjectDelayed: p.isDelayed,
        taskId: t.id,
        taskTitle: t.title,
        description: t.description || '',
        assignedTo: empMeta.userId,
        employeeId: empMeta.staffId,
        employeeName: empMeta.name,
        department: empMeta.department,
        assignedBy: t.assignorName || p.projectManager || 'Company',
        createdDate: normalizeDateOnly(t.createdAt),
        assignedDate: t.startDate || normalizeDateOnly(t.createdAt),
        startDate: t.startDate || '',
        dueDate: t.dueDate || '',
        completionDate: normalizeDateOnly(t.completedAt),
        taskStatus: t.status || 'todo',
        priority: t.priority || p.priority || 'medium',
        progressPercentage: t.progressPercentage ?? 0,
        remarks: t.completionReport?.reportText || '',
        statusHistory: t.statusHistory || [],
        attachments: t.attachments || [],
        _empMeta: empMeta,
      });
    }
  }
  if (taskIdFilter && taskIdFilter !== 'all') {
    taskRecords = taskRecords.filter((tr) =>
      String(tr.taskId || '').toLowerCase() === taskIdFilter ||
      String(tr.taskTitle || '').toLowerCase().includes(taskIdFilter),
    );
  }
  if (employeeFilter && employeeFilter !== 'all') {
    taskRecords = taskRecords.filter((tr) => matchesEmployeeFilter(tr._empMeta, employeeFilter));
  }
  if (departmentFilter && departmentFilter !== 'all') {
    taskRecords = taskRecords.filter((tr) => (tr.department || '').toLowerCase() === departmentFilter.toLowerCase());
  }
  if (statusFilter && statusFilter !== 'all') {
    if (statusFilter === 'delayed') {
      taskRecords = taskRecords.filter((tr) => tr.isProjectDelayed);
    } else if (PROJECT_STATUSES.has(statusFilter)) {
      taskRecords = taskRecords.filter((tr) => String(tr.projectStatus || '').toLowerCase() === statusFilter);
    } else {
      taskRecords = taskRecords.filter((tr) => String(tr.taskStatus || '').toLowerCase() === statusFilter);
    }
  }
  if (taskPriorityFilter && taskPriorityFilter !== 'all') {
    taskRecords = taskRecords.filter((tr) => String(tr.priority || '').toLowerCase() === taskPriorityFilter);
  }
  if (assignedByFilter) {
    taskRecords = taskRecords.filter((tr) => String(tr.assignedBy || '').toLowerCase().includes(assignedByFilter));
  }
  if (assignedDateFilter) {
    taskRecords = taskRecords.filter((tr) => tr.assignedDate === assignedDateFilter || tr.startDate === assignedDateFilter);
  }
  if (dueDateFilter) {
    taskRecords = taskRecords.filter((tr) => tr.dueDate === dueDateFilter);
  }
  if (searchQuery) {
    taskRecords = taskRecords.filter((tr) =>
      (tr.projectName || '').toLowerCase().includes(searchQuery) ||
      (tr.taskTitle || '').toLowerCase().includes(searchQuery) ||
      (tr.description || '').toLowerCase().includes(searchQuery) ||
      (tr.assignedBy || '').toLowerCase().includes(searchQuery) ||
      (tr.employeeName || '').toLowerCase().includes(searchQuery) ||
      (tr.department || '').toLowerCase().includes(searchQuery),
    );
  }
  const cleanTaskRecords = taskRecords.map(({ _empMeta, ...rest }) => rest);

  return {
    companyName,
    period: window.period,
    periodLabel: window.periodLabel,
    startDate: window.startDate,
    endDate: window.endDate,
    totalProjects,
    activeProjects,
    completedProjects,
    planningProjects,
    onHoldProjects,
    delayedProjects,
    totalProjectTasks,
    completedProjectTasks,
    overallCompletionRate,
    projects: paged.items,
    records: flatRecords,
    taskRecords: cleanTaskRecords,
    pagination: paged.pagination,
    projectOptions,
    employees: userLookup.employeeOptions,
    departments: userLookup.departments,
    csvContent,
  };
};

/**
 * Controller: Get Historical Project Report (JSON + CSV)
 */
export const getProjectReport = async (req, res) => {
  try {
    if (!assertCompanyReportAccess(req, res)) return;
    const dateCheck = validateReportDates(req.query);
    if (!dateCheck.valid) {
      return res.status(400).json({ message: dateCheck.message });
    }

    const format = String(req.query.format || '').toLowerCase().trim();
    if (format === 'xlsx') {
      const report = await buildProjectReportData(req.companyId, { ...req.query, limit: 'all' });
      const columns = [
        'Project ID', 'Project Name', 'Task ID', 'Task Title', 'Description',
        'Assigned Employee', 'Employee ID', 'Department', 'Assigned By',
        'Created Date', 'Assigned Date', 'Start Date', 'Due Date', 'Completion Date',
        'Task Status', 'Priority', 'Progress (%)', 'Project Status', 'Remarks & References',
      ];
      const excelRows = (report.taskRecords || []).map((t) => [
        t.projectId || '',
        t.projectName || '',
        t.taskId || '',
        t.taskTitle || '',
        t.description || '',
        t.employeeName || '',
        t.employeeId || '',
        t.department || '',
        t.assignedBy || '',
        t.createdDate || '',
        t.assignedDate || '',
        t.startDate || '',
        t.dueDate || '',
        t.completionDate || '',
        t.taskStatus || '',
        String(t.priority || '').toUpperCase(),
        `${t.progressPercentage ?? 0}%`,
        t.projectStatus || '',
        t.remarks || '',
      ]);
      const buffer = await buildExcelWorkbookBuffer({
        sheetName: 'Project Task Report',
        title: `${report.companyName || 'Company'} - Project Task Report`,
        subtitle: `Period: ${report.periodLabel || ''} | Project Tasks: ${excelRows.length}`,
        columns,
        rows: excelRows,
      });
      const fileName = `ReGen_Project_Task_Report_${getTodayDateStr()}.xlsx`;
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      return res.status(200).send(Buffer.from(buffer));
    }

    const report = await buildProjectReportData(req.companyId, req.query);
    res.status(200).json(report);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

/**
 * Controller: Send Project Report via Email
 */
export const sendProjectReport = async (req, res) => {
  try {
    if (!assertCompanyReportAccess(req, res)) return;
    const { recipientEmail, notes, ...filterParams } = req.body;
    if (!recipientEmail || !recipientEmail.trim()) {
      return res.status(400).json({ message: 'Recipient email is required' });
    }
    const dateErr = validateReportDates(filterParams);
    if (!dateErr.valid) return res.status(400).json({ message: dateErr.message });
    const report = await buildProjectReportData(req.companyId, { ...filterParams, limit: 'all' });
    const summaryMetrics = [
      { label: 'Total Projects', value: `${report.totalProjects}` },
      { label: 'Active Projects', value: `${report.activeProjects}` },
      { label: 'Completed Projects', value: `${report.completedProjects}` },
      { label: 'Delayed Projects', value: `${report.delayedProjects}` },
      { label: 'Project Tasks Completed', value: `${report.completedProjectTasks} / ${report.totalProjectTasks}` },
      { label: 'Overall Progress', value: `${report.overallCompletionRate}%` },
    ];
    const filename = `Project_Report_${report.companyName.replace(/[^a-zA-Z0-9]/g, '_')}_${report.periodLabel.replace(/[^a-zA-Z0-9]/g, '_')}.csv`;
    const mailResult = await sendReportEmail({
      to: recipientEmail.trim(),
      subject: `Project Report - ${report.companyName} (${report.periodLabel})`,
      companyName: report.companyName,
      reportType: 'Historical Project Report',
      periodLabel: report.periodLabel,
      summaryMetrics,
      notes: notes ? String(notes).trim() : '',
      csvContent: report.csvContent,
      filename,
    });
    res.status(200).json({
      message: mailResult.simulated
        ? `Project report prepared for ${recipientEmail} (Simulated send: SMTP not configured)`
        : `Project report successfully sent to ${recipientEmail}`,
      mailResult,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const downloadProjectAttachment = async (req, res) => {
  try {
    const { id, index } = req.params;
    const idx = parseInt(String(index), 10);
    const project = await Project.findOne({ id }).lean();
    if (!project) return res.status(404).json({ message: 'Project not found' });

    const role = String(req.user?.role || '').toLowerCase();
    const isSuperAdmin = role === 'param';
    const isOwnerOrAdmin = role === 'owner' || role === 'admin';
    if (!isSuperAdmin && String(project.companyId) !== String(req.companyId || '')) {
      return res.status(403).json({ message: 'Access denied: cross-company project document' });
    }
    if (!isSuperAdmin && !isOwnerOrAdmin) {
      const uid = String(req.user?.userId || '').trim().toLowerCase();
      const isMember = (project.assignedEmployees || []).some(
        (e) => String(e?.userId || '').trim().toLowerCase() === uid
      );
      if (!isMember) {
        return res.status(403).json({ message: 'Access denied: not assigned to this project' });
      }
    }

    const att = Array.isArray(project.attachments) ? project.attachments[idx] : null;
    if (!att || !att.path) {
      return res.status(404).json({ message: 'Attachment not found' });
    }
    const rel = String(att.path).replace(/^\/+/, '');
    const __dir = path.dirname(fileURLToPath(import.meta.url));
    const safeFile = path.resolve(__dir, '..', rel);
    const assetsRoot = path.resolve(__dir, '..', 'assets');
    if (!safeFile.startsWith(assetsRoot) || !fs.existsSync(safeFile)) {
      return res.status(404).json({ message: 'Attachment file unavailable' });
    }
    if (att.type) res.setHeader('Content-Type', att.type);
    res.setHeader('Content-Disposition', `attachment; filename="${String(att.name || 'document').replace(/"/g, '')}"`);
    return res.sendFile(safeFile);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};
