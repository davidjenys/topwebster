// Musí být první import v index.ts: načte tajné hodnoty dřív, než se vytvoří pool databáze a další moduly čtou env.
import { loadSecretsFile } from './lib/secrets-file.js';

loadSecretsFile();
