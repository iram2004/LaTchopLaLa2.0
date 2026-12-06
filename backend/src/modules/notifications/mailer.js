import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';
import { logger } from '../../core/logger.js';

let transport = null;

// MAIL_TRANSPORT=log : aucun serveur SMTP requis, l'e-mail est seulement journalise (developpement).
export function createMailTransport(config = env, mailer = nodemailer) {
  if (config.MAIL_TRANSPORT === 'log') return mailer.createTransport({ jsonTransport: true });
  return mailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_PORT === 465,
    ...(config.SMTP_USER && config.SMTP_PASS
      ? { auth: { user: config.SMTP_USER, pass: config.SMTP_PASS } }
      : {}),
  });
}

export function getMailTransport() {
  if (transport) return transport;
  transport = createMailTransport();
  return transport;
}

export async function sendEmail(to, subject, message, { mailer } = {}) {
  const transportToUse = mailer ?? getMailTransport();
  const info = await transportToUse.sendMail({
    from: env.MAIL_FROM,
    to,
    subject,
    text: message,
  });
  if (env.MAIL_TRANSPORT === 'log' && !mailer) {
    logger.info({ to, subject, text: message }, 'E-mail (mode log, non envoye)');
  }
  return info;
}
