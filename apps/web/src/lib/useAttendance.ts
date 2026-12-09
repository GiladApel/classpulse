import type { RecordModel } from 'pocketbase';
import { useMemo } from 'react';
import type { RecordDto } from './api';
import { pb } from './pb';
import { useLiveList } from './useLiveRecords';

const toDto = (r: RecordModel): RecordDto => ({
  id: r.id,
  studentNumber: r.student_number,
  studentName: r.student_name,
  checkedInAt: r.checked_in_at,
  method: r.method,
  distanceM: r.distance_m < 0 ? null : r.distance_m,
  geoFlag: r.geo_flag,
  status: r.status,
  note: r.note,
});

/** A lesson's attendance list, live and in check-in order; PB applies the list rule per event. */
export function useAttendance(sessionId: string) {
  const { items, loading, error, retry } = useLiveList('attendance_records', pb.filter('session = {:s}', { s: sessionId }), 'checked_in_at');
  const records = useMemo(() => items.map(toDto).sort((a, b) => a.checkedInAt.localeCompare(b.checkedInAt)), [items]);
  const present = records.filter((r) => r.status !== 'removed').length;
  const flagged = records.filter((r) => r.status === 'flagged').length;
  return { records, present, flagged, loading, error, retry };
}
