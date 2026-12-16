// Konfigurace značky na jednom místě (rebrand: scripts/rebrand.sh nebo úprava tohoto souboru).
export const SITE = {
  brand: 'TopWebster',
  logo: 'topwebster',
  url: 'https://topwebster.cz',
  // Při buildu lze přepsat (lokální test, staging): PUBLIC_API_URL=http://localhost:8787 npm run build
  api: (typeof process !== 'undefined' && process.env.PUBLIC_API_URL) || 'https://api.topwebster.cz',
  email: 'info@topwebster.cz',
  operator: 'Ing. David Jenyš',
  ico: '05168791',
  city: 'Brno',
  // Portfolio (OQ-09): jen vlastní projekty, žádné vymyšlené reference.
  work: [
    { name: 'JeToRozbity.cz', url: 'https://jetorozbity.cz', key: 'work.jtr' },
    { name: 'SIJUeshop.com', url: 'https://sijueshop.com', key: 'work.siju' }
  ]
};
