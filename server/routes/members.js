const express = require('express');
const Member = require('../models/Member');
const authMiddleware = require('../middleware/auth');
const { exportToCSV } = require('../utils/csvExport');
const { RANKS } = require('../config/ranks');
const { ROLES } = require('../config/roles');
const {
  sendManualReminder,
  sendApprovalEmail,
} = require('../services/emailService');
const router = express.Router();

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
 * GET /api/members/ranks
 * Configured ranks, highest priority first (for the admin rank picker)
 */
router.get('/ranks', (req, res) => {
  res.json({ success: true, data: RANKS });
});

/**
 * GET /api/members/roles
 * Configured roles (for the admin role picker)
 */
router.get('/roles', (req, res) => {
  res.json({ success: true, data: ROLES });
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
      page = 1,
      limit = 20,
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = req.query;

    const query = {};

    // Search by name, email, or specialization
    if (search) {
      query.$or = [
        { fullName: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
        { specialization: { $regex: search, $options: 'i' } },
      ];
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
      query.specialization = { $regex: specialization, $options: 'i' };
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const sortObj = { [sortBy]: sortOrder === 'asc' ? 1 : -1 };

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
 * Create new member
 */
router.post('/', async (req, res) => {
  try {
    const {
      fullName,
      email,
      phone,
      qualification,
      specialization,
      address,
      membershipStartDate,
      membershipEndDate,
      notes,
    } = req.body;

    if (!fullName || !email || !phone) {
      return res.status(400).json({
        success: false,
        message: 'Name, email and phone are required.',
      });
    }

    // Optional profile fields from the Add Member form
    const extra = {};
    for (const field of [
      'designation',
      'primaryAssociation',
      'mmcNumber',
      'labAttachments',
      'hobbies',
      'specialInterests',
      'dob',
      'gender',
    ]) {
      if (typeof req.body[field] === 'string') extra[field] = req.body[field].trim();
    }
    if (/^https?:\/\//i.test(req.body.paymentScreenshot || '')) {
      extra.paymentScreenshot = req.body.paymentScreenshot.trim();
    }

    // Check for duplicate email or phone
    const existing = await Member.findOne({
      $or: [{ email: email.toLowerCase() }, { phone }],
    });

    if (existing) {
      const field = existing.email === email.toLowerCase() ? 'email' : 'phone';
      return res.status(409).json({
        success: false,
        message: `A member with this ${field} already exists.`,
      });
    }

    const member = new Member({
      fullName,
      email,
      phone,
      qualification,
      specialization,
      address,
      membershipStartDate: membershipStartDate || new Date(),
      membershipEndDate,
      notes,
      ...extra,
      source: 'manual',
    });

    await member.save();

    res.status(201).json({
      success: true,
      message: 'Member created successfully.',
      data: member,
    });
  } catch (error) {
    console.error('Create member error:', error);
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'A member with this email or phone already exists.',
      });
    }
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to create member.',
    });
  }
});

/**
 * PUT /api/members/:id
 * Update member
 */
router.put('/:id', async (req, res) => {
  try {
    const member = await Member.findById(req.params.id);
    if (!member) {
      return res
        .status(404)
        .json({ success: false, message: 'Member not found.' });
    }

    const allowedFields = [
      'fullName',
      'email',
      'phone',
      'qualification',
      'specialization',
      'address',
      'membershipStartDate',
      'membershipEndDate',
      'membershipStatus',
      'notes',
      'designation',
      'primaryAssociation',
      'mmcNumber',
      'labAttachments',
      'hobbies',
      'specialInterests',
      'dob',
      'gender',
      'paymentScreenshot',
      'rank',
      'role',
      'customRole',
      'membershipNumber',
    ];

    if (
      req.body.role !== undefined &&
      req.body.role !== member.role && // keep a role that was later removed from the list
      !ROLES.includes(req.body.role)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Unknown role. Roles are set in server/config/roles.js.',
      });
    }

    // Payment screenshot: the form can only set a link (which replaces the
    // current screenshot); anything that isn't an http(s) link is ignored
    if (req.body.paymentScreenshot !== undefined) {
      const link = String(req.body.paymentScreenshot).trim();
      if (!/^https?:\/\//i.test(link) || link.length > 2000) {
        delete req.body.paymentScreenshot;
      } else {
        req.body.paymentScreenshot = link;
      }
    }

    if (req.body.customRole !== undefined && String(req.body.customRole).length > 100) {
      return res.status(400).json({
        success: false,
        message: 'Custom role is too long (max 100 characters).',
      });
    }

    // Membership number: blank keeps the current one; otherwise a positive
    // whole number that no other member has
    if (req.body.membershipNumber === '' || req.body.membershipNumber === null) {
      delete req.body.membershipNumber;
    } else if (req.body.membershipNumber !== undefined) {
      const n = Number(req.body.membershipNumber);
      if (!Number.isInteger(n) || n < 1) {
        return res.status(400).json({
          success: false,
          message: 'Membership number must be a whole number of 1 or more.',
        });
      }
      if (n !== member.membershipNumber) {
        const holder = await Member.findOne({ membershipNumber: n }).select('fullName').lean();
        if (holder) {
          return res.status(409).json({
            success: false,
            message: `Membership number ${n} already belongs to ${holder.fullName}.`,
          });
        }
      }
      req.body.membershipNumber = n;
    }

    if (
      req.body.rank !== undefined &&
      req.body.rank !== '' &&
      req.body.rank !== member.rank && // keep a rank that was later removed from the list
      !RANKS.includes(req.body.rank)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Unknown rank. Ranks are set in server/config/ranks.js.',
      });
    }

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        member[field] = req.body[field];
      }
    });

    await member.save();

    res.json({
      success: true,
      message: 'Member updated successfully.',
      data: member,
    });
  } catch (error) {
    console.error('Update member error:', error);
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'A member with this email or phone already exists.',
      });
    }
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to update member.',
    });
  }
});

/**
 * DELETE /api/members/:id
 * Delete member
 */
router.delete('/:id', async (req, res) => {
  try {
    const member = await Member.findByIdAndDelete(req.params.id);
    if (!member) {
      return res
        .status(404)
        .json({ success: false, message: 'Member not found.' });
    }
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

    // Welcome email is best-effort: approval stands even if email isn't configured
    let emailSent = true;
    try {
      await sendApprovalEmail(member);
    } catch (emailErr) {
      emailSent = false;
      console.error('Approval email failed:', emailErr.message);
    }

    res.json({
      success: true,
      message: emailSent
        ? `${member.fullName} approved and notified by email.`
        : `${member.fullName} approved (welcome email could not be sent).`,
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
      message: 'Failed to send reminder. Check email configuration.',
    });
  }
});

module.exports = router;
