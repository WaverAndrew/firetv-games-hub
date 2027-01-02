// Browser stand-ins for the few Node APIs the game engines import.
import countries from '../../../public/data/world-countries.json';
export const randomBytes = n => crypto.getRandomValues(new Uint8Array(n));
export const readFileSync = () => JSON.stringify(countries);
export const fileURLToPath = () => '/';
export default { dirname: () => '/', resolve: () => '/' };
