import assert from 'node:assert/strict';
import {
  WFH_ADVANCE_DAYS,
  addCalendarDays,
  computeDisplayStatus,
  computeRemainingDays,
  datesOverlap,
  diffCalendarDays,
  formatDisplayDate,
  isValidYmd,
  normalizeYmd,
} from './utils/wfhHelpers.js';

// 1. Calendar date validation & normalization
assert.equal(isValidYmd('2027-01-08'), true);
assert.equal(isValidYmd('2027-02-29'), false); // 2027 is not a leap year
assert.equal(isValidYmd('2024-02-29'), true);
assert.equal(isValidYmd('invalid'), false);
assert.equal(normalizeYmd('2027-01-08T10:20:30Z'), '2027-01-08');

// 2. Mandatory 7-calendar-day advance policy
const today = '2027-01-01';
const minStartDate = addCalendarDays(today, WFH_ADVANCE_DAYS);
assert.equal(minStartDate, '2027-01-08');
assert.equal(diffCalendarDays(today, '2027-01-05') >= WFH_ADVANCE_DAYS, false);
assert.equal(diffCalendarDays(today, '2027-01-06') >= WFH_ADVANCE_DAYS, false);
assert.equal(diffCalendarDays(today, '2027-01-07') >= WFH_ADVANCE_DAYS, false);
assert.equal(diffCalendarDays(today, '2027-01-08') >= WFH_ADVANCE_DAYS, true);
assert.equal(diffCalendarDays(today, '2027-01-09') >= WFH_ADVANCE_DAYS, true);

// 3. Overlap detection
assert.equal(datesOverlap('2027-01-08', '2027-01-12', '2027-01-12', '2027-01-15'), true);
assert.equal(datesOverlap('2027-01-08', '2027-01-12', '2027-01-13', '2027-01-15'), false);

// 4. Remaining days & automatic expiration status
assert.equal(computeRemainingDays('2027-01-08', '2027-01-15', '2027-01-08'), 8);
assert.equal(computeRemainingDays('2027-01-08', '2027-01-15', '2027-01-15'), 1);
assert.equal(computeRemainingDays('2027-01-08', '2027-01-15', '2027-01-16'), 0);

assert.equal(
  computeDisplayStatus({ status: 'approved', startDate: '2027-01-08', endDate: '2027-01-15', extensionRequests: [] }, '2027-01-07'),
  'approved',
);
assert.equal(
  computeDisplayStatus({ status: 'approved', startDate: '2027-01-08', endDate: '2027-01-15', extensionRequests: [] }, '2027-01-08'),
  'active',
);
assert.equal(
  computeDisplayStatus({ status: 'approved', startDate: '2027-01-08', endDate: '2027-01-15', extensionRequests: [] }, '2027-01-16'),
  'expired',
);
assert.equal(
  computeDisplayStatus(
    {
      status: 'approved',
      startDate: '2027-01-08',
      endDate: '2027-01-15',
      extensionRequests: [{ status: 'pending', requestedEndDate: '2027-01-20' }],
    },
    '2027-01-08',
  ),
  'extension_pending',
);
assert.equal(formatDisplayDate('2027-01-08'), '08 Jan 2027');

// 5. Extension 7-day rule: approved 2027-01-08..2027-01-15 -> last valid extension request day is 2027-01-08
assert.equal(diffCalendarDays('2027-01-08', '2027-01-15') >= WFH_ADVANCE_DAYS, true);
assert.equal(diffCalendarDays('2027-01-09', '2027-01-15') >= WFH_ADVANCE_DAYS, false);

console.log('ALL_WFH_HELPER_TESTS_PASSED');
