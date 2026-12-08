import { jest } from '@jest/globals';
import { createHash } from 'node:crypto';
import {
  loginSchema,
  logoutSchema,
  passwordResetRequestSchema,
  passwordResetSchema,
  refreshSchema,
  registerSchema,
} from '../schemas.js';
import { createAuthService } from '../service.js';

const NOW = new Date('2026-12-03T12:00:00.000Z');
const userFixture = (overrides = {}) => ({
  id: '9c1b3171-34f4-4c35-8b83-9e90a8a238df',
  name: 'Client Test',
  email: 'client@example.test',
  phone: '+237600000000',
  passwordHash: 'hashed-password',
  role: 'CLIENT',
  status: 'ACTIVE',
  failedLogins: 0,
  lockedUntil: null,
  ...overrides,
});

function createDependencies() {
  let tokenIndex = 0;
  const user = userFixture();
  const database = {
    user: {
      create: jest.fn(),
      delete: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn().mockImplementation(async ({ data }) => ({ ...user, ...data })),
    },
    refreshToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
    passwordResetToken: {
      create: jest.fn(),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
  };
  database.$transaction = jest.fn((callback) => callback(database));

  const sendMail = jest.fn().mockResolvedValue({ accepted: ['client@example.test'] });
  const dependencies = {
    database,
    password: {
      hash: jest.fn().mockResolvedValue('bcrypt-hash'),
      compare: jest.fn(),
    },
    token: {
      sign: jest.fn(
        (payload, _secret, options) => `${payload.type}-${options.subject}-${tokenIndex++}`,
      ),
      verify: jest.fn(),
    },
    mailer: { createTransport: jest.fn(() => ({ sendMail })) },
    config: {
      SMTP_HOST: 'localhost',
      SMTP_PORT: 1025,
      SMTP_USER: undefined,
      SMTP_PASS: undefined,
      MAIL_FROM: 'LaTchopLaLa <no-reply@latchoplala.local>',
      FRONTEND_URL: 'http://localhost:5173',
      JWT_ACCESS_SECRET: 'test-access-secret-test-access-secret',
      JWT_REFRESH_SECRET: 'test-refresh-secret-test-refresh-secret',
      ACCESS_TOKEN_TTL: '15m',
      REFRESH_TOKEN_TTL_DAYS: 7,
    },
    now: () => new Date(NOW),
  };

  return { ...dependencies, sendMail, user, service: createAuthService(dependencies) };
}

describe('auth schemas', () => {
  it('normalizes the registration and login email', () => {
    expect(
      registerSchema.parse({
        name: ' Client Test ',
        email: ' CLIENT@EXAMPLE.TEST ',
        phone: '+237600000000',
        password: 'password123',
      }).email,
    ).toBe('client@example.test');
    expect(loginSchema.parse({ email: 'CLIENT@EXAMPLE.TEST', password: 'password123' }).email).toBe(
      'client@example.test',
    );
  });

  it('requires a refresh token for refresh and logout', () => {
    expect(refreshSchema.safeParse({}).success).toBe(false);
    expect(logoutSchema.safeParse({ refreshToken: 'token' }).success).toBe(true);
  });

  it('validates password reset requests and passwords', () => {
    expect(passwordResetRequestSchema.safeParse({ email: 'invalid' }).success).toBe(false);
    expect(
      passwordResetSchema.safeParse({ token: 'short', newPassword: 'new-password-123' }).success,
    ).toBe(false);
    expect(
      passwordResetSchema.safeParse({ token: 'a'.repeat(43), newPassword: 'new-password-123' })
        .success,
    ).toBe(true);
  });
});

describe('auth service', () => {
  it('creates a client account, hashes the password and sends a confirmation email', async () => {
    const { service, database, password, sendMail, user } = createDependencies();
    database.user.create.mockResolvedValue(user);

    const result = await service.register({
      name: 'Client Test',
      email: ' CLIENT@EXAMPLE.TEST ',
      phone: '+237600000000',
      password: 'password123',
    });

    expect(password.hash).toHaveBeenCalledWith('password123', 12);
    expect(database.user.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        email: 'client@example.test',
        passwordHash: 'bcrypt-hash',
        role: 'CLIENT',
        status: 'ACTIVE',
      }),
    });
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: 'client@example.test' }));
    expect(result.user).not.toHaveProperty('passwordHash');
  });

  it('returns a conflict for an existing email', async () => {
    const { service, database, sendMail } = createDependencies();
    database.user.create.mockRejectedValue({ code: 'P2002', meta: { target: ['email'] } });

    await expect(
      service.register({
        name: 'Client Test',
        email: 'client@example.test',
        phone: '+237600000000',
        password: 'password123',
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('keeps the new account when the welcome email cannot be sent (SMTP down)', async () => {
    const { service, database, sendMail, user } = createDependencies();
    database.user.create.mockResolvedValue(user);
    sendMail.mockRejectedValue(new Error('SMTP unavailable'));

    const result = await service.register({
      name: 'Client Test',
      email: 'client@example.test',
      phone: '+237600000000',
      password: 'password123',
    });

    expect(result.user.id).toBe(user.id);
    expect(result.welcomeEmailSent).toBe(false);
    expect(database.user.delete).not.toHaveBeenCalled();
  });

  it('sends exactly one client welcome email per registration', async () => {
    const { service, database, sendMail, user } = createDependencies();
    database.user.create.mockResolvedValue(user);

    const result = await service.register({
      name: 'Client Test',
      email: 'client@example.test',
      phone: '+237600000000',
      password: 'password123',
    });

    expect(result.welcomeEmailSent).toBe(true);
    expect(sendMail).toHaveBeenCalledTimes(1);
    const mail = sendMail.mock.calls[0][0];
    expect(mail.subject).toBe('Bienvenue sur LaTchopLaLa !');
    expect(mail.text).toContain('compte client');
    expect(mail.html).toContain('Bienvenue sur LaTchopLaLa');
  });

  it('locks the account for 15 minutes after the fifth failed password', async () => {
    const { service, database, password, user } = createDependencies();
    user.failedLogins = 4;
    database.user.findUnique.mockResolvedValue(user);
    password.compare.mockResolvedValue(false);
    database.user.update.mockImplementation(async ({ data }) => {
      if (data.failedLogins?.increment) {
        return { ...user, failedLogins: user.failedLogins + data.failedLogins.increment };
      }
      return { ...user, ...data };
    });

    await expect(
      service.login({ email: user.email, password: 'wrong-password' }),
    ).rejects.toMatchObject({ status: 401 });
    expect(database.user.update).toHaveBeenLastCalledWith({
      where: { id: user.id },
      data: { failedLogins: 0, lockedUntil: new Date(NOW.getTime() + 15 * 60 * 1000) },
    });
  });

  it('rejects suspended and pending accounts', async () => {
    const { service, database, password, user } = createDependencies();
    database.user.findUnique.mockResolvedValue(userFixture({ status: 'SUSPENDED' }));

    await expect(
      service.login({ email: user.email, password: 'password123' }),
    ).rejects.toMatchObject({
      status: 401,
    });
    expect(password.compare).not.toHaveBeenCalled();

    database.user.findUnique.mockResolvedValue(userFixture({ status: 'PENDING' }));
    await expect(
      service.login({ email: user.email, password: 'password123' }),
    ).rejects.toMatchObject({
      status: 401,
    });
  });

  it('rotates a refresh token and revokes the previous one', async () => {
    const { service, database, token, user } = createDependencies();
    const oldToken = 'old-refresh-token';
    token.verify.mockReturnValue({ type: 'refresh', sub: user.id });
    database.refreshToken.findUnique.mockResolvedValue({
      id: 'refresh-row-id',
      userId: user.id,
      revokedAt: null,
      expiresAt: new Date(NOW.getTime() + 60_000),
      user,
    });
    database.refreshToken.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.refresh(oldToken);

    expect(database.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { id: 'refresh-row-id', revokedAt: null, expiresAt: { gt: NOW } },
      data: { revokedAt: NOW },
    });
    expect(database.refreshToken.create).toHaveBeenCalledTimes(1);
    expect(result.refreshToken).not.toBe(oldToken);
  });

  it('revokes a refresh token on logout', async () => {
    const { service, database } = createDependencies();
    database.refreshToken.updateMany.mockResolvedValue({ count: 1 });

    await service.logout('refresh-token');

    expect(database.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { tokenHash: expect.any(String), revokedAt: null },
      data: { revokedAt: NOW },
    });
  });

  it('sends a reset link and stores only the token hash', async () => {
    const { service, database, sendMail, user } = createDependencies();
    database.user.findUnique.mockResolvedValue(user);
    database.passwordResetToken.updateMany.mockResolvedValue({ count: 0 });
    database.passwordResetToken.create.mockResolvedValue({ id: 'reset-row-id' });

    await service.requestPasswordReset('CLIENT@EXAMPLE.TEST');

    const createCall = database.passwordResetToken.create.mock.calls[0][0];
    const message = sendMail.mock.calls[0][0];
    const rawToken = new URL(message.text.match(/https?:\/\/\S+/)[0]).searchParams.get('token');
    expect(database.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'client@example.test' },
      select: { id: true, name: true, email: true },
    });
    expect(createCall.data.tokenHash).toBe(createHash('sha256').update(rawToken).digest('hex'));
    expect(createCall.data.tokenHash).not.toBe(rawToken);
    expect(createCall.data.expiresAt).toEqual(new Date(NOW.getTime() + 60 * 60 * 1000));
    expect(message.to).toBe(user.email);
  });

  it('does not send mail when the requested email does not exist', async () => {
    const { service, database, sendMail } = createDependencies();
    database.user.findUnique.mockResolvedValue(null);

    await expect(service.requestPasswordReset('unknown@example.test')).resolves.toBeUndefined();
    expect(sendMail).not.toHaveBeenCalled();
    expect(database.passwordResetToken.create).not.toHaveBeenCalled();
  });

  it('invalidates a reset token if the email cannot be sent', async () => {
    const { service, database, sendMail, user } = createDependencies();
    database.user.findUnique.mockResolvedValue(user);
    database.passwordResetToken.updateMany.mockResolvedValue({ count: 0 });
    database.passwordResetToken.create.mockResolvedValue({ id: 'reset-row-id' });
    sendMail.mockRejectedValue(new Error('SMTP unavailable'));

    await expect(service.requestPasswordReset(user.email)).resolves.toBeUndefined();
    expect(database.passwordResetToken.updateMany).toHaveBeenLastCalledWith({
      where: { id: 'reset-row-id', usedAt: null },
      data: { usedAt: NOW },
    });
  });

  it('uses a reset token once, hashes the new password and revokes sessions', async () => {
    const { service, database, password, user } = createDependencies();
    const rawToken = 'a'.repeat(43);
    database.passwordResetToken.findUnique.mockResolvedValue({
      id: 'reset-row-id',
      userId: user.id,
      expiresAt: new Date(NOW.getTime() + 60_000),
      usedAt: null,
    });
    database.passwordResetToken.updateMany.mockResolvedValue({ count: 1 });
    password.hash.mockResolvedValue('new-bcrypt-hash');

    await service.resetPassword(rawToken, 'new-password-123');

    expect(database.passwordResetToken.findUnique).toHaveBeenCalledWith({
      where: { tokenHash: createHash('sha256').update(rawToken).digest('hex') },
      select: { id: true, userId: true, expiresAt: true, usedAt: true },
    });
    expect(database.user.update).toHaveBeenCalledWith({
      where: { id: user.id },
      data: { passwordHash: 'new-bcrypt-hash', failedLogins: 0, lockedUntil: null },
    });
    expect(database.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: NOW },
    });
  });

  it('rejects expired or already-used reset tokens', async () => {
    const { service, database, password } = createDependencies();
    const rawToken = 'a'.repeat(43);
    database.passwordResetToken.findUnique.mockResolvedValue({
      id: 'reset-row-id',
      userId: 'user-id',
      expiresAt: new Date(NOW.getTime() - 1),
      usedAt: null,
    });

    await expect(service.resetPassword(rawToken, 'new-password-123')).rejects.toMatchObject({
      status: 400,
    });
    expect(password.hash).not.toHaveBeenCalled();

    database.passwordResetToken.findUnique.mockResolvedValue({
      id: 'reset-row-id',
      userId: 'user-id',
      expiresAt: new Date(NOW.getTime() + 60_000),
      usedAt: NOW,
    });
    await expect(service.resetPassword(rawToken, 'new-password-123')).rejects.toMatchObject({
      status: 400,
    });
  });

  it('rejects a reset token consumed concurrently', async () => {
    const { service, database, password } = createDependencies();
    database.passwordResetToken.findUnique.mockResolvedValue({
      id: 'reset-row-id',
      userId: 'user-id',
      expiresAt: new Date(NOW.getTime() + 60_000),
      usedAt: null,
    });
    database.passwordResetToken.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.resetPassword('a'.repeat(43), 'new-password-123')).rejects.toMatchObject({
      status: 400,
    });
    expect(password.hash).toHaveBeenCalledTimes(1);
    expect(database.user.update).not.toHaveBeenCalled();
  });

  describe('password reset by 6-digit code', () => {
    const codeFromMail = (sendMail) =>
      sendMail.mock.calls[0][0].text.match(/code de verification : (\d{6})/)[1];

    it('emails a 6-digit code, stores only its HMAC and never the password', async () => {
      const { service, database, sendMail, user } = createDependencies();
      database.user.findUnique.mockResolvedValue(user);
      database.passwordResetToken.updateMany.mockResolvedValue({ count: 0 });
      database.passwordResetToken.create.mockResolvedValue({ id: 'reset-row-id' });

      await service.requestPasswordReset(user.email);

      const code = codeFromMail(sendMail);
      const { data } = database.passwordResetToken.create.mock.calls[0][0];
      expect(data.codeHash).toMatch(/^[a-f0-9]{64}$/);
      expect(data.codeHash).not.toContain(code);
      expect(data.codeExpiresAt).toEqual(new Date(NOW.getTime() + 15 * 60 * 1000));
      expect(sendMail.mock.calls[0][0].text).not.toMatch(/mot de passe :/i);
    });

    it('does not resend a code within 60 seconds', async () => {
      const { service, database, sendMail, user } = createDependencies();
      database.user.findUnique.mockResolvedValue(user);
      database.passwordResetToken.findFirst.mockResolvedValue({
        createdAt: new Date(NOW.getTime() - 30 * 1000),
      });

      await service.requestPasswordReset(user.email);
      expect(sendMail).not.toHaveBeenCalled();
      expect(database.passwordResetToken.create).not.toHaveBeenCalled();
    });

    async function issueCode() {
      const deps = createDependencies();
      const { service, database, sendMail, user } = deps;
      database.user.findUnique.mockResolvedValue(user);
      database.passwordResetToken.updateMany.mockResolvedValue({ count: 0 });
      database.passwordResetToken.create.mockResolvedValue({ id: 'reset-row-id' });
      await service.requestPasswordReset(user.email);
      const { data } = database.passwordResetToken.create.mock.calls[0][0];
      const code = codeFromMail(sendMail);
      database.passwordResetToken.findFirst.mockResolvedValue({
        id: 'reset-row-id',
        codeHash: data.codeHash,
        attempts: 0,
        expiresAt: data.expiresAt,
      });
      return { ...deps, code };
    }

    it('verifies the right code once and returns a single-use reset token', async () => {
      const { service, database, user, code } = await issueCode();
      database.passwordResetToken.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.verifyPasswordResetCode(user.email, code);

      expect(result.resetToken).toEqual(expect.any(String));
      const update = database.passwordResetToken.updateMany.mock.calls.at(-1)[0];
      expect(update.data.codeHash).toBeNull();
      expect(update.data.tokenHash).toBe(
        createHash('sha256').update(result.resetToken).digest('hex'),
      );
    });

    it('counts wrong attempts and burns the code after 5 failures', async () => {
      const { service, database, user, code } = await issueCode();
      const wrong = code === '000000' ? '111111' : '000000';

      await expect(service.verifyPasswordResetCode(user.email, wrong)).rejects.toMatchObject({
        status: 400,
      });
      expect(database.passwordResetToken.updateMany).toHaveBeenLastCalledWith({
        where: { id: 'reset-row-id', usedAt: null },
        data: { attempts: 1 },
      });

      database.passwordResetToken.findFirst.mockResolvedValue({
        id: 'reset-row-id',
        codeHash: 'x',
        attempts: 4,
        expiresAt: new Date(NOW.getTime() + 1000),
      });
      await expect(service.verifyPasswordResetCode(user.email, wrong)).rejects.toThrow(
        /Trop d’essais/,
      );
      expect(database.passwordResetToken.updateMany).toHaveBeenLastCalledWith({
        where: { id: 'reset-row-id', usedAt: null },
        data: { attempts: 5, usedAt: NOW },
      });
    });

    it('rejects an expired, used or unknown code', async () => {
      const { service, database, user } = createDependencies();
      database.user.findUnique.mockResolvedValue(user);
      database.passwordResetToken.findFirst.mockResolvedValue(null);
      await expect(service.verifyPasswordResetCode(user.email, '123456')).rejects.toThrow(
        'Code invalide ou expire',
      );
      database.user.findUnique.mockResolvedValue(null);
      await expect(service.verifyPasswordResetCode('nobody@x.test', '123456')).rejects.toThrow(
        'Code invalide ou expire',
      );
    });
  });
});
