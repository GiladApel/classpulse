import { DomainError, NotFoundError } from '../shared/errors.js';
import type { ManagedUser, Role, UserActivity, UserRepository } from './types.js';

const ACTIVITY_WORDS: [keyof UserActivity, string, (n: number) => string][] = [
  ['courses', 'קורס אחד', (n) => `${n} קורסים`],
  ['attendance', 'רשומת נוכחות אחת', (n) => `${n} רשומות נוכחות`],
  ['posts', 'הודעה אחת בפורום', (n) => `${n} הודעות בפורום`],
  ['submissions', 'הגשה אחת', (n) => `${n} הגשות`],
  ['other', 'פעולה נוספת אחת', (n) => `${n} פעולות נוספות`],
];

export const SEARCH_LIMIT = 50;

/** Admins (by email, from ADMIN_EMAILS) decide who is a lecturer. Courses are then created by the lecturers. */
export class UserAdminService {
  private readonly admins: Set<string>;

  constructor(
    private readonly users: UserRepository,
    adminEmails: string[],
  ) {
    this.admins = new Set(adminEmails.map((e) => e.trim().toLowerCase()).filter(Boolean));
  }

  isAdmin(email: string): boolean {
    return this.admins.has(email.trim().toLowerCase());
  }

  search(q: string): Promise<ManagedUser[]> {
    return this.users.search(q.trim(), SEARCH_LIMIT);
  }

  async setRole(actorId: string, userId: string, role: Role): Promise<ManagedUser> {
    if (actorId === userId) throw new DomainError('OWN_ROLE', 'אי אפשר לשנות את התפקיד של עצמך');
    if (!(await this.users.get(userId))) throw new NotFoundError('User');
    return this.users.setRole(userId, role);
  }

  /** Deletes an account that left nothing behind (a test or mistaken sign-up); anyone with activity stays, so no report loses rows. */
  async remove(actorId: string, userId: string): Promise<void> {
    if (actorId === userId) throw new DomainError('OWN_ACCOUNT', 'אי אפשר למחוק את המשתמש של עצמך');
    const user = await this.users.get(userId);
    if (!user) throw new NotFoundError('User');
    if (this.isAdmin(user.email)) throw new DomainError('ADMIN_USER', 'אי אפשר למחוק מנהל');
    const activity = await this.users.activity(userId);
    const parts = ACTIVITY_WORDS.filter(([k]) => activity[k] > 0).map(([k, one, many]) => (activity[k] === 1 ? one : many(activity[k])));
    if (parts.length > 0) throw new DomainError('USER_HAS_DATA', `למשתמש יש פעילות במערכת (${parts.join(', ')}), ולכן אי אפשר למחוק אותו.`);
    await this.users.delete(userId);
  }
}
