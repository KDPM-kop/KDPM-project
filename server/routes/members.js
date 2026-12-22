const express = require('express');
const Member = require('../models/Member');
const authMiddleware = require('../middleware/auth');
const { exportToCSV } = require('../utils/csvExport');
const { DESIGNATIONS } = require('../config/designations');
const { readMemberInput } = require('../utils/memberInput');
const {
  sendManualReminder,
  describeEmailError,
} = require('../services/emailService');
const { sendInvite, sendReset } = require('../services/accounts');
const { rememberRemoval } = require('../services/sheetWriteBack');
const router = express.Router();

const SORTABLE = ['createdAt', 'fullName', 'email', 'membershipNumber', 'membershipStatus', 'membershipEndDate', 'designation'];

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Approved members only (older records have no approvalStatus, so use $ne)
const NOT_PENDING = { approvalStatus: { $ne: 'pending' } };

// All routes require auth
router.use(authMiddleware);

/**
 * GET /api/members/stats
 * Dashboard statistics
 */
router.get('/stats', async (req, res) => {
  try {
    const now = new Date();

    const [total, active, expired, pendingRenewal, pendingApproval, recentMembers] =
      await Promise.all([
        Member.countDocuments(NOT_PENDING),
        Member.countDocuments({ ...NOT_PENDING, membershipStatus: 'active' }),
        Member.countDocuments({ ...NOT_PENDING, membershipStatus: 'expired' }),
        Member.countDocuments({ ...NOT_PENDING, membershipStatus: 'pending_renewal' }),
        Member.countDocuments({ approvalStatus: 'pending' }),
        Member.find(NOT_PENDING)
          .sort({ createdAt: -1 })
          .limit(5)
          .select('fullName email specialization membershipStatus createdAt'),
      ]);

    // Monthly registrations (last 6 months)
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const monthlyData = await Member.aggregate([
      { $match: { ...NOT_PENDING, createdAt: { $gte: sixMonthsAgo } } },
      {
        $group: {
          _id: {
            year: { $year: '$createdAt' },
            month: { $month: '$createdAt' },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } },
    ]);

    res.json({
      success: true,
      data: {
        total,
        active,
        expired,
        pendingRenewal,
        pendingApproval,
        recentMembers,
        monthlyData,
      },
    });
  } catch (error) {
    console.error('Stats error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch stats.' });
  }
});

/**
 * GET /api/members/designations
 * Designations in order, highest first (for the admin designation picker)
 */
router.get('/designations', (req, res) => {
  res.json({ success: true, data: DESIGNATIONS });
});

/**
 * GET /api/members/export/csv
 * Export all members to CSV
 */
router.get('/export/csv', async (req, res) => {
  try {
    const members = await Member.find(NOT_PENDING)
      .sort({ membershipNumber: 1, createdAt: 1 })
      .lean();
    const csv = exportToCSV(members);

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename=members_${Date.now()}.csv`
    );
    res.send(csv);
  } catch (error) {
    console.error('CSV export error:', error);
    res
      .status(500)
      .json({ success: false, message: 'Failed to export CSV.' });
  }
});

/**
 * GET /api/members
 * List all members with search, filter, pagination
 * Query params: search, status, page, limit, sortBy, sortOrder
 */
router.get('/', async (req, res) => {
  try {
    const {
      search,
      status,
      specialization,
      designation,
      page = 1,
      limit = 20,
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = req.query;

    const query = {};

    // Search by name, email, phone, specialization or membership number
    if (search) {
      const pattern = { $regex: escapeRegex(String(search).trim()), $options: 'i' };
      query.$or = [
        { fullName: pattern },
        { email: pattern },
        { phone: pattern },
        { specialization: pattern },
      ];
      const asNumber = Number(String(search).trim().replace(/^#|^no\.?\s*/i, ''));
      if (Number.isInteger(asNumber) && asNumber > 0) {
        query.$or.push({ membershipNumber: asNumber });
      }
    }

    // Filter by status. 'pending_approval' lists website applications awaiting
    // review; every other view shows approved members only.
    if (status === 'pending_approval') {
      query.approvalStatus = 'pending';
    } else {
      Object.assign(query, NOT_PENDING);
      if (status && status !== 'all') {
        query.membershipStatus = status;
      }
    }

    // Filter by specialization
    if (specialization) {
      query.specialization = { $regex: escapeRegex(specialization), $options: 'i' };
    }

    // Filter by designation
    if (designation && DESIGNATIONS.includes(designation)) {
      query.designation = designation;
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const sortField = SORTABLE.includes(sortBy) ? sortBy : 'createdAt';
    const sortObj = { [sortField]: sortOrder === 'asc' ? 1 : -1 };

    const [members, total] = await Promise.all([
      Member.find(query)
        .sort(sortObj)
        .skip(skip)
        .limit(parseInt(limit))
        .select('-paymentScreenshot -profilePhoto') // large images, not needed in the list
        .lean(),
      Member.countDocuments(query),
    ]);

    res.json({
      success: true,
      data: {
        members,
        pagination: {
          total,
          page: parseInt(page),
          limit: parseInt(limit),
          pages: Math.ceil(total / parseInt(limit)),
        },
      },
    });
  } catch (error) {
    console.error('List members error:', error);
    res
      .status(500)
      .json({ success: false, message: 'Failed to fetch members.' });
  }
});

/**
 * GET /api/members/:id
 * Get single member
 */
router.get('/:id', async (req, res) => {
  try {
    const member = await Member.findById(req.params.id);
    if (!member) {
      return res
        .status(404)
        .json({ success: false, message: 'Member not found.' });
    }
    res.json({ success: true, data: member });
  } catch (error) {
    console.error('Get member error:', error);
    res
      .status(500)
      .json({ success: false, message: 'Failed to fetch member.' });
  }
});

/**
 * POST /api/members
 * Add a member (admin). Approved straight away, so they get a membership
 * number automatically unless one is given.
 */
router.post('/', async (req, res) => {
  try {
    const { data, status, error } = await readMemberInput(req.body || {});
    if (error) return res.status(status).json({ success: false, message: error });

    const existing = await Member.findOne({
      $or: [{ email: data.email }, { phone: data.phone }],
    });
    if (existing) {
      const field = existing.email === data.email ? 'email' : 'phone';
      return res.status(409).json({
        success: false,
        message: `A member with this ${field} already exists.`,
      });
    }

    const member = new Member({
      ...data,
      membershipStartDate: data.membershipStartDate || new Date(),
      source: 'manual',
    });
    await member.save();

    let invited = true;
    let emailProblem = '';
    try {
      await sendInvite(member, req);
    } catch (emailErr) {
      invited = false;
      emailProblem = describeEmailError(emailErr);
      console.error('Account invite email failed:', emailErr.message);
    }

    res.status(201).json({
      success: true,
      message:
        `Member added${member.membershipNumber ? ` as No. ${member.membershipNumber}` : ''}. ` +
        (invited ? 'Account invite emailed.' : `The account invite was not sent. ${emailProblem}`),
      data: member,
    });
  } catch (error) {
    console.error('Create member error:', error);
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'A member with this email, phone or membership number already exists.',
      });
    }
    res.status(500).json({ success: false, message: error.message || 'Failed to create member.' });
  }
});

/**
 * PUT /api/members/:id
 * Update a member (admin). Accepts the same fields as POST.
 */
router.put('/:id', async (req, res) => {
  try {
    const member = await Member.findById(req.params.id);
    if (!member) {
      return res.status(404).json({ success: false, message: 'Member not found.' });
    }

    const { data, status, error } = await readMemberInput(req.body || {}, member);
    if (error) return res.status(status).json({ success: false, message: error });

    if (data.email || data.phone) {
      const clash = await Member.findOne({
        _id: { $ne: member._id },
        $or: [
          ...(data.email ? [{ email: data.email }] : []),
          ...(data.phone ? [{ phone: data.phone }] : []),
        ],
      }).select('email');
      if (clash) {
        const field = data.email && clash.email === data.email ? 'email' : 'phone';
        return res.status(409).json({
          success: false,
          message: `Another member already has this ${field}.`,
        });
      }
    }

    Object.assign(member, data);
    await member.save();

    res.json({ success: true, message: 'Member updated successfully.', data: member });
  } catch (error) {
    console.error('Update member error:', error);
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'A member with this email, phone or membership number already exists.',
      });
    }
    res.status(500).json({ success: false, message: error.message || 'Failed to update member.' });
  }
});

/**
 * DELETE /api/members/:id
 * Delete member
 */
router.delete('/:id', async (req, res) => {
  try {
    const member = await Member.findById(req.params.id);
    if (!member) {
      return res
        .status(404)
        .json({ success: false, message: 'Member not found.' });
    }
    // First, so the Google Sheet sync can't bring them back
    if (member.approvalStatus !== 'pending') await rememberRemoval(member);
    await member.deleteOne();
    res.json({ success: true, message: 'Member deleted successfully.' });
  } catch (error) {
    console.error('Delete member error:', error);
    res
      .status(500)
      .json({ success: false, message: 'Failed to delete member.' });
  }
});

/**
 * POST /api/members/:id/approve
 * Approve a pending website application. Membership runs one year from today.
 */
router.post('/:id/approve', async (req, res) => {
  try {
    const member = await Member.findById(req.params.id);
    if (!member) {
      return res
        .status(404)
        .json({ success: false, message: 'Member not found.' });
    }
    if (member.approvalStatus !== 'pending') {
      return res
        .status(400)
        .json({ success: false, message: 'This member is already approved.' });
    }

    const start = new Date();
    const end = new Date(start);
    end.setFullYear(end.getFullYear() + 1);

    member.approvalStatus = 'approved';
    member.membershipStartDate = start;
    member.membershipEndDate = end;
    await member.save();

    // Welcome email with the "create your account" link (best effort:
    // the approval stands even if email isn't working)
    let emailSent = true;
    let emailProblem = '';
    try {
      await sendInvite(member, req);
    } catch (emailErr) {
      emailSent = false;
      emailProblem = describeEmailError(emailErr);
      console.error('Approval / account invite email failed:', emailErr.message);
    }

    res.json({
      success: true,
      message: emailSent
        ? `${member.fullName} approved as No. ${member.membershipNumber}. Account invite emailed.`
        : `${member.fullName} approved as No. ${member.membershipNumber}, but the email was not sent. ${emailProblem} Use "Send account invite" on their page later.`,
      data: member,
    });
  } catch (error) {
    console.error('Approve member error:', error);
    res
      .status(500)
      .json({ success: false, message: 'Failed to approve member.' });
  }
});

/**
 * POST /api/members/:id/send-invite
 * (Re)send the "create your account" email to an approved member who
 * doesn't have an account yet. A new link replaces any earlier one.
 */
router.post('/:id/send-invite', async (req, res) => {
  try {
    const member = await Member.findById(req.params.id).select('+passwordHash');
    if (!member) return res.status(404).json({ success: false, message: 'Member not found.' });
    if (member.approvalStatus === 'pending') {
      return res.status(400).json({ success: false, message: 'Approve the application first; the invite is sent on approval.' });
    }
    if (member.passwordHash) {
      return res.status(409).json({
        success: false,
        message: `${member.fullName} already has an account. Send a password reset instead.`,
      });
    }
    await sendInvite(member, req, { welcome: false });
    res.json({ success: true, message: `Account invite sent to ${member.email}.` });
  } catch (error) {
    console.error('Send invite error:', error);
    res.status(500).json({ success: false, message: `Invite not sent. ${describeEmailError(error)}` });
  }
});

/**
 * POST /api/members/:id/send-reset
 * Email a password reset link to a member who already has an account.
 */
router.post('/:id/send-reset', async (req, res) => {
  try {
    const member = await Member.findById(req.params.id).select('+passwordHash');
    if (!member) return res.status(404).json({ success: false, message: 'Member not found.' });
    if (!member.passwordHash) {
      return res.status(400).json({ success: false, message: `${member.fullName} has no account yet. Send an account invite instead.` });
    }
    await sendReset(member, req);
    res.json({ success: true, message: `Password reset link sent to ${member.email}.` });
  } catch (error) {
    console.error('Send reset error:', error);
    res.status(500).json({ success: false, message: `Reset link not sent. ${describeEmailError(error)}` });
  }
});

/**
 * POST /api/members/:id/send-reminder
 * Manually send reminder email to a member
 */
router.post('/:id/send-reminder', async (req, res) => {
  try {
    const member = await Member.findById(req.params.id);
    if (!member) {
      return res
        .status(404)
        .json({ success: false, message: 'Member not found.' });
    }

    await sendManualReminder(member);

    member.lastReminderSent = new Date();
    await member.save();

    res.json({
      success: true,
      message: `Reminder sent to ${member.email} successfully.`,
    });
  } catch (error) {
    console.error('Send reminder error:', error);
    res.status(500).json({
      success: false,
      message: `Reminder not sent. ${describeEmailError(error)}`,
    });
  }
});

module.exports = router;
