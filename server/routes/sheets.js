const express = require('express');
const Member = require('../models/Member');
const authMiddleware = require('../middleware/auth');
const {
  fetchSheetData,
  extractFileIdFromUrl,
  renameGoogleDriveFile,
} = require('../config/googleSheets');
const { formatDoctorName } = require('../utils/formatName');
const { assignMissingMembershipNumbers } = require('../services/membershipNumbers');
const { LIFETIME } = require('../config/membership');
const { inviteMembers } = require('../services/accounts');
const router = express.Router();

router.use(authMiddleware);

/**
 * Column mapping — maps Google Sheet headers to Member model fields
 * Uses exact match (after lowercasing + trimming)
 */
const COLUMN_MAP = {
  'full name': 'fullName',
  'name': 'fullName',
  'first name': '_firstName',
  'firstname': '_firstName',
  'last name': '_lastName',
  'lastname': '_lastName',
  'surname': '_lastName',
  'email': 'email',
  'email address': 'email',
  'phone': 'phone',
  'phone number': 'phone',
  'mobile': 'phone',
  'mobile number': 'phone',
  'qualification': 'qualification',
  'specialization': 'specialization',
  'specialty': 'specialization',
  'address': 'address',
  'membership': 'membershipType',
  'hobbies': 'hobbies',
  'profile pic': 'profilePicLink',
  // The form's "designation" is the job title at their workplace; the
  // association designation is set by the admin, never from the sheet
  'designation': 'jobTitle',
  'designation at primary association': 'jobTitle',
  'primary association': 'primaryAssociation',
  'primary association (gov/private, institution/lab)': 'primaryAssociation',
  'mmc no': 'mmcNumber',
  'laboratory attachments': 'labAttachments',
  'dob': 'dob',
  'sex': 'gender',
  'screenshot of payment': 'paymentScreenshot',
  'verified': '_verified',
};

/**
 * Check if a row is verified (the "Verified" column must contain "yes")
 */
function isRowVerified(row) {
  for (const key of Object.keys(row)) {
    if (key.toLowerCase().trim() === 'verified') {
      const val = (row[key] || '').toLowerCase().trim();
      return val === 'yes';
    }
  }
  return false;
}

/**
 * Rename payment screenshot file to person's name
 * Extracts file ID from Google Drive link and renames the file
 * @param {string} paymentScreenshotUrl - Google Drive link to the screenshot
 * @param {string} personName - Name to rename the file to
 * @returns {Promise<boolean>} - True if successful or if no URL provided
 */
async function renamePaymentScreenshot(paymentScreenshotUrl, personName) {
  if (!paymentScreenshotUrl || !personName) {
    return true; // Skip silently if no URL or name
  }

  try {
    const fileId = extractFileIdFromUrl(paymentScreenshotUrl);
    if (!fileId) {
      console.warn(
        `⚠️ Could not extract file ID from URL: ${paymentScreenshotUrl}`
      );
      return false;
    }

    // Get file extension by checking the original file
    // Default to .jpg if we can't determine
    const newFileName = `${personName}.jpg`;

    const renamed = await renameGoogleDriveFile(fileId, newFileName);
    return renamed;
  } catch (error) {
    console.error(`❌ Error renaming payment screenshot for ${personName}:`, error.message);
    return false;
  }
}

/**
 * Map raw sheet row to member fields.
 * Handles exact COLUMN_MAP matches + partial-match patterns for columns
 * whose headers vary (e.g. "Designation (Gov/Pvt)", "Laboratory Attachment-1").
 */
function mapRowToMember(row) {
  const member = {};

  Object.keys(row).forEach((key) => {
    const normalizedKey = key.toLowerCase().trim();

    // 1) Try exact match from COLUMN_MAP
    let modelField = COLUMN_MAP[normalizedKey];

    // 2) Partial-match fallbacks for columns with variable suffixes
    if (!modelField) {
      if (normalizedKey.startsWith('primary association')) {
        modelField = 'primaryAssociation';
      } else if (normalizedKey.startsWith('designation')) {
        modelField = 'jobTitle';
      } else if (normalizedKey.startsWith('special interest')) {
        modelField = 'specialInterests';
      } else if (normalizedKey.startsWith('laboratory attachment')) {
        // Combine all "Laboratory Attachment-N" columns into one field
        if (row[key] && row[key].trim()) {
          member.labAttachments = member.labAttachments
            ? member.labAttachments + ', ' + row[key].trim()
            : row[key].trim();
        }
        return; // handled — skip normal assignment
      }
    }

    if (modelField && row[key] && row[key].trim()) {
      member[modelField] = row[key].trim();
    }
  });

  // Build the formatted full name: "Dr. Lastname Firstname"
  member.fullName = formatDoctorName(member);

  // Clean up temporary fields that are not part of the Member model
  delete member._firstName;
  delete member._lastName;
  delete member._verified;

  return member;
}

const isBlank = (v) => v === undefined || v === null || String(v).trim() === '';

/**
 * What a sheet row may change on someone already in the database: only fields
 * that are still empty. Once a member has an account, their profile is theirs,
 * so an empty field may be deliberate and is left alone.
 */
function blanksToFill(existing, sheetValues) {
  if (existing.accountCreatedAt) return {};
  return Object.fromEntries(
    Object.entries(sheetValues).filter(([field]) => isBlank(existing[field]))
  );
}

/**
 * POST /api/sheets/sync
 * Fetch data from Google Sheet and import new members.
 * Only imports rows where the "Verified" column is "yes".
 * Existing members are never overwritten (see blanksToFill).
 */
router.post('/sync', async (req, res) => {
  try {
    // Check if Google Sheets is configured
    if (
      !process.env.GOOGLE_SHEET_ID ||
      !process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL
    ) {
      return res.status(400).json({
        success: false,
        message:
          'Google Sheets is not configured. Please set GOOGLE_SHEET_ID and service account credentials in .env',
      });
    }

    const sheetData = await fetchSheetData();

    if (sheetData.length === 0) {
      return res.json({
        success: true,
        message: 'No data found in Google Sheet.',
        data: { imported: 0, skipped: 0, errors: 0, unverified: 0 },
      });
    }

    let imported = 0;
    let alreadyMembers = 0;
    let filled = 0; // existing members who had empty fields filled in
    let errors = 0;
    let unverified = 0;
    const errorDetails = [];
    const processedMemberIds = []; // Track IDs of members present in the sheet
    const newMemberIds = []; // became members in this import: get an account invite

    // Collect every email/phone that appears anywhere in the sheet — verified or
    // not, valid or not — so a member is only deleted when their row is truly gone.
    const sheetEmails = new Set();
    const sheetPhones = new Set();
    for (const row of sheetData) {
      const { email, phone } = mapRowToMember(row);
      if (email) sheetEmails.add(email.toLowerCase());
      if (phone) sheetPhones.add(phone);
    }

    for (const row of sheetData) {
      try {
        // --- VERIFIED CHECK ---
        if (!isRowVerified(row)) {
          unverified++;
          continue;
        }

        const memberData = mapRowToMember(row);

        // Validate required fields
        if (!memberData.fullName || !memberData.email || !memberData.phone) {
          errors++;
          errorDetails.push({
            row,
            reason: 'Missing required fields (name, email, or phone)',
          });
          continue;
        }

        // Already in the database? sheetEmail still finds them after their
        // email and phone have been changed on the website.
        const sheetEmail = memberData.email.toLowerCase();
        const existing = await Member.findOne({
          $or: [{ email: sheetEmail }, { phone: memberData.phone }, { sheetEmail }],
        });

        if (existing) {
          // Rename payment screenshot if present
          if (memberData.paymentScreenshot) {
            await renamePaymentScreenshot(memberData.paymentScreenshot, memberData.fullName);
          }

          // A verified sheet row also approves a matching pending website sign-up
          const updates = blanksToFill(existing, memberData);
          await Member.updateOne(
            { _id: existing._id },
            {
              $set: {
                ...updates,
                sheetEmail,
                membershipType: LIFETIME, // the only membership offered
                approvalStatus: 'approved',
              },
            }
          );
          if (Object.keys(updates).length) filled++;
          processedMemberIds.push(existing._id);
          if (existing.approvalStatus === 'pending') newMemberIds.push(existing._id);
          alreadyMembers++;
          continue;
        }

        // Only Lifetime membership is offered
        memberData.membershipType = LIFETIME;

        // Rename payment screenshot if present
        if (memberData.paymentScreenshot) {
          await renamePaymentScreenshot(memberData.paymentScreenshot, memberData.fullName);
        }

        // Create new member
        const member = new Member({
          ...memberData,
          sheetEmail,
          membershipStartDate: new Date(),
          membershipEndDate: new Date(
            new Date().setFullYear(new Date().getFullYear() + 1)
          ),
          source: 'google_sheet',
        });

        await member.save();
        processedMemberIds.push(member._id);
        newMemberIds.push(member._id);
        imported++;
      } catch (rowError) {
        errors++;
        errorDetails.push({
          row,
          reason: rowError.message,
        });
      }
    }

    // Rows that approved an existing pending application were saved with
    // updateOne (no save hook), so number them here
    await assignMissingMembershipNumbers();

    // Welcome + "create your account" email for everyone who became a
    // member in this import (best effort; the admin can resend per member)
    const toInvite = newMemberIds.length
      ? await Member.find({ _id: { $in: newMemberIds } })
      : [];
    const invited = await inviteMembers(toInvite, req);

    // --- DELETION LOGIC ---
    // Remove google_sheet members whose email, phone AND original sheet email no longer appear in any
    // sheet row. Skipped entirely if no identifiers were read (e.g. renamed
    // headers), so a broken sheet can't wipe the database.
    let deletedCount = 0;
    if (sheetEmails.size > 0 || sheetPhones.size > 0) {
      const deleteResult = await Member.deleteMany({
        source: 'google_sheet',
        _id: { $nin: processedMemberIds },
        email: { $nin: [...sheetEmails] },
        phone: { $nin: [...sheetPhones] },
        sheetEmail: { $nin: [...sheetEmails] },
      });
      deletedCount = deleteResult.deletedCount;
    } else {
      console.warn('⚠️ Sheet sync: no emails or phones found in sheet — skipping deletion.');
    }

    res.json({
      success: true,
      message: `Sync complete. Imported: ${imported}, Already members: ${alreadyMembers} (empty details filled in: ${filled}), Deleted: ${deletedCount}, Unverified (skipped): ${unverified}, Errors: ${errors}, Account invites sent: ${invited}`,
      data: {
        imported,
        alreadyMembers,
        filled,
        invited,
        deleted: deletedCount,
        unverified,
        errors,
        totalInSheet: sheetData.length,
        errorDetails: errorDetails.slice(0, 10),
      },
    });
  } catch (error) {
    console.error('Sheet sync error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to sync Google Sheet: ' + error.message,
    });
  }
});

/**
 * GET /api/sheets/link
 * Address of the Google Sheet, for the admin panel's "Open Google Sheet"
 */
router.get('/link', (req, res) => {
  const id = (process.env.GOOGLE_SHEET_ID || '').trim();
  res.json({
    success: true,
    data: { url: id ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/edit` : '' },
  });
});

/**
 * GET /api/sheets/preview
 * Debug endpoint — returns raw column headers and first 3 rows from the sheet
 */
router.get('/preview', async (req, res) => {
  try {
    const sheetData = await fetchSheetData();
    const headers = sheetData.length > 0 ? Object.keys(sheetData[0]) : [];
    const sampleRows = sheetData.slice(0, 3);

    res.json({
      success: true,
      data: {
        totalRows: sheetData.length,
        headers,
        sampleRows,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to preview sheet: ' + error.message,
    });
  }
});

module.exports = router;
