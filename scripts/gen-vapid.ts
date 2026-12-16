/**
 * Genera el par de claves VAPID para Web Push (ARCHITECTURE §6.6).
 * Uso: pnpm flux:vapid
 */
import { generateVAPIDKeys } from "web-push";

const keys = generateVAPIDKeys();

console.log(`FLUX_VAPID_PUBLIC=${keys.publicKey}`);
console.log(`FLUX_VAPID_PRIVATE=${keys.privateKey}`);
console.log("FLUX_VAPID_SUBJECT=mailto:tu@example.com");
