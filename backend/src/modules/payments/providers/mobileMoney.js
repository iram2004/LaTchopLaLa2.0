// Passerelles Mobile Money derriere une interface commune : mock, orange (Orange Money), mtn (MoMo).
// En PAYMENT_MODE=MOCK, toutes sont simulees : AUCUN argent reel n'est transfere.
// En PAYMENT_MODE=LIVE, orange et mtn refusent tant qu'un vrai adaptateur n'est pas branche
// (aucun identifiant d'operateur n'est present dans le code).
// Le code PIN n'est jamais demande ni stocke : le client valide sur son telephone.
import crypto from 'node:crypto';

export const PAYMENT_SCENARIOS = Object.freeze([
  'SUCCESS',
  'FAILED',
  'INSUFFICIENT_BALANCE',
  'PENDING',
  'EXPIRED',
  'CANCELLED',
]);

// Validite d'une demande de paiement avant expiration (le client doit valider sur son telephone).
export const PAYMENT_REQUEST_TTL_MS = 5 * 60 * 1000;

// Prefixes des numeros mobiles camerounais (9 chiffres commencant par 6).
const OPERATORS = Object.freeze({
  orange: {
    label: 'Orange Money',
    refPrefix: 'OM',
    matches: (n) => /^69\d{7}$/.test(n) || /^65[5-9]\d{6}$/.test(n) || /^64\d{7}$/.test(n),
  },
  mtn: {
    label: 'MTN Mobile Money',
    refPrefix: 'MOMO',
    matches: (n) => /^67\d{7}$/.test(n) || /^65[0-4]\d{6}$/.test(n) || /^68\d{7}$/.test(n),
  },
  mock: {
    label: 'Paiement simulé',
    refPrefix: 'MOCK',
    matches: (n) => /^6\d{8}$/.test(n),
  },
});

export const SUPPORTED_GATEWAYS = Object.freeze(Object.keys(OPERATORS));

// +237 6XX XX XX XX, 237..., espaces ou tirets -> 6XXXXXXXX
export function normalizeCameroonPhone(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  const local = digits.startsWith('237') && digits.length === 12 ? digits.slice(3) : digits;
  return /^6\d{8}$/.test(local) ? local : null;
}

export function maskPhone(phone) {
  return phone ? `${phone.slice(0, 3)} ** ** ${phone.slice(-2)}` : null;
}

// Issue d'un scenario quand le client "valide sur son telephone".
const SCENARIO_OUTCOMES = Object.freeze({
  SUCCESS: { status: 'SUCCEEDED', reason: null },
  FAILED: { status: 'FAILED', reason: 'Transaction refusée par l’opérateur' },
  INSUFFICIENT_BALANCE: { status: 'FAILED', reason: 'Solde insuffisant' },
  PENDING: { status: 'PENDING', reason: null },
  EXPIRED: { status: 'EXPIRED', reason: 'Délai de validation dépassé' },
  CANCELLED: { status: 'CANCELLED', reason: 'Transaction annulée sur le téléphone' },
});

// Interface commune des passerelles Mobile Money.
export class MobileMoneyGateway {
  constructor(code) {
    this.code = code;
    this.operator = OPERATORS[code];
  }

  get label() {
    return this.operator.label;
  }

  validatePhone(rawPhone) {
    const phone = normalizeCameroonPhone(rawPhone);
    if (!phone) return { ok: false, message: 'Numéro camerounais invalide (9 chiffres, commence par 6)' };
    if (!this.operator.matches(phone)) {
      return { ok: false, message: `Ce numéro n’est pas un numéro ${this.operator.label}` };
    }
    return { ok: true, phone };
  }

  newReference() {
    return `${this.operator.refPrefix}-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomBytes(4)
      .toString('hex')
      .toUpperCase()}`;
  }

  // eslint-disable-next-line no-unused-vars
  async requestPayment(params) {
    throw new Error('requestPayment() non implemente');
  }

  // eslint-disable-next-line no-unused-vars
  async confirm(payment) {
    throw new Error('confirm() non implemente');
  }
}

// Simulateur : meme cycle qu'un vrai operateur (demande -> validation telephone -> issue).
export class SimulatedMobileMoneyGateway extends MobileMoneyGateway {
  async requestPayment({ phone, now = new Date() }) {
    return {
      transactionReference: this.newReference(),
      status: 'PENDING',
      expiresAt: new Date(now.getTime() + PAYMENT_REQUEST_TTL_MS),
      instructions: `Demande envoyée au ${maskPhone(phone)}. Validez-la sur votre téléphone (simulation : aucun code PIN n’est demandé ici).`,
    };
  }

  async confirm(payment, { now = new Date() } = {}) {
    if (payment.expiresAt && payment.expiresAt <= now) {
      return SCENARIO_OUTCOMES.EXPIRED;
    }
    return SCENARIO_OUTCOMES[payment.scenario ?? 'SUCCESS'] ?? SCENARIO_OUTCOMES.SUCCESS;
  }
}

// Mode LIVE : emplacement des vrais adaptateurs. Refuse proprement tant qu'ils n'existent pas.
export class UnconfiguredLiveGateway extends MobileMoneyGateway {
  async requestPayment() {
    const error = new Error(`${this.operator.label} n’est pas encore configuré en mode réel`);
    error.code = 'GATEWAY_NOT_CONFIGURED';
    throw error;
  }

  async confirm() {
    throw new Error('Confirmation impossible : passerelle reelle non configuree');
  }
}

export function getMobileMoneyGateway(code, mode) {
  if (!OPERATORS[code]) return null;
  if (mode === 'LIVE') {
    // Le simulateur "mock" n'existe jamais en mode reel.
    return code === 'mock' ? null : new UnconfiguredLiveGateway(code);
  }
  return new SimulatedMobileMoneyGateway(code);
}
