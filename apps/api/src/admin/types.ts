import type { Repository } from '../infra/Repository.js';

export type Role = 'student' | 'lecturer';

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  studentNumber: string;
  role: Role;
}

/** What a user left in the system: records that point at them and would be orphaned by deleting them. */
export interface UserActivity {
  courses: number;
  attendance: number;
  posts: number;
  submissions: number;
  /** Votes, poll answers, "I'm lost" signals, lesson feedback and photo-check answers. */
  other: number;
}

export interface UserRepository extends Pick<Repository<ManagedUser>, 'get'> {
  /** Name or email contains q (case-insensitive); empty q lists everyone. */
  search(q: string, limit: number): Promise<ManagedUser[]>;
  setRole(id: string, role: Role): Promise<ManagedUser>;
  findByEmail(email: string): Promise<ManagedUser | null>;
  findByStudentNumber(studentNumber: string): Promise<ManagedUser | null>;
  setStudentNumber(id: string, studentNumber: string): Promise<ManagedUser>;
  setName(id: string, name: string): Promise<ManagedUser>;
  activity(id: string): Promise<UserActivity>;
  delete(id: string): Promise<void>;
}
