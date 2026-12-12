import type { RecordModel } from 'pocketbase';
import type PocketBase from 'pocketbase';
import type { SessionRepository } from '../../attendance/repositories.js';
import type { Session } from '../../attendance/types.js';
import { compact, PbRepository, toDate } from './PbRepository.js';

export class PbSessionRepository extends PbRepository<Session> implements SessionRepository {
  constructor(pb: PocketBase) {
    super(pb, 'sessions', 'course');
  }

  async countByCourse(courseId: string) {
    return (await this.col.getList(1, 1, { filter: this.pb.filter('course = {:c}', { c: courseId }), fields: 'id' })).totalItems;
  }

  async listByCourse(courseId: string) {
    return (await this.col.getFullList({ filter: this.pb.filter('course = {:c}', { c: courseId }), sort: 'started_at', expand: 'course' })).map((r) => this.toEntity(r));
  }

  async listActiveStartedBefore(time: Date) {
    return (await this.col.getFullList({ filter: this.pb.filter("status = 'active' && started_at <= {:t}", { t: time }) })).map((r) => this.toEntity(r));
  }

  async listPhotosToPurge(time: Date) {
    return (await this.col.getFullList({ filter: this.pb.filter("status = 'ended' && photos_purged = false && ended_at <= {:t}", { t: time }) })).map((r) => this.toEntity(r));
  }

  protected toEntity(r: RecordModel): Session {
    return {
      id: r.id,
      courseId: r.course,
      lecturerId: r.expand?.course?.lecturer,
      title: r.title,
      status: r.status,
      startedAt: toDate(r.started_at)!,
      endedAt: toDate(r.ended_at),
      qrSecret: r.qr_secret,
      questionsPaused: !!r.questions_paused,
      photosPurged: !!r.photos_purged,
    };
  }

  protected toRecord(d: Partial<Omit<Session, 'id'>>): Record<string, unknown> {
    return compact({
      course: d.courseId,
      title: d.title,
      status: d.status,
      started_at: d.startedAt?.toISOString(),
      ended_at: d.endedAt?.toISOString(),
      qr_secret: d.qrSecret,
      questions_paused: d.questionsPaused,
      photos_purged: d.photosPurged,
    });
  }
}
