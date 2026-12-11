import { ClientResponseError, type RecordModel } from 'pocketbase';
import type PocketBase from 'pocketbase';
import type { ManagedUser, Role, UserActivity, UserRepository } from '../../admin/types.js';

/** Every relation to users, grouped as UserActivity reports them. */
const USER_LINKS: Record<keyof UserActivity, [collection: string, field: string][]> = {
  courses: [['courses', 'lecturer']],
  attendance: [['attendance_records', 'student']],
  posts: [['feed_posts', 'author']],
  submissions: [['submissions', 'student']],
  other: [
    ['post_votes', 'voter'],
    ['poll_votes', 'student'],
    ['lost_signals', 'student'],
    ['lesson_feedback', 'student'],
    ['challenge_responses', 'student'],
  ],
};

const toUser = (r: RecordModel): ManagedUser => ({
  id: r.id,
  name: r.name ?? '',
  email: r.email ?? '',
  studentNumber: r.student_id ?? '',
  role: r.role === 'lecturer' ? 'lecturer' : 'student',
});

export class PbUserRepository implements UserRepository {
  constructor(private readonly pb: PocketBase) {}

  async get(id: string): Promise<ManagedUser | null> {
    try {
      return toUser(await this.pb.collection('users').getOne(id));
    } catch (e) {
      if (e instanceof ClientResponseError && e.status === 404) return null;
      throw e;
    }
  }

  async search(q: string, limit: number): Promise<ManagedUser[]> {
    const filter = q ? this.pb.filter('name ~ {:q} || email ~ {:q} || student_id ~ {:q}', { q }) : '';
    const page = await this.pb.collection('users').getList(1, limit, { filter, sort: 'name' });
    return page.items.map(toUser);
  }

  async setRole(id: string, role: Role): Promise<ManagedUser> {
    return toUser(await this.pb.collection('users').update(id, { role }));
  }

  findByEmail(email: string) {
    return this.first(this.pb.filter('email = {:e}', { e: email.toLowerCase() }));
  }

  findByStudentNumber(studentNumber: string) {
    return studentNumber ? this.first(this.pb.filter('student_id = {:n}', { n: studentNumber })) : Promise.resolve(null);
  }

  async setStudentNumber(id: string, studentNumber: string): Promise<ManagedUser> {
    return toUser(await this.pb.collection('users').update(id, { student_id: studentNumber }));
  }

  async setName(id: string, name: string): Promise<ManagedUser> {
    return toUser(await this.pb.collection('users').update(id, { name }));
  }

  async activity(id: string): Promise<UserActivity> {
    const count = async ([collection, field]: [string, string]) =>
      (await this.pb.collection(collection).getList(1, 1, { filter: this.pb.filter(`${field} = {:id}`, { id }), fields: 'id' })).totalItems;
    const entries = await Promise.all(
      Object.entries(USER_LINKS).map(async ([kind, links]) => [kind, (await Promise.all(links.map(count))).reduce((a, b) => a + b, 0)] as const),
    );
    return Object.fromEntries(entries) as unknown as UserActivity;
  }

  async delete(id: string): Promise<void> {
    await this.pb.collection('users').delete(id);
  }

  private async first(filter: string): Promise<ManagedUser | null> {
    try {
      return toUser(await this.pb.collection('users').getFirstListItem(filter));
    } catch (e) {
      if (e instanceof ClientResponseError && e.status === 404) return null;
      throw e;
    }
  }
}
