import type { ManagedUser, Role, UserActivity, UserRepository } from '../../admin/types.js';

const NO_ACTIVITY: UserActivity = { courses: 0, attendance: 0, posts: 0, submissions: 0, other: 0 };

export class InMemoryUserRepository implements UserRepository {
  constructor(
    private readonly users: ManagedUser[] = [],
    /** What each user left elsewhere; the other repositories are separate, so tests state it. */
    private readonly activities: Record<string, Partial<UserActivity>> = {},
  ) {}

  async get(id: string) {
    return this.users.find((u) => u.id === id) ?? null;
  }

  async search(q: string, limit: number) {
    const needle = q.toLowerCase();
    return this.users
      .filter((u) => u.name.toLowerCase().includes(needle) || u.email.toLowerCase().includes(needle) || u.studentNumber.includes(needle))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, limit);
  }

  async setRole(id: string, role: Role) {
    const user = this.users.find((u) => u.id === id)!;
    user.role = role;
    return { ...user };
  }

  async findByEmail(email: string) {
    const u = this.users.find((x) => x.email.toLowerCase() === email.toLowerCase());
    return u ? { ...u } : null;
  }

  async findByStudentNumber(studentNumber: string) {
    const u = studentNumber ? this.users.find((x) => x.studentNumber === studentNumber) : undefined;
    return u ? { ...u } : null;
  }

  /** Mirrors the unique index on users.student_id. */
  async setStudentNumber(id: string, studentNumber: string) {
    if (this.users.some((u) => u.id !== id && u.studentNumber === studentNumber)) throw new Error('UNIQUE constraint');
    const user = this.users.find((u) => u.id === id)!;
    user.studentNumber = studentNumber;
    return { ...user };
  }

  async setName(id: string, name: string) {
    const user = this.users.find((u) => u.id === id)!;
    user.name = name;
    return { ...user };
  }

  async activity(id: string) {
    return { ...NO_ACTIVITY, ...this.activities[id] };
  }

  async delete(id: string) {
    this.users.splice(this.users.findIndex((u) => u.id === id), 1);
  }
}
