import { Hono } from 'hono';
import type { UserAdminService } from '../admin/UserAdminService.js';
import type { ManagedUser } from '../admin/types.js';
import { type AppEnv, requireAdmin } from './auth.js';
import { jsonBody, oneOf } from './validate.js';

const userDto = (u: ManagedUser) => ({ id: u.id, name: u.name, email: u.email, studentNumber: u.studentNumber, role: u.role });

/** Who am I, and the admin's user list, role changes and deleting unused accounts. */
export class AdminController {
  constructor(private readonly admins: UserAdminService) {}

  routes(): Hono<AppEnv> {
    const app = new Hono<AppEnv>();
    const adminOnly = requireAdmin((email) => this.admins.isAdmin(email));

    app.get('/me', (c) => c.json({ admin: this.admins.isAdmin(c.get('user').email) }));

    app.get('/admin/users', adminOnly, async (c) => {
      const q = (c.req.query('q') ?? '').slice(0, 100);
      return c.json({ users: (await this.admins.search(q)).map(userDto) });
    });

    app.post('/admin/users/:id/role', adminOnly, async (c) => {
      const role = oneOf(await jsonBody(c.req), 'role', ['student', 'lecturer'] as const);
      return c.json(userDto(await this.admins.setRole(c.get('user').id, c.req.param('id'), role)));
    });

    app.delete('/admin/users/:id', adminOnly, async (c) => {
      await this.admins.remove(c.get('user').id, c.req.param('id'));
      return c.json({ ok: true });
    });

    return app;
  }
}
