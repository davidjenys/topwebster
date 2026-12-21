// Konfigurace značky na jednom místě (rebrand: scripts/rebrand.sh nebo úprava tohoto souboru).
export const SITE = {
  brand: 'TopWebster',
  logo: 'topwebster',
  url: 'https://topwebster.com',
  // Při buildu lze přepsat (lokální test, staging): PUBLIC_API_URL=http://localhost:8787 npm run build
  api: (typeof process !== 'undefined' && process.env.PUBLIC_API_URL) || 'https://api.topwebster.com',
  email: 'info@topwebster.com',
  operator: 'Ing. David Jenyš',
  ico: '05168791',
  city: 'Brno',
  // Reference: jen dodané weby klientů se souhlasem, načítají se z API při buildu (src/data/references.json).
};
