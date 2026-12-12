import { api, type SessionDto } from './api';

/** An empty title is numbered by the server ("הרצאה N"). */
export function startLesson(courseId: string, title = ''): Promise<SessionDto> {
  return api.post<SessionDto>('/sessions', { courseId, title });
}
