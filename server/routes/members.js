const express = require('express');
const Member = require('../models/Member');
const authMiddleware = require('../middleware/auth');
const { exportToCSV } = require('../utils/csvExport');
const { DESIGNATIONS, DEFAULT_DESIGNATION } = require('../config/designations');
const {
  sendManualReminder,
  sendApprovalEmail,
} = require('../services/emailService');
const router = express.Router();

// Editable text fields and their maximum lengths (admin form)
const TEXT_FIELDS = {
  fullName: 200,
  email: 200,
  phone: 20,
  gender: 20,
  dob: 30,
  address: 500,
  qualification: 200,
  specialization: 200,
  mmcNumber: 50,
  jobTitle: 200,
  primaryAssociation: 300,
  labAttachments: 500,
  customRole: 100,
  specialInterests: 1000,
  hobbies: 1000,
  notes: 2000,
};
const GENDERS = ['Male', 'Female', 'Other'];
const MEMBERSHIP_TYPES = ['Lifetime Membership', 'Temporary Membership'];
const IMAGE_DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMAGE_CHARS = 1.5 * 1024 * 1024;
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
 * Read and check the member fields sent by the admin form. Add and Edit use
 * this same function, so both accept exactly the same fields.
 * Returns { data } with the fields to save, or { status, error }.
 */
async function readMemberInput(body, existing = null) {
  const data = {};
  const str = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());

  for (const [field, max] of Object.entries(TEXT_FIELDS)) {
    if (body[field] === undefined) continue;
    const value = str(body[field]);
    if (value.length > max) {
      return { status: 400, error: `${field} is too long (max ${max} characters).` };
    }
    data[field] = value;
  }

  // required on add, and can't be blanked on edit
  for (const [field, label] of [['fullName', 'Full name'], ['email', 'Email'], ['phone', 'Phone']]) {
    if ((existing ? data[field] === '' : !data[field])) {
      return { status: 400, error: `${label} is required.` };
    }
  }
  if (data.email) {
    data.email = data.email.toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(data.email)) return { status: 400, error: 'Please enter a valid email.' };
  }

  if (data.gender && !GENDERS.includes(data.gender) && data.gender !== existing?.gender) {
    return { status: 400, error: `Gender must be one of: ${GENDERS.join(', ')}.` };
  }

  if (body.designation !== undefined) {
    data.designation = str(body.designation) || DEFAULT_DESIGNATION;
    if (!DESIGNATIONS.includes(data.designation)) {
      return { status: 400, error: `Designation must be one of: ${DESIGNATIONS.join(', ')}.` };
    }
  }

  if (body.membershipType !== undefined) {
    if (!MEMBERSHIP_TYPES.includes(body.membershipType)) {
      return { status: 400, error: `Membership type must be one of: ${MEMBERSHIP_TYPES.join(', ')}.` };
    }
    data.membershipType = body.membershipType;
  }

  for (const field of ['membershipStartDate', 'membershipEndDate']) {
    if (body[field] === undefined || body[field] === '') continue;
    const d = new Date(body[field]);
    if (Number.isNaN(d.getTime())) return { status: 400, error: `Invalid ${field}.` };
    data[field] = d;
  }

  // Membership number: blank = automatic (add) / unchanged (edit)
  if (body.membershipNumber !== undefined && body.membershipNumber !== '' && body.membershipNumber !== null) {
    const n = Number(body.membershipNumber);
    if (!Number.isInteger(n) || n < 1) {
      return { status: 400, error: 'Membership number must be a whole number of 1 or more.' };
    }
    if (!existing || n !== existing.membershipNumber) {
      const holder = await Member.findOne({ membershipNumber: n }).select('fullName').lean();
      if (holder) {
        return { status: 409, error: `Membership number ${n} already belongs to ${holder.fullName}.` };
      }
    }
    data.membershipNumber = n;
  }

  // Payment screenshot: a link replaces the current one; anything else is ignored
  if (body.paymentScreenshot !== undefined) {
    const link = str(body.paymentScreenshot);
    if (/^https?:\/\//i.test(link) && link.length <= 2000) data.paymentScreenshot = link;
  }

  // Profile photo: resized image from the form, or '' to remove
  if (body.profilePhoto !== undefined) {
    if (body.profilePhoto === '') {
      data.profilePhoto = '';
    } else if (typeof body.profilePhoto !== 'string' || !IMAGE_DATA_URL.test(body.profilePhoto)) {
      return { status: 400, error: 'Profile photo must be a JPG, PNG or WebP image.' };
    } else if (body.profilePhoto.length > MAX_IMAGE_CHARS) {
      return { status: 400, error: 'Profile photo is too large.' };
    } else {
      data.profilePhoto = body.profilePhoto;
    }
  }

  return { data };
}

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

    res.status(201).json({
      success: true,
      message: `Member added${member.membershipNumber ? ` as No. ${member.membershipNumber}` : ''}.`,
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
