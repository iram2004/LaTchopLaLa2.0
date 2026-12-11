// Profil du client : coordonnees (nom, telephone) et changement de mot de passe.
// Reutilise les routes existantes /users/me et /users/me/password.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../app/providers.jsx';
import { api } from '../../shared/api/client.js';
import { AuthHeader, Footer } from '../catalog/LandingPage.jsx';
import { Avatar } from '../../shared/components/Avatar.jsx';
import { Button } from '../../shared/components/Button.jsx';
import { useToast } from '../../shared/components/Toast.jsx';
import './client.css';

export function ProfilePage() {
  const navigate = useNavigate();
  const { user, reloadUser } = useAuth();
  const [profile, setProfile] = useState({ name: user?.name ?? '', phone: user?.phone ?? '' });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const toast = useToast();
  const [saving, setSaving] = useState('');
  // Retours en toasts (succes vert, erreur rouge).
  const setMessage = ({ type, text }) =>
    type === 'error' ? toast.error(text) : toast.success(text);

  async function saveProfile(event) {
    event.preventDefault();
    setSaving('profile');
    try {
      await api('/users/me', { method: 'PATCH', body: profile });
      await reloadUser();
      setMessage({ type: 'success', text: 'Profil mis à jour.' });
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setSaving('');
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    if (passwords.newPassword !== passwords.confirm) {
      setMessage({ type: 'error', text: 'Les deux mots de passe ne correspondent pas.' });
      return;
    }
    setSaving('password');
    try {
      await api('/users/me/password', {
        method: 'PATCH',
        body: { currentPassword: passwords.currentPassword, newPassword: passwords.newPassword },
      });
      setPasswords({ currentPassword: '', newPassword: '', confirm: '' });
      setMessage({ type: 'success', text: 'Mot de passe modifié.' });
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setSaving('');
    }
  }

  return (
    <div className="site-shell lt-app">
      <AuthHeader onAuthClick={() => navigate('/connexion')} />
      <main className="client-profile page-container lt-page">
        <div className="client-profile__header">
          <Avatar name={user?.name} size={64} />
          <div>
            <h1>Mon profil</h1>
            <p className="client-home__muted">{user?.email}</p>
          </div>
        </div>
        <div className="client-profile__grid">
          <form className="client-profile__card lt-card lt-stagger-item" onSubmit={saveProfile}>
            <h2>Mes coordonnées</h2>
            <label>
              Nom complet
              <input
                minLength={2}
                onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                required
                value={profile.name}
              />
            </label>
            <label>
              Téléphone
              <input
                minLength={7}
                onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                required
                type="tel"
                value={profile.phone}
              />
            </label>
            <Button loading={saving === 'profile'} type="submit">
              Enregistrer
            </Button>
          </form>
          <form
            className="client-profile__card lt-card lt-stagger-item"
            onSubmit={changePassword}
            style={{ '--lt-i': 1 }}
          >
            <h2>Mot de passe</h2>
            <label>
              Mot de passe actuel
              <input
                autoComplete="current-password"
                onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })}
                required
                type="password"
                value={passwords.currentPassword}
              />
            </label>
            <label>
              Nouveau mot de passe (8 caractères minimum)
              <input
                autoComplete="new-password"
                minLength={8}
                onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })}
                required
                type="password"
                value={passwords.newPassword}
              />
            </label>
            <label>
              Confirmation
              <input
                autoComplete="new-password"
                minLength={8}
                onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })}
                required
                type="password"
                value={passwords.confirm}
              />
            </label>
            <Button loading={saving === 'password'} type="submit" variant="secondary">
              Changer le mot de passe
            </Button>
          </form>
        </div>
      </main>
      <Footer />
    </div>
  );
}
