import type { ChallengeRepository, ChallengeResponseRepository, HeadcountRepository } from '../../challenge/repositories.js';
import type { ChallengeData, ChallengeResponse, Headcount, Verdict } from '../../challenge/types.js';
import { NotFoundError } from '../../shared/errors.js';
import { InMemoryRepository } from '../InMemoryRepository.js';

export class InMemoryHeadcountRepository implements HeadcountRepository {
  readonly items = new Map<string, Headcount & { photo: Buffer | null }>();
  private seq = 0;

  async create(data: Omit<Headcount, 'id'>, photo: Buffer): Promise<Headcount> {
    const item = { ...data, id: `hc${++this.seq}`, photo: photo as Buffer | null };
    this.items.set(item.id, item);
    const { photo: _p, ...headcount } = item;
    return headcount;
  }

  async get(id: string): Promise<Headcount | null> {
    const item = this.items.get(id);
    if (!item) return null;
    const { photo: _p, ...headcount } = item;
    return headcount;
  }

  async update(id: string, data: Pick<Headcount, 'boxes' | 'peopleCount' | 'confidence'>): Promise<Headcount> {
    const item = this.items.get(id);
    if (!item) throw new NotFoundError('Headcount');
    Object.assign(item, data);
    return (await this.get(id))!;
  }

  async getPhoto(id: string): Promise<Buffer | null> {
    return this.items.get(id)?.photo ?? null;
  }

  async purgePhotos(sessionId: string): Promise<void> {
    for (const item of this.items.values()) if (item.sessionId === sessionId) item.photo = null;
  }
}

export class InMemoryChallengeRepository extends InMemoryRepository<ChallengeData> implements ChallengeRepository {
  readonly images = new Map<string, Buffer>();

  async create(data: Omit<ChallengeData, 'id'>, image?: Buffer): Promise<ChallengeData> {
    const created = await super.create(data);
    if (image) this.images.set(created.id, image);
    return created;
  }

  async findActiveBySession(sessionId: string) {
    return this.all().find((c) => c.sessionId === sessionId && c.status === 'active') ?? null;
  }

  async existsForHeadcount(headcountId: string) {
    return this.all().some((c) => c.headcountId === headcountId);
  }

  async listActiveExpired(now: Date) {
    return this.all().filter((c) => c.status === 'active' && c.expiresAt.getTime() <= now.getTime());
  }

  async purgeImages(sessionId: string) {
    for (const c of this.all()) if (c.sessionId === sessionId) this.images.delete(c.id);
  }
}

export class InMemoryChallengeResponseRepository extends InMemoryRepository<ChallengeResponse> implements ChallengeResponseRepository {
  async create(data: Omit<ChallengeResponse, 'id'>): Promise<ChallengeResponse> {
    // Mirrors the unique index (challenge, student_number); synchronous so it is atomic.
    if (this.all().some((r) => r.challengeId === data.challengeId && r.studentNumber === data.studentNumber)) {
      throw new Error('UNIQUE constraint');
    }
    return super.create(data);
  }

  async findByChallengeAndStudent(challengeId: string, studentNumber: string) {
    return this.all().find((r) => r.challengeId === challengeId && r.studentNumber === studentNumber) ?? null;
  }

  async listByChallenge(challengeId: string) {
    return this.all().filter((r) => r.challengeId === challengeId);
  }

  async setVerdict(id: string, verdict: Verdict) {
    await this.update(id, { verdict });
  }
}
