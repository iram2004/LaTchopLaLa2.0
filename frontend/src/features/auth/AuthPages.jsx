import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../shared/api/client.js';
import { roleDestinations, useAuth } from '../../app/providers.jsx';
import { AnimatedCheck } from '../../shared/components/AnimatedCheck.jsx';
import { Button } from '../../shared/components/Button.jsx';
import { Icon } from '../../shared/components/Icon.jsx';
import { AuthHeader, Footer } from '../catalog/LandingPage.jsx';
import './auth.css';

const profiles = [
  { value: 'client', label: 'Client', destination: '/' },
  { value: 'restaurateur', label: 'Restaurateur', destination: '/restaurateur' },
  { value: 'courier', label: 'Livreur', destination: '/livreur' },
  { value: 'admin', label: 'Administrateur', destination: '/admin' },
];

function FormField({
  id,
  label,
  type = 'text',
  value,
  onChange,
  error,
  hint,
  autoComplete,
  placeholder,
  inputMode,
  prefix,
}) {
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;

  return (
    <div className="auth-field">
      <label className="auth-field__label" htmlFor={id}>
        {label}
      </label>
      <div className={`auth-field__control${error ? ' auth-field__control--error' : ''}`}>
        {prefix && <span className="auth-field__prefix">{prefix}</span>}
        <input
          aria-describedby={
            [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined
          }
          aria-invalid={Boolean(error)}
          autoComplete={autoComplete}
          id={id}
          inputMode={inputMode}
          onChange={onChange}
          placeholder={placeholder}
          type={type}
          value={value}
        />
      </div>
      {hint && !error && (
        <p className="auth-field__hint" id={hintId}>
          {hint}
        </p>
      )}
      {error && (
        <p className="auth-field__error" id={errorId}>
          {error}
        </p>
      )}
    </div>
  );
}

function PasswordField({ id, label, value, onChange, error, autoComplete, placeholder }) {
  const [visible, setVisible] = useState(false);
  const errorId = `${id}-error`;

  return (
    <div className="auth-field">
      <label className="auth-field__label" htmlFor={id}>
        {label}
      </label>
      <div
        className={`auth-field__control auth-field__control--password${error ? ' auth-field__control--error' : ''}`}
      >
        <input
          aria-describedby={error ? errorId : undefined}
          aria-invalid={Boolean(error)}
          autoComplete={autoComplete}
          id={id}
          onChange={onChange}
          placeholder={placeholder}
          type={visible ? 'text' : 'password'}
          value={value}
        />
        <button
          aria-label={visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
          aria-pressed={visible}
          className="auth-password-toggle"
          onClick={() => setVisible((current) => !current)}
          type="button"
        >
          <Icon name={visible ? 'eyeOff' : 'eye'} size={19} />
        </button>
      </div>
      {error && (
        <p className="auth-field__error" id={errorId}>
          {error}
        </p>
      )}
    </div>
  );
}

function ProfileSelector({ value, onChange }) {
  return (
    <fieldset className="auth-profile">
      <legend className="auth-field__label">Votre espace</legend>
      <div aria-label="Choisir le profil" className="auth-profile__options">
        {profiles.map((profile) => (
          <button
            aria-pressed={value === profile.value}
            className={`auth-profile__option${value === profile.value ? ' is-selected' : ''}`}
            key={profile.value}
            onClick={() => onChange(profile.value)}
            type="button"
          >
            {profile.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Feedback({ children, kind = 'error' }) {
  return (
    <p
      className={`auth-feedback auth-feedback--${kind}`}
      role={kind === 'error' ? 'alert' : 'status'}
    >
      <span aria-hidden="true" className="auth-feedback__icon">
        {kind === 'success' ? <AnimatedCheck size={20} /> : <Icon name="alert" size={18} />}
      </span>
      <span>{children}</span>
    </p>
  );
}

function getAuthError(error, fallback, action) {
  if (error.status === 401 && action === 'login') {
    return 'Adresse e-mail ou mot de passe incorrect.';
  }
  if (error.status === 409 && action === 'register') {
    return 'Cette adresse e-mail est déjà utilisée.';
  }
  if (error.status === 403) {
    return error.message || 'Votre accès est refusé. Vérifiez que votre compte a été validé.';
  }
  if (error.status === 429) {
    return 'Trop de tentatives. Patientez quelques minutes avant de réessayer.';
  }
  if (!error.status || error.status >= 500) {
    return 'Le service d’authentification est temporairement indisponible. Réessayez plus tard.';
  }
  return error.message || fallback;
}

function AuthShell({ title, description, children, compact = false }) {
  const navigate = useNavigate();

  return (
    <>
      <AuthHeader
        onAuthClick={(destination) =>
          navigate(destination === 'signup' ? '/inscription' : '/connexion')
        }
      />
      <main className="auth-main lt-app">
        <section
          aria-labelledby="auth-title"
          className={`auth-card${compact ? ' auth-card--compact' : ''}`}
        >
          <Link aria-label="LaTchopLaLa, accueil" className="auth-card__brand" to="/">
            <img alt="LaTchop Là Là" height="51" src="/latchoplala-logo.jpeg" width="162" />
          </Link>
          <h1 id="auth-title">{title}</h1>
          <p className="auth-card__intro">{description}</p>
          {children}
        </section>
      </main>
      <Footer />
    </>
  );
}

function validateLogin(values) {
  const errors = {};
  if (!values.email.trim()) {
    errors.email = 'Saisissez votre adresse e-mail.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
    errors.email = 'Saisissez une adresse e-mail valide.';
  }
  if (!values.password) errors.password = 'Saisissez votre mot de passe.';
  return errors;
}

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();
  const [profile, setProfile] = useState('client');
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function updateField(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: '' }));
    setMessage('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = validateLogin(values);
    setErrors(nextErrors);
    setMessage('');
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      const user = await login(values.email.trim(), values.password);
      // Le role vient du serveur : le profil choisi n'est qu'une indication visuelle.
      const from = location.state?.from;
      const destination =
        user.role === 'CLIENT' && from && !from.startsWith('/connexion')
          ? from
          : (roleDestinations[user.role] ?? '/');
      navigate(destination, { replace: true });
    } catch (error) {
      setMessage(getAuthError(error, 'Connexion impossible. Vérifiez vos identifiants.', 'login'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      compact
      description="Connectez-vous pour retrouver vos bonnes adresses et suivre vos commandes."
      title="Connexion"
    >
      <form className="auth-form" noValidate onSubmit={handleSubmit}>
        <ProfileSelector onChange={setProfile} value={profile} />
        <FormField
          autoComplete="email"
          error={errors.email}
          id="login-email"
          label="Adresse e-mail"
          onChange={(event) => updateField('email', event.target.value)}
          placeholder="nom@exemple.com"
          type="email"
          value={values.email}
        />
        <PasswordField
          autoComplete="current-password"
          error={errors.password}
          id="login-password"
          label="Mot de passe"
          onChange={(event) => updateField('password', event.target.value)}
          placeholder="Votre mot de passe"
          value={values.password}
        />
        <div className="auth-form__forgot">
          <Link to="/mot-de-passe-oublie">Mot de passe oublié ?</Link>
        </div>
        {message && <Feedback>{message}</Feedback>}
        <Button className="auth-submit" loading={submitting} type="submit">
          Se connecter
          <Icon name="arrowRight" size={18} />
        </Button>
      </form>
      <p className="auth-card__switch">
        Pas encore de compte ? <Link to="/inscription">S’inscrire</Link>
      </p>
    </AuthShell>
  );
}

function formatPhone(digits) {
  return [digits.slice(0, 3), digits.slice(3, 5), digits.slice(5, 7), digits.slice(7, 9)]
    .filter(Boolean)
    .join(' ');
}

function normalizePhone(value) {
  let digits = value.replace(/\D/g, '');
  if (digits.startsWith('237')) digits = digits.slice(3);
  return digits;
}

function validateRegistration(values) {
  const errors = {};
  if (!values.name.trim()) errors.name = 'Saisissez votre nom complet.';
  if (!values.email.trim()) {
    errors.email = 'Saisissez votre adresse e-mail.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
    errors.email = 'Saisissez une adresse e-mail valide.';
  }

  const phone = normalizePhone(values.phone);
  if (!phone) {
    errors.phone = 'Saisissez votre numéro de téléphone.';
  } else if (!/^6\d{8}$/.test(phone)) {
    errors.phone = 'Entrez un numéro camerounais valide au format 6XX XX XX XX.';
  }

  if (values.password.length < 8) {
    errors.password = 'Le mot de passe doit contenir au moins 8 caractères.';
  }
  if (!values.confirmPassword) {
    errors.confirmPassword = 'Confirmez votre mot de passe.';
  } else if (values.password !== values.confirmPassword) {
    errors.confirmPassword = 'Les mots de passe ne correspondent pas.';
  }
  if (!values.acceptedTerms) {
    errors.acceptedTerms = 'Vous devez accepter les conditions et la politique de confidentialité.';
  }
  return errors;
}

export function RegisterPage() {
  const [values, setValues] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    acceptedTerms: false,
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  function updateField(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: '' }));
    setMessage('');
    setSuccess(false);
  }

  function updatePhone(event) {
    let digits = normalizePhone(event.target.value).slice(0, 9);
    updateField('phone', formatPhone(digits));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = validateRegistration(values);
    setErrors(nextErrors);
    setMessage('');
    setSuccess(false);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await api('/auth/register', {
        method: 'POST',
        body: {
          name: values.name.trim(),
          email: values.email.trim(),
          phone: `+237${normalizePhone(values.phone)}`,
          password: values.password,
        },
      });
      setSuccess(true);
      setMessage('Compte créé. Consultez votre e-mail pour confirmer votre inscription.');
      setValues({
        name: '',
        email: '',
        phone: '',
        password: '',
        confirmPassword: '',
        acceptedTerms: false,
      });
    } catch (error) {
      setMessage(
        getAuthError(
          error,
          'Inscription impossible. Vérifiez les informations saisies.',
          'register',
        ),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      description="Créez votre compte pour commander vos plats préférés à Douala et Yaoundé."
      title="Inscription Client"
    >
      <form className="auth-form" noValidate onSubmit={handleSubmit}>
        <FormField
          autoComplete="name"
          error={errors.name}
          id="register-name"
          label="Nom complet"
          onChange={(event) => updateField('name', event.target.value)}
          placeholder="Votre nom et prénom"
          value={values.name}
        />
        <FormField
          autoComplete="email"
          error={errors.email}
          id="register-email"
          label="Adresse e-mail"
          onChange={(event) => updateField('email', event.target.value)}
          placeholder="nom@exemple.com"
          type="email"
          value={values.email}
        />
        <FormField
          autoComplete="tel-national"
          error={errors.phone}
          id="register-phone"
          inputMode="tel"
          label="Numéro de téléphone"
          onChange={updatePhone}
          placeholder="6XX XX XX XX"
          prefix="+237"
          type="tel"
          value={values.phone}
        />
        <PasswordField
          autoComplete="new-password"
          error={errors.password}
          id="register-password"
          label="Mot de passe"
          onChange={(event) => updateField('password', event.target.value)}
          placeholder="8 caractères minimum"
          value={values.password}
        />
        <PasswordField
          autoComplete="new-password"
          error={errors.confirmPassword}
          id="register-confirm-password"
          label="Confirmer le mot de passe"
          onChange={(event) => updateField('confirmPassword', event.target.value)}
          placeholder="Répétez votre mot de passe"
          value={values.confirmPassword}
        />
        <div className="auth-terms">
          <input
            aria-describedby={errors.acceptedTerms ? 'register-terms-error' : undefined}
            aria-invalid={Boolean(errors.acceptedTerms)}
            checked={values.acceptedTerms}
            id="register-terms"
            onChange={(event) => updateField('acceptedTerms', event.target.checked)}
            type="checkbox"
          />
          <label htmlFor="register-terms">
            J’accepte les <a href="#mentions-legales">conditions d’utilisation</a> et la{' '}
            <a href="#mentions-legales">politique de confidentialité</a>.
          </label>
        </div>
        {errors.acceptedTerms && (
          <p className="auth-field__error" id="register-terms-error">
            {errors.acceptedTerms}
          </p>
        )}
        {message && <Feedback kind={success ? 'success' : 'error'}>{message}</Feedback>}
        <Button className="auth-submit" loading={submitting} type="submit">
          Créer mon compte
          <Icon name="arrowRight" size={18} />
        </Button>
      </form>

      <section aria-labelledby="auth-professional-title" className="auth-professional">
        <h2 id="auth-professional-title">Vous êtes un professionnel ?</h2>
        <Link className="auth-professional__card" to="/inscription/restaurateur">
          <span aria-hidden="true" className="auth-professional__icon">
            <Icon name="store" size={21} />
          </span>
          <span>
            <strong>Inscription Restaurateur</strong>
            <small>Gérez votre restaurant et vos commandes.</small>
          </span>
          <Icon className="auth-professional__arrow" name="arrowRight" size={19} />
        </Link>
        <Link className="auth-professional__card" to="/inscription/livreur">
          <span
            aria-hidden="true"
            className="auth-professional__icon auth-professional__icon--green"
          >
            <Icon name="truck" size={21} />
          </span>
          <span>
            <strong>Inscription Livreur</strong>
            <small>Livrez selon vos disponibilités.</small>
          </span>
          <Icon className="auth-professional__arrow" name="arrowRight" size={19} />
        </Link>
      </section>
      <p className="auth-card__switch">
        Déjà un compte ? <Link to="/connexion">Se connecter</Link>
      </p>
    </AuthShell>
  );
}

export function PendingAuthPage({
  title,
  description,
  statusMessage = 'Cette étape n’est pas encore disponible. Aucune inscription ou demande n’a été envoyée.',
  actionHref = '/inscription',
  actionLabel = 'Retour à l’inscription',
}) {
  return (
    <AuthShell compact description={description} title={title}>
      <div className="auth-pending">
        <p>{statusMessage}</p>
        <Link className="button button--primary" to={actionHref}>
          {actionLabel}
        </Link>
      </div>
    </AuthShell>
  );
}

const PARTNER_PENDING_FEEDBACK =
  'Votre compte est en cours de validation. Vous recevrez un e-mail.';

// F-04 : inscription restaurateur ou livreur, compte inactif jusqu'a validation par l'admin.
export function PartnerRegisterPage({ role }) {
  const isCourier = role === 'COURIER';
  const [values, setValues] = useState({
    name: '',
    email: '',
    phone: '',
    zone: '',
    password: '',
    confirmPassword: '',
    acceptedTerms: false,
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  function updateField(field, value) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: '' }));
    setMessage('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = validateRegistration(values);
    if (isCourier && !values.zone.trim()) nextErrors.zone = 'Indiquez votre zone de livraison.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    setSubmitting(true);
    try {
      const result = await api('/auth/register/partner', {
        method: 'POST',
        body: {
          role,
          name: values.name.trim(),
          email: values.email.trim(),
          phone: `+237${normalizePhone(values.phone)}`,
          password: values.password,
          ...(values.zone.trim() && { zone: values.zone.trim() }),
        },
      });
      setSuccess(true);
      // Message renvoye par l'API (compte en attente de validation par l'administrateur).
      setMessage(result?.message ?? PARTNER_PENDING_FEEDBACK);
    } catch (error) {
      setSuccess(false);
      setMessage(getAuthError(error, 'Inscription impossible.', 'register'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      description={
        isCourier
          ? 'Livrez selon vos disponibilités. Votre compte sera validé par notre équipe.'
          : 'Gérez votre restaurant et vos commandes. Votre compte sera validé par notre équipe.'
      }
      title={isCourier ? 'Inscription Livreur' : 'Inscription Restaurateur'}
    >
      {success ? (
        <div className="auth-pending">
          <AnimatedCheck size={64} />
          <Feedback kind="success">{message}</Feedback>
          <p className="auth-pending__hint">
            Un administrateur va vérifier votre demande. Vous pourrez vous connecter dès que votre
            compte sera validé.
          </p>
          <Link className="button button--primary" to="/connexion">
            Retour à la connexion
          </Link>
        </div>
      ) : (
        <form className="auth-form" noValidate onSubmit={handleSubmit}>
          <FormField
            autoComplete="name"
            error={errors.name}
            id="partner-name"
            label={isCourier ? 'Nom complet' : 'Nom du gérant'}
            onChange={(event) => updateField('name', event.target.value)}
            value={values.name}
          />
          <FormField
            autoComplete="email"
            error={errors.email}
            id="partner-email"
            label="Adresse e-mail"
            onChange={(event) => updateField('email', event.target.value)}
            type="email"
            value={values.email}
          />
          <FormField
            error={errors.phone}
            id="partner-phone"
            inputMode="tel"
            label="Numéro de téléphone"
            onChange={(event) =>
              updateField('phone', formatPhone(normalizePhone(event.target.value).slice(0, 9)))
            }
            placeholder="6XX XX XX XX"
            prefix="+237"
            type="tel"
            value={values.phone}
          />
          <FormField
            error={errors.zone}
            id="partner-zone"
            label={isCourier ? 'Zone de livraison' : 'Quartier du restaurant (facultatif)'}
            onChange={(event) => updateField('zone', event.target.value)}
            placeholder="Ex. Centre-ville"
            value={values.zone}
          />
          <PasswordField
            autoComplete="new-password"
            error={errors.password}
            id="partner-password"
            label="Mot de passe"
            onChange={(event) => updateField('password', event.target.value)}
            placeholder="8 caractères minimum"
            value={values.password}
          />
          <PasswordField
            autoComplete="new-password"
            error={errors.confirmPassword}
            id="partner-confirm-password"
            label="Confirmer le mot de passe"
            onChange={(event) => updateField('confirmPassword', event.target.value)}
            value={values.confirmPassword}
          />
          <div className="auth-terms">
            <input
              checked={values.acceptedTerms}
              id="partner-terms"
              onChange={(event) => updateField('acceptedTerms', event.target.checked)}
              type="checkbox"
            />
            <label htmlFor="partner-terms">J’accepte les conditions d’utilisation.</label>
          </div>
          {errors.acceptedTerms && <p className="auth-field__error">{errors.acceptedTerms}</p>}
          {message && <Feedback>{message}</Feedback>}
          <Button className="auth-submit" loading={submitting} type="submit">
            Envoyer ma demande
          </Button>
        </form>
      )}
    </AuthShell>
  );
}

// F-03 : demande de lien de reinitialisation (valable 1 h, usage unique).
// F-03 : mot de passe oublie en 3 etapes : e-mail -> code a 6 chiffres -> nouveau mot de passe.
// Le code (15 min, 5 essais) est verifie cote serveur ; le mot de passe n'est jamais envoye par e-mail.
const RESEND_DELAY_S = 60;

export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [kind, setKind] = useState('success');
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function sendCode(event) {
    event?.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setKind('error');
      setMessage('Saisissez une adresse e-mail valide.');
      return;
    }
    setBusy(true);
    try {
      await api('/auth/forgot-password', { method: 'POST', body: { email: email.trim() } });
      setKind('success');
      setMessage(
        'Si un compte existe pour cette adresse, un code à 6 chiffres valable 15 minutes vient d’être envoyé.',
      );
      setStep('code');
      setCooldown(RESEND_DELAY_S);
    } catch (error) {
      setKind('error');
      setMessage(getAuthError(error, 'Demande impossible.', 'forgot'));
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event) {
    event.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      setKind('error');
      setMessage('Le code contient 6 chiffres.');
      return;
    }
    setBusy(true);
    try {
      const { resetToken } = await api('/auth/forgot-password/verify', {
        method: 'POST',
        body: { email: email.trim(), code: code.trim() },
      });
      // Le jeton a usage unique passe par l'etat de navigation (pas dans l'URL ni l'historique).
      navigate('/reset-password', { state: { token: resetToken } });
    } catch (error) {
      setKind('error');
      setMessage(getAuthError(error, 'Code invalide ou expiré.', 'verify'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      compact
      description={
        step === 'email'
          ? 'Recevez un code de vérification par e-mail.'
          : `Saisissez le code envoyé à ${email.trim()}.`
      }
      title="Mot de passe oublié"
    >
      {step === 'email' ? (
        <form className="auth-form" noValidate onSubmit={sendCode}>
          <FormField
            autoComplete="email"
            id="forgot-email"
            label="Adresse e-mail"
            onChange={(event) => setEmail(event.target.value)}
            type="email"
            value={email}
          />
          {message && <Feedback kind={kind}>{message}</Feedback>}
          <Button className="auth-submit" loading={busy} type="submit">
            Recevoir un code
          </Button>
        </form>
      ) : (
        <form className="auth-form" noValidate onSubmit={verifyCode}>
          <FormField
            autoComplete="one-time-code"
            hint="Valable 15 minutes, 5 essais maximum."
            id="forgot-code"
            inputMode="numeric"
            label="Code de vérification"
            onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="000000"
            value={code}
          />
          {message && <Feedback kind={kind}>{message}</Feedback>}
          <Button className="auth-submit" loading={busy} type="submit">
            Vérifier le code
          </Button>
          <button
            className="auth-link-button"
            disabled={cooldown > 0 || busy}
            onClick={() => sendCode()}
            type="button"
          >
            {cooldown > 0 ? `Renvoyer le code (${cooldown} s)` : 'Renvoyer le code'}
          </button>
          <button
            className="auth-link-button"
            onClick={() => {
              setStep('email');
              setCode('');
              setMessage('');
            }}
            type="button"
          >
            Changer d’adresse e-mail
          </button>
        </form>
      )}
      <p className="auth-card__switch">
        <Link to="/connexion">Retour à la connexion</Link>
      </p>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const location = useLocation();
  // Jeton issu de la verification du code (etat de navigation) ou de l'ancien lien e-mail.
  const token = location.state?.token ?? params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState('');
  const [done, setDone] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (password.length < 8)
      return setMessage('Le mot de passe doit contenir au moins 8 caractères.');
    if (password !== confirm) return setMessage('Les mots de passe ne correspondent pas.');
    try {
      await api('/auth/reset-password', { method: 'POST', body: { token, newPassword: password } });
      setDone(true);
    } catch (error) {
      setMessage(getAuthError(error, 'Lien invalide ou expiré.', 'reset'));
    }
    return undefined;
  }

  return (
    <AuthShell
      compact
      description="Choisissez un nouveau mot de passe."
      title="Nouveau mot de passe"
    >
      {done ? (
        <div className="auth-pending">
          <AnimatedCheck size={64} />
          <Feedback kind="success">Mot de passe modifié. Vous pouvez vous connecter.</Feedback>
          <Link className="button button--primary" to="/connexion">
            Se connecter
          </Link>
        </div>
      ) : (
        <form className="auth-form" noValidate onSubmit={handleSubmit}>
          <PasswordField
            autoComplete="new-password"
            id="reset-password"
            label="Nouveau mot de passe"
            onChange={(event) => setPassword(event.target.value)}
            value={password}
          />
          <PasswordField
            autoComplete="new-password"
            id="reset-confirm"
            label="Confirmer le mot de passe"
            onChange={(event) => setConfirm(event.target.value)}
            value={confirm}
          />
          {!token && (
            <Feedback>
              Session de réinitialisation absente :{' '}
              <Link to="/mot-de-passe-oublie">demandez un code</Link>.
            </Feedback>
          )}
          {message && <Feedback>{message}</Feedback>}
          <Button className="auth-submit" disabled={!token} type="submit">
            Enregistrer
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
