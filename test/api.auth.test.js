/* API: primeiro acesso, login/logout, limite de tentativas, sessão e permissões por perfil. */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { MSG } from '../shared/constants.js';
import { ADMIN, WORKER, startServer, startWithUsers } from './helpers.js';

describe('primeiro acesso e login', () => {
  let ctx;
  before(async () => {
    ctx = await startServer({ env: { LOGIN_MAX_ATTEMPTS: '3' } });
  });
  after(() => ctx.close());

  test('sem usuários, o sistema pede a configuração inicial e protege a API', async () => {
    const c = ctx.client();
    assert.deepEqual((await c.get('/api/setup')).body, { needsSetup: true });
    assert.equal((await c.get('/api/dashboard')).status, 401);
  });

  test('configuração inicial cria administrador, abre sessão em cookie httpOnly e não pode ser repetida', async () => {
    const c = ctx.client();
    const res = await c.post('/api/setup', { ...ADMIN, access: 'user' });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.access, 'admin');
    assert.equal(res.body.user.passwordHash, undefined);
    const cookie = res.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    assert.equal((await c.get('/api/auth/me')).body.user.email, ADMIN.email);

    const again = await ctx.client().post('/api/setup', { ...ADMIN, email: 'outro@empresa.com' });
    assert.deepEqual([again.status, again.body.errors], [409, [MSG.setupDone]]);
  });

  test('configuração inicial inválida devolve 400 com as mensagens de validação', async () => {
    const fresh = await startServer();
    const res = await fresh.client().post('/api/setup', { ...ADMIN, email: 'invalido', password: '1' });
    await fresh.close();
    assert.equal(res.status, 400);
    assert.deepEqual(res.body.errors, [MSG.emailInvalid, MSG.passwordShort(6)]);
  });

  test('login com senha errada é recusado sem dizer se o e-mail existe', async () => {
    const wrong = await ctx.client().post('/api/auth/login', { email: ADMIN.email, password: 'errada' });
    const unknown = await ctx.client().post('/api/auth/login', { email: 'ninguem@empresa.com', password: 'x' });
    assert.deepEqual([wrong.status, wrong.body.errors], [401, [MSG.loginFailed]]);
    assert.deepEqual([unknown.status, unknown.body.errors], [401, [MSG.loginFailed]]);
  });

  test('após o limite de tentativas o login fica bloqueado (429 com Retry-After), mesmo com a senha certa', async () => {
    const c = ctx.client();
    const email = 'alvo@empresa.com';
    for (let i = 0; i < 3; i += 1)
      assert.equal((await c.post('/api/auth/login', { email, password: 'x' })).status, 401);
    const blocked = await c.post('/api/auth/login', { email, password: 'x' });
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    // Passada a janela, volta a aceitar tentativas.
    ctx.clock.set('2026-12-02T09:20:00-03:00');
    assert.equal((await c.post('/api/auth/login', { email, password: 'x' })).status, 401);
  });

  test('logout encerra a sessão no servidor', async () => {
    const c = ctx.client();
    assert.equal((await c.post('/api/auth/login', { email: ADMIN.email, password: ADMIN.password })).status, 200);
    const token = c.cookie;
    assert.equal((await c.post('/api/auth/logout')).status, 204);
    // Mesmo reapresentando o token antigo, a sessão não vale mais.
    const reused = await ctx.client().get('/api/auth/me', { headers: { cookie: token } });
    assert.equal(reused.status, 401);
  });

  test('alterações exigem JSON (proteção contra CSRF por formulário) e JSON malformado dá 400', async () => {
    const c = ctx.client();
    const form = await c.request('POST', '/api/auth/login', {
      body: `email=${ADMIN.email}`,
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
    });
    assert.deepEqual([form.status, form.body.errors], [415, [MSG.jsonRequired]]);
    const bad = await c.request('POST', '/api/auth/login', { body: '{"email":' });
    assert.deepEqual([bad.status, bad.body.errors], [400, [MSG.badRequest]]);
  });

  test('rota inexistente da API: 401 sem sessão (não revela rotas) e 404 em JSON com sessão', async () => {
    const c = ctx.client();
    assert.equal((await c.get('/api/nada')).status, 401);
    await c.post('/api/auth/login', { email: ADMIN.email, password: ADMIN.password });
    const res = await c.get('/api/nada');
    assert.deepEqual([res.status, res.body.errors], [404, [MSG.routeNotFound]]);
  });
});

describe('permissões por perfil', () => {
  let ctx;
  before(async () => {
    ctx = await startWithUsers();
  });
  after(() => ctx.close());

  test('colaborador não lista nem cadastra usuários', async () => {
    assert.equal((await ctx.worker.get('/api/users')).status, 403);
    assert.equal((await ctx.worker.post('/api/users', { ...WORKER, email: 'x@empresa.com' })).status, 403);
  });

  test('colaborador vê o próprio cadastro, mas não o de outra pessoa', async () => {
    assert.equal((await ctx.worker.get(`/api/users/${ctx.workerUser.id}`)).status, 200);
    assert.equal((await ctx.worker.get(`/api/users/${ctx.adminUser.id}`)).status, 403);
    assert.equal((await ctx.worker.get(`/api/users/${ctx.adminUser.id}/entries?month=2026-12`)).status, 403);
    assert.equal(
      (await ctx.worker.get(`/api/reports?userId=${ctx.adminUser.id}&type=monthly&ref=2026-12`)).status,
      403,
    );
  });

  test('colaborador edita o próprio perfil mas não consegue se promover nem mudar a jornada', async () => {
    const res = await ctx.worker.put(`/api/users/${ctx.workerUser.id}`, {
      name: 'Bruno C. Souza',
      access: 'admin',
      dailyMinutes: 60,
      initialBalanceMinutes: 6000,
    });
    assert.equal(res.status, 200);
    assert.deepEqual(
      [res.body.user.name, res.body.user.access, res.body.user.dailyMinutes, res.body.user.initialBalanceMinutes],
      ['Bruno C. Souza', 'user', 480, 0],
    );
  });

  test('colaborador não lança nem exclui registros diretamente', async () => {
    const path = `/api/users/${ctx.workerUser.id}/entries/2026-12-01`;
    assert.equal((await ctx.worker.put(path, { dayType: 'work', clockIn: '08:00', clockOut: '17:00' })).status, 403);
    assert.equal((await ctx.worker.del(path)).status, 403);
  });

  test('administrador lista todos os usuários com saldo calculado no servidor e sem hash de senha', async () => {
    const res = await ctx.admin.get('/api/users');
    assert.equal(res.status, 200);
    assert.equal(res.body.users.length, 2);
    res.body.users.forEach((u) => {
      assert.equal(typeof u.balance, 'number');
      assert.equal(u.passwordHash, undefined);
    });
  });

  test('administrador não exclui a si mesmo; exclusão de colaborador remove o acesso dele', async () => {
    const self = await ctx.admin.del(`/api/users/${ctx.adminUser.id}`);
    assert.deepEqual([self.status, self.body.errors], [400, [MSG.cannotDeleteSelf]]);
    assert.equal((await ctx.admin.del(`/api/users/${ctx.workerUser.id}`)).status, 204);
    assert.equal((await ctx.worker.get('/api/dashboard')).status, 401);
  });

  test('o último administrador não pode deixar de ser administrador', async () => {
    const res = await ctx.admin.put(`/api/users/${ctx.adminUser.id}`, { access: 'user' });
    assert.deepEqual([res.status, res.body.errors], [400, [MSG.lastAdmin]]);
  });
});
