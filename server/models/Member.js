const mongoose = require('mongoose');
const { ALL_MEMBERSHIP_TYPES, LIFETIME } = require('../config/membership');

const memberSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      trim: true,
      lowercase: true,
      match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email'],
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      unique: true,
      trim: true,
    },
    qualification: {
      type: String,
      trim: true,
      default: '',
    },
    specialization: {
      type: String,
      trim: true,
      default: '',
    },
    address: {
      type: String,
      trim: true,
      default: '',
    },
    membershipStartDate: {
      type: Date,
      default: Date.now,
    },
    membershipEndDate: {
      type: Date,
      default: function () {
        // Default: 1 year from start
        const d = new Date();
        d.setFullYear(d.getFullYear() + 1);
        return d;
      },
    },
    membershipStatus: {
      type: String,
      enum: ['active', 'expired', 'pending_renewal'],
      default: 'active',
    },
    membershipType: {
      type: String,
      enum: ALL_MEMBERSHIP_TYPES, // Temporary is legacy only (see config/membership.js)
      default: LIFETIME,
    },
    profilePhoto: {
      type: String,
      default: '',
    },
    profilePicLink: {
      type: String,
      default: '',
    },
    // Sequential number given when the member is approved; never reused.
    // Pending applicants have none.
    membershipNumber: {
      type: Number,
      default: null,
      min: 1,
    },
    // Free-text title given by the president, e.g. "CME Coordinator 2026"
    customRole: {
      type: String,
      default: '',
      trim: true,
      maxlength: 100,
    },
    // Position in the association (see config/designations.js); decides the
    // order of the public Members page. Everyone starts as "Member".
    designation: {
      type: String,
      default: 'Member',
      trim: true,
    },
    // Job title at their workplace (the Google Form's "Designation at primary association")
    jobTitle: {
      type: String,
      default: '',
      trim: true,
    },
    primaryAssociation: {
      type: String,
      default: '',
      trim: true,
    },
    mmcNumber: {
      type: String,
      default: '',
      trim: true,
    },
    labAttachments: {
      type: String,
      default: '',
      trim: true,
    },
    hobbies: {
      type: String,
      default: '',
    },
    specialInterests: {
      type: String,
      default: '',
    },
    dob: {
      type: String,
      default: '',
    },
    gender: {
      type: String,
      default: '',
    },
    paymentScreenshot: {
      type: String,
      default: '',
    },
    notes: {
      type: String,
      default: '',
    },
    // ---- Member account (login) ----
    // bcrypt hash; empty until the member sets a password from their invite
    passwordHash: {
      type: String,
      default: '',
      select: false,
    },
    passwordChangedAt: { type: Date, default: null }, // logins from before this no longer count
    accountCreatedAt: {
      type: Date,
      default: null,
    },
    // One-time link codes are stored hashed (sha256); the email holds the
    // plain code. 'invite' sets the first password, 'reset' replaces it.
    accountToken: {
      type: String,
      default: '',
      select: false,
    },
    accountTokenType: {
      type: String,
      enum: ['', 'invite', 'reset'],
      default: '',
      select: false,
    },
    accountTokenExpires: {
      type: Date,
      default: null,
      select: false,
    },
    accountInviteSentAt: {
      type: Date,
      default: null,
    },
    lastReminderSent: {
      type: Date,
      default: null,
    },
    // Email in this member's Google Sheet row: links the two even after the
    // email or phone is changed on the website
    sheetEmail: {
      type: String,
      default: '',
      lowercase: true,
      trim: true,
    },
    source: {
      type: String,
      enum: ['manual', 'google_sheet', 'website'],
      default: 'manual',
    },
    // Website sign-ups start as 'pending' until an admin approves them.
    // Pending applicants are hidden from the public directory, stats and emails.
    approvalStatus: {
      type: String,
      enum: ['approved', 'pending'],
      default: 'approved',
    },
  },
  {
    timestamps: true,
  }
);

// Approved members get the next membership number automatically
memberSchema.pre('save', async function () {
  if (this.approvalStatus === 'pending' || this.membershipNumber != null) return;
  // required lazily: the service needs this model to exist first
  const { nextMembershipNumber } = require('../services/membershipNumbers');
  this.membershipNumber = await nextMembershipNumber();
});

// Pre-save hook to auto-update membership status
memberSchema.pre('save', function (next) {
  // Lifetime memberships never expire
  if (this.membershipType === LIFETIME) {
    this.membershipStatus = 'active';
    return next();
  }
  const now = new Date();
  if (this.membershipEndDate) {
    const endDate = new Date(this.membershipEndDate);
    const daysUntilExpiry = Math.ceil(
      (endDate - now) / (1000 * 60 * 60 * 24)
    );

    if (daysUntilExpiry < 0) {
      this.membershipStatus = 'expired';
    } else if (daysUntilExpiry <= 30) {
      this.membershipStatus = 'pending_renewal';
    } else {
      this.membershipStatus = 'active';
    }
  }
  next();
});

// Unique when set; pending applicants (null) are not indexed
memberSchema.index(
  { membershipNumber: 1 },
  { unique: true, partialFilterExpression: { membershipNumber: { $type: 'number' } } }
);

// Index for search
memberSchema.index({ fullName: 'text', email: 'text', specialization: 'text' });

const Member = mongoose.model('Member', memberSchema);

module.exports = Member;
