#!/usr/bin/env node
/**
 * Generador offline de hashes scrypt para Control Maestro 3FA (Fidelizia).
 *
 * Uso:
 *   node scripts/generate-master-hashes.mjs
 *
 * Nunca guarda contraseñas, PINs ni respuestas en disco ni en Git.
 * Imprime únicamente las variables de entorno con hashes scrypt (N=16384, r=8, p=1)
 * listas para pegar en `.env.local` y en Vercel Environment Variables.
 */

import crypto from 'node:crypto';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SALT_BYTES = 16;

function normalizeSecretAnswer(answer) {
  return String(answer ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function hashMasterSecret(secret) {
  const saltHex = crypto.randomBytes(SALT_BYTES).toString('hex');
  const derived = crypto.scryptSync(secret, saltHex, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: 64 * 1024 * 1024,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${saltHex}$${derived.toString('hex')}`;
}

async function askRequired(rl, promptText, validate) {
  while (true) {
    const raw = (await rl.question(promptText)).trim();
    const error = validate(raw);
    if (!error) return raw;
    console.error(`  [!] ${error}`);
  }
}

async function main() {
  console.log('\n====================================================================');
  console.log('  FIDELIZIA · GENERADOR OFFLINE DE HASHES 3FA (CONTROL MAESTRO)');
  console.log('====================================================================');
  console.log('  Algoritmo: scrypt (N=16384, r=8, p=1, keylen=64)');
  console.log('  Nada se guarda en archivos. Pega la salida en .env.local / Vercel.\n');

  const rl = readline.createInterface({ input, output });

  try {
    const identifier = await askRequired(
      rl,
      '1. Identificador maestro (email o usuario exclusivo): ',
      (v) => (v.length >= 3 ? null : 'Debe tener al menos 3 caracteres.')
    );

    const password = await askRequired(
      rl,
      '2. Contraseña maestra (mínimo 10 caracteres): ',
      (v) => (v.length >= 10 ? null : 'Usa una contraseña robusta de al menos 10 caracteres.')
    );

    const pin = await askRequired(
      rl,
      '3. PIN maestro (6 a 8 dígitos numéricos): ',
      (v) => (/^\d{6,8}$/.test(v) ? null : 'El PIN maestro debe tener entre 6 y 8 dígitos numéricos.')
    );

    console.log('\n4. Configura tus 5 preguntas secretas (las respuestas se normalizan sin tildes/mayúsculas):');
    const questions = [];
    for (let i = 1; i <= 5; i++) {
      const prompt = await askRequired(
        rl,
        `   Pregunta #${i}: `,
        (v) => (v.length >= 5 ? null : 'La pregunta debe tener al menos 5 caracteres.')
      );
      const answer = await askRequired(
        rl,
        `   Respuesta #${i}: `,
        (v) => (normalizeSecretAnswer(v).length >= 2 ? null : 'La respuesta debe tener al menos 2 caracteres.')
      );

      questions.push({
        id: i,
        prompt,
        answerHash: hashMasterSecret(normalizeSecretAnswer(answer)),
      });
    }

    const masterSessionSecret = crypto.randomBytes(32).toString('hex');
    const securityLogPepper = crypto.randomBytes(32).toString('hex');
    const passwordHash = hashMasterSecret(password);
    const pinHash = hashMasterSecret(pin);
    const questionsJson = JSON.stringify(questions);

    console.log('\n====================================================================');
    console.log('  COPIA ESTAS VARIABLES EN .env.local Y VERCEL (NUNCA LAS SUBAS A GIT)');
    console.log('====================================================================\n');
    console.log(`MASTER_ADMIN_IDENTIFIER=${identifier.toLowerCase()}`);
    console.log(`MASTER_SESSION_SECRET=${masterSessionSecret}`);
    console.log(`SECURITY_LOG_PEPPER=${securityLogPepper}`);
    console.log(`MASTER_PASSWORD_HASH=${passwordHash}`);
    console.log(`MASTER_PIN_HASH=${pinHash}`);
    console.log(`MASTER_SECRET_QUESTIONS_JSON='${questionsJson}'`);
    console.log('\n====================================================================\n');
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error('[generate-master-hashes] Error:', err?.message ?? err);
  process.exit(1);
});
