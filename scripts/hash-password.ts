/**
 * Genera el valor de FLUX_PASSWORD_HASH. Uso:
 *   pnpm flux:hash-password            (pregunta la contraseña, sin eco)
 *   pnpm flux:hash-password micontra   (útil en scripts; queda en el historial)
 */
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

import { hashPassword } from "../src/server/password";

async function ask(): Promise<string> {
  const rl = createInterface({ input: stdin, output: stdout, terminal: true });
  // Sin eco: la contraseña no queda en pantalla.
  const originalWrite = stdout.write.bind(stdout);
  let masking = false;
  (stdout as unknown as { write: typeof originalWrite }).write = ((chunk: string) =>
    masking ? true : originalWrite(chunk)) as typeof originalWrite;

  const promise = rl.question("Contraseña: ");
  masking = true;
  const answer = await promise;
  masking = false;
  (stdout as unknown as { write: typeof originalWrite }).write = originalWrite;
  originalWrite("\n");
  rl.close();
  return answer;
}

const fromArgs = process.argv[2];
const password = fromArgs ?? (await ask());

if (password.trim().length < 8) {
  console.error("Usa al menos 8 caracteres.");
  process.exit(1);
}

console.log(`FLUX_PASSWORD_HASH=${await hashPassword(password)}`);
