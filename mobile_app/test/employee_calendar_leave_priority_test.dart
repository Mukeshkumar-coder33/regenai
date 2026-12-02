import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:regen_mobile/features/attendance/data/attendance_model.dart';
import 'package:regen_mobile/features/attendance/data/work_schedule_model.dart';
import 'package:regen_mobile/features/calendar/presentation/calendar_view.dart';
import 'package:regen_mobile/features/dashboard/data/leave_model.dart';

void main() {
  const weeklyOffColor = Color(0xFF475569);
  const leaveColor = Color(0xFF2563EB);
  const absentColor = Color(0xFFEF4444);

  final startMonth = DateTime(2026, 1, 1);
  final today = DateTime(2026, 12, 2);

  Color? evaluateDay({
    required DateTime day,
    required WorkScheduleModel schedule,
    required List<LeaveModel> allLeaves,
    AttendanceModel? att,
    bool isHoliday = false,
  }) {
    final dayLeaves = allLeaves
        .where((l) => CalendarView.isDateInLeaveRange(day, l.startDate, l.endDate))
        .toList();
    final res = CalendarView.resolveDayStatus(
      dayDate: day,
      startMonthDate: startMonth,
      today: today,
      isNonWorking: schedule.isWeeklyOff(day),
      isHoliday: isHoliday,
      leaves: dayLeaves,
      att: att,
    );
    return res.primaryColor;
  }

  group('Employee Calendar Approved Leave & Weekly Off Color Priority', () {
    test('1. Approved leave without weekly offs renders Leave color on every date', () {
      const schedule = WorkScheduleModel(workingDaysPerWeek: 7, weeklyOffDays: []);
      const leave = LeaveModel(
        id: 'l1',
        userId: 'ramesh',
        startDate: '2026-01-12',
        endDate: '2026-01-14',
        status: 'approved',
      );

      for (var d = 12; d <= 14; d++) {
        expect(
          evaluateDay(day: DateTime(2026, 1, d), schedule: schedule, allLeaves: [leave]),
          leaveColor,
        );
      }
      expect(
        evaluateDay(day: DateTime(2026, 1, 11), schedule: schedule, allLeaves: [leave]),
        absentColor,
      );
      expect(
        evaluateDay(day: DateTime(2026, 1, 15), schedule: schedule, allLeaves: [leave]),
        absentColor,
      );
    });

    test('2. Approved leave containing 1 weekly off keeps Weekly Off priority', () {
      const schedule = WorkScheduleModel(workingDaysPerWeek: 6, weeklyOffDays: [0]); // Sunday
      const leave = LeaveModel(
        id: 'l2',
        userId: 'ramesh',
        startDate: '2026-01-24', // Sat
        endDate: '2026-01-26', // Mon (Jan 25 is Sun)
        status: 'approved',
      );

      expect(evaluateDay(day: DateTime(2026, 1, 24), schedule: schedule, allLeaves: [leave]), leaveColor);
      expect(evaluateDay(day: DateTime(2026, 1, 25), schedule: schedule, allLeaves: [leave]), weeklyOffColor);
      expect(evaluateDay(day: DateTime(2026, 1, 26), schedule: schedule, allLeaves: [leave]), leaveColor);
    });

    test('3 & 4. Ramesh approved leave Jan 26 to Feb 3 (2 months, 2 weekly offs)', () {
      // 5-day week (Sat=6, Sun=0): Jan 26 (Mon) .. Feb 3 (Tue) has Jan 31 (Sat) & Feb 1 (Sun)
      const schedule = WorkScheduleModel(workingDaysPerWeek: 5, weeklyOffDays: [0, 6]);
      const rameshLeave = LeaveModel(
        id: 'l3',
        userId: 'ramesh',
        startDate: '2026-01-26',
        endDate: '2026-02-03',
        status: 'approved',
      );

      final expectedWeeklyOffs = {DateTime(2026, 1, 31), DateTime(2026, 2, 1)};
      var cursor = DateTime(2026, 1, 26);
      final end = DateTime(2026, 2, 3);
      var offCount = 0;
      var leaveCount = 0;

      while (!cursor.isAfter(end)) {
        final color = evaluateDay(day: cursor, schedule: schedule, allLeaves: [rameshLeave]);
        expect(color, isNot(absentColor), reason: 'Approved leave day $cursor must never be red');
        if (expectedWeeklyOffs.contains(cursor)) {
          expect(color, weeklyOffColor);
          offCount++;
        } else {
          expect(color, leaveColor);
          leaveCount++;
        }
        cursor = cursor.add(const Duration(days: 1));
      }

      expect(offCount, 2);
      expect(leaveCount, 7);
    });

    test('5. Approved leave spanning two different years (Dec 29 to Jan 2) & UTC ISO strings', () {
      const schedule = WorkScheduleModel(workingDaysPerWeek: 6, weeklyOffDays: [0]); // Sunday
      const yearSpanLeave = LeaveModel(
        id: 'l5',
        userId: 'ramesh',
        startDate: '2025-12-29T00:00:00.000Z',
        endDate: '2026-01-02T00:00:00.000Z',
        status: 'approved',
      );

      expect(
        evaluateDay(day: DateTime(2025, 12, 29), schedule: schedule, allLeaves: [yearSpanLeave]),
        leaveColor,
      );
      expect(
        evaluateDay(day: DateTime(2025, 12, 31), schedule: schedule, allLeaves: [yearSpanLeave]),
        leaveColor,
      );
      expect(
        evaluateDay(day: DateTime(2026, 1, 1), schedule: schedule, allLeaves: [yearSpanLeave]),
        leaveColor,
      );
      expect(
        evaluateDay(day: DateTime(2026, 1, 2), schedule: schedule, allLeaves: [yearSpanLeave]),
        leaveColor,
      );
      expect(
        evaluateDay(day: DateTime(2026, 1, 3), schedule: schedule, allLeaves: [yearSpanLeave]),
        absentColor,
      );
    });

    test('6. Rejected leave does not appear as approved leave', () {
      const schedule = WorkScheduleModel(workingDaysPerWeek: 5, weeklyOffDays: [0, 6]);
      const rejected = LeaveModel(
        id: 'l6',
        userId: 'ramesh',
        startDate: '2026-03-02',
        endDate: '2026-03-04',
        status: 'rejected',
      );

      final color = evaluateDay(day: DateTime(2026, 3, 3), schedule: schedule, allLeaves: [rejected]);
      expect(color, isNot(leaveColor));
      expect(color, absentColor);
    });

    test('7. Pending leave retains existing absent behavior', () {
      const schedule = WorkScheduleModel(workingDaysPerWeek: 5, weeklyOffDays: [0, 6]);
      const pending = LeaveModel(
        id: 'l7',
        userId: 'ramesh',
        startDate: '2026-03-10',
        endDate: '2026-03-11',
        status: 'pending',
      );

      final color = evaluateDay(day: DateTime(2026, 3, 10), schedule: schedule, allLeaves: [pending]);
      expect(color, absentColor);
    });

    test('8. Normal absent days remain red and Present remains uncolored', () {
      const schedule = WorkScheduleModel(workingDaysPerWeek: 5, weeklyOffDays: [0, 6]);
      const presentAtt = AttendanceModel(
        id: 'a1',
        userId: 'ramesh',
        date: '2026-04-06',
        status: 'present',
        checkIn: '2026-04-06T09:30:00',
      );

      expect(
        evaluateDay(day: DateTime(2026, 4, 6), schedule: schedule, allLeaves: [], att: presentAtt),
        isNull, // Present is uncolored in employee calendar
      );
      expect(
        evaluateDay(day: DateTime(2026, 4, 7), schedule: schedule, allLeaves: []),
        absentColor,
      );
    });

    test('9. Weekly offs outside leave periods retain Weekly Off color', () {
      const schedule = WorkScheduleModel(workingDaysPerWeek: 5, weeklyOffDays: [0, 6]);
      expect(
        evaluateDay(day: DateTime(2026, 4, 4), schedule: schedule, allLeaves: []), // Sat
        weeklyOffColor,
      );
      expect(
        evaluateDay(day: DateTime(2026, 4, 5), schedule: schedule, allLeaves: []), // Sun
        weeklyOffColor,
      );
    });

    test('10. Different employees with different work policies get dynamic weekly offs', () {
      const fiveDay = WorkScheduleModel(workingDaysPerWeek: 5, weeklyOffDays: [0, 6]); // Sat+Sun
      const fridayOff = WorkScheduleModel(workingDaysPerWeek: 6, weeklyOffDays: [5]); // Fri only
      const leave = LeaveModel(
        id: 'l10',
        userId: 'emp',
        startDate: '2026-05-01', // Fri
        endDate: '2026-05-03', // Sun
        status: 'approved',
      );

      // 5-day employee: Fri=Leave, Sat=Off, Sun=Off
      expect(evaluateDay(day: DateTime(2026, 5, 1), schedule: fiveDay, allLeaves: [leave]), leaveColor);
      expect(evaluateDay(day: DateTime(2026, 5, 2), schedule: fiveDay, allLeaves: [leave]), weeklyOffColor);
      expect(evaluateDay(day: DateTime(2026, 5, 3), schedule: fiveDay, allLeaves: [leave]), weeklyOffColor);

      // Friday-off employee: Fri=Off, Sat=Leave, Sun=Leave
      expect(evaluateDay(day: DateTime(2026, 5, 1), schedule: fridayOff, allLeaves: [leave]), weeklyOffColor);
      expect(evaluateDay(day: DateTime(2026, 5, 2), schedule: fridayOff, allLeaves: [leave]), leaveColor);
      expect(evaluateDay(day: DateTime(2026, 5, 3), schedule: fridayOff, allLeaves: [leave]), leaveColor);
    });

    test('11. Holiday during approved or unapproved leave shows Holiday/Weekly Off color only', () {
      const schedule = WorkScheduleModel(workingDaysPerWeek: 5, weeklyOffDays: [0, 6]);
      const approved = LeaveModel(
        id: 'l11a',
        userId: 'ramesh',
        startDate: '2026-01-26',
        endDate: '2026-01-28',
        status: 'approved',
      );
      const pending = LeaveModel(
        id: 'l11b',
        userId: 'ramesh',
        startDate: '2026-08-14',
        endDate: '2026-08-16',
        status: 'pending',
      );

      // Jan 26 is a Holiday inside approved leave -> shows only Weekly Off/Holiday color (#475569)
      expect(
        evaluateDay(day: DateTime(2026, 1, 26), schedule: schedule, allLeaves: [approved], isHoliday: true),
        weeklyOffColor,
      );
      expect(
        evaluateDay(day: DateTime(2026, 1, 27), schedule: schedule, allLeaves: [approved], isHoliday: false),
        leaveColor,
      );

      // Aug 15 is a Holiday inside pending leave -> shows only Weekly Off/Holiday color (#475569)
      expect(
        evaluateDay(day: DateTime(2026, 8, 15), schedule: schedule, allLeaves: [pending], isHoliday: true),
        weeklyOffColor,
      );
    });
  });
}
