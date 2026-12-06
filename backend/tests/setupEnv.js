// Valeurs par defaut pour que les tests tournent sans fichier .env.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= 'postgresql://latchoplala:latchoplala@localhost:5432/latchoplala_test';
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-test-access-secret';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-test-refresh-secret';
process.env.PAYMENT_WEBHOOK_SECRET ??= 'test-webhook-secret';
process.env.MAIL_TRANSPORT ??= 'log';
