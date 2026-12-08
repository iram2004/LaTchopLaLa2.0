import { buildWelcomeEmail } from '../../src/modules/notifications/templates/welcome.js';

describe('welcome email templates', () => {
  it.each([
    ['CLIENT', 'compte client', 'Commander en livraison'],
    ['RESTAURATEUR', 'compte restaurateur', 'Créer votre restaurant'],
    ['COURIER', 'compte livreur', 'courses proposées'],
  ])('builds a dedicated %s email', (role, intro, feature) => {
    const mail = buildWelcomeEmail(
      { name: 'Awa', role },
      { frontendUrl: 'https://latchoplala.example/' },
    );

    expect(mail.subject).toBe('Bienvenue sur LaTchopLaLa !');
    expect(mail.text).toContain('Bonjour Awa');
    expect(mail.text).toContain(intro);
    expect(mail.text).toContain(feature);
    expect(mail.text).toContain('https://latchoplala.example/connexion');
    expect(mail.text).toContain('Merci');
  });

  it('escapes user-provided names in the HTML version', () => {
    const mail = buildWelcomeEmail({ name: '<script>x</script>', role: 'CLIENT' });
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;script&gt;');
  });

  it('tells partners that their account awaits validation', () => {
    expect(buildWelcomeEmail({ name: 'Paul', role: 'COURIER' }).text).toContain('validation');
  });
});
