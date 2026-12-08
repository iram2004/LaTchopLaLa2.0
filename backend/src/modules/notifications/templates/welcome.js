// Modeles d'e-mails de bienvenue, un par type de compte (client, restaurateur, livreur).
// Texte brut + HTML simple : lisible par tous les clients de messagerie.

const PLATFORM = 'LaTchopLaLa';
// Restaurateurs et livreurs : compte inactif jusqu'a validation par l'administration (F-04).
export const PARTNER_PENDING_MESSAGE = 'Votre compte est en cours de validation';
const PARTNER_ROLES = ['RESTAURATEUR', 'COURIER'];

const ROLE_CONTENT = {
  CLIENT: {
    intro:
      'Votre compte client est maintenant actif. Vous pouvez commander dès aujourd’hui vos plats préférés.',
    features: [
      'Découvrir les restaurants ouverts près de chez vous et leurs menus',
      'Commander en livraison ou en retrait sur place',
      'Payer par Orange Money, MTN MoMo ou en espèces si le restaurant l’accepte',
      'Suivre votre commande en temps réel, de la cuisine jusqu’à votre porte',
      'Noter les restaurants après chaque livraison',
    ],
  },
  RESTAURATEUR: {
    intro:
      'Votre compte restaurateur a bien été créé. Il sera activé après validation par notre équipe ; vous recevrez un e-mail dès qu’il le sera.',
    features: [
      'Créer votre restaurant, vos catégories et vos plats avec photos',
      'Recevoir les nouvelles commandes en temps réel',
      'Accepter ou refuser les commandes et faire avancer leur préparation',
      'Ouvrir ou fermer votre restaurant en un clic',
      'Suivre vos ventes et vos avis clients depuis votre tableau de bord',
    ],
  },
  COURIER: {
    intro:
      'Votre compte livreur a bien été créé. Il sera activé après validation par notre équipe ; vous recevrez un e-mail dès qu’il le sera.',
    features: [
      'Indiquer quand vous êtes disponible pour livrer',
      'Voir les courses proposées dans votre zone et accepter celles qui vous conviennent',
      'Mettre à jour l’avancement de chaque livraison',
      'Confirmer la remise grâce au code à 4 chiffres du client',
    ],
  },
};

const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );

/**
 * Construit l'e-mail de bienvenue adapte au role du nouvel utilisateur.
 * @param {{ name: string, role: 'CLIENT'|'RESTAURATEUR'|'COURIER' }} user
 * @param {{ frontendUrl?: string }} [options]
 * @returns {{ subject: string, text: string, html: string }}
 */
export function buildWelcomeEmail(user, { frontendUrl = '' } = {}) {
  const content = ROLE_CONTENT[user.role] ?? ROLE_CONTENT.CLIENT;
  const isPartner = PARTNER_ROLES.includes(user.role);
  // Partenaires : le sujet annonce d'abord la validation en attente.
  const subject = isPartner
    ? `${PARTNER_PENDING_MESSAGE} - ${PLATFORM}`
    : `Bienvenue sur ${PLATFORM} !`;
  const link = frontendUrl ? `${frontendUrl.replace(/\/+$/, '')}/connexion` : '';
  const presentation = `${PLATFORM} met en relation les gourmands, les restaurants et les livreurs de Douala et Yaoundé : le bon goût, sans attendre.`;

  const text = [
    `Bonjour ${user.name},`,
    '',
    `Bienvenue sur ${PLATFORM} !`,
    ...(isPartner ? [`${PARTNER_PENDING_MESSAGE}.`] : []),
    presentation,
    '',
    content.intro,
    '',
    'Depuis votre espace, vous pourrez :',
    ...content.features.map((feature) => `- ${feature}`),
    '',
    ...(link ? [`Connectez-vous ici : ${link}`, ''] : []),
    `Merci de votre confiance et à très vite sur ${PLATFORM}.`,
    `L’équipe ${PLATFORM}`,
  ].join('\n');

  const html = `<!DOCTYPE html><html lang="fr"><body style="margin:0;padding:24px;background:#f8f8f8;font-family:Arial,sans-serif;color:#222222">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px">
<h1 style="margin:0 0 8px;color:#287c2d;font-size:22px">Bienvenue sur ${PLATFORM} !</h1>
<p>Bonjour ${escapeHtml(user.name)},</p>
${isPartner ? `<p style="padding:12px 16px;border-radius:8px;background:#fff7e6;color:#8a5a00;font-weight:bold">${PARTNER_PENDING_MESSAGE}.</p>` : ''}
<p>${escapeHtml(presentation)}</p>
<p><strong>${escapeHtml(content.intro)}</strong></p>
<p>Depuis votre espace, vous pourrez :</p>
<ul>${content.features.map((feature) => `<li>${escapeHtml(feature)}</li>`).join('')}</ul>
${link ? `<p><a href="${escapeHtml(link)}" style="display:inline-block;background:#f29200;color:#222222;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:bold">Accéder à mon espace</a></p>` : ''}
<p>Merci de votre confiance et à très vite sur ${PLATFORM}.<br>L’équipe ${PLATFORM}</p>
</div></body></html>`;

  return { subject, text, html };
}
