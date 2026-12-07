
import {
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual
} from "node:crypto";

import { promisify } from "node:util";

import { prisma } from "../../database/prisma.js";

const scrypt = promisify(scryptCallback);

const PASSWORD_KEY_LENGTH = 64;
const SESSION_DURATION_DAYS = 7;

// Gera o hash seguro de uma senha.
// O formato armazenado será: scrypt$salt$hash.
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");

  const derivedKey = (await scrypt(
    password,
    salt,
    PASSWORD_KEY_LENGTH
  )) as Buffer;

  return `scrypt$${salt}$${derivedKey.toString("hex")}`;
}


// Compara uma senha informada com o hash armazenado.
export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split("$");

  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }

  const salt = parts[1];
  const storedKey = parts[2];

  if (salt === undefined || storedKey === undefined) {
    return false;
  }

  if (
    !/^[a-f0-9]{32}$/i.test(salt) ||
    !/^[a-f0-9]{128}$/i.test(storedKey)
  ) {
    return false;
  }

  const derivedKey = (await scrypt(
    password,
    salt,
    PASSWORD_KEY_LENGTH
  )) as Buffer;

  const expectedKey = Buffer.from(storedKey, "hex");

  return timingSafeEqual(derivedKey, expectedKey);
}



// Transforma o token da sessão em um hash SHA-256.
function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// Busca um usuário pelo e-mail e verifica suas credenciais.
export async function verifyCredentials(
  email: string,
  password: string
) {
  const user = await prisma.user.findUnique({
    where: { email }
  });

  if (!user || !user.isActive) {
    return null;
  }

  const passwordIsValid = await verifyPassword(
    password,
    user.passwordHash
  );

  if (!passwordIsValid) {
    return null;
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role
  };
}

// Cria uma sessão e retorna o token que será enviado ao navegador.
// Somente o hash do token é armazenado no banco.
export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");

  const tokenHash = hashSessionToken(token);

  const expiresAt = new Date(
    Date.now() + SESSION_DURATION_DAYS * 24 * 60 * 60 * 1000
  );

  await prisma.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt
    }
  });

  return {
    token,
    expiresAt
  };
}

// Valida uma sessão e retorna os dados públicos do usuário.
export async function getSessionUser(token: string) {
  const tokenHash = hashSessionToken(token);

  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: { user: true }
  });

  if (!session) {
    return null;
  }

  if (
    session.expiresAt <= new Date() ||
    !session.user.isActive
  ) {
    await prisma.session.deleteMany({
      where: { id: session.id }
    });

    return null;
  }

  return {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    role: session.user.role
  };
}

// Encerra uma sessão pelo token recebido.
export async function deleteSession(token: string): Promise<void> {
  const tokenHash = hashSessionToken(token);

  await prisma.session.deleteMany({
    where: { tokenHash }
  });
}
