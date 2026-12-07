
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

import { Prisma } from "../generated/prisma/client.ts";
import { prisma } from "../database/prisma.js";
import { hashPassword } from "../modules/auth/auth.service.js";

// Lê uma senha sem exibir os caracteres digitados.
async function readHiddenPassword(message: string): Promise<string> {
  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
    throw new Error(
      "Execute este comando diretamente em um terminal interativo."
    );
  }

  return new Promise((resolve, reject) => {
    let password = "";

    stdout.write(message);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");

    const cleanup = () => {
      stdin.removeListener("data", onData);
      stdin.setRawMode(false);
      stdout.write("\n");
    };

    const onData = (data: string) => {
      for (const character of data) {
        if (character === "\u0003") {
          cleanup();
          reject(new Error("Operação cancelada."));
          return;
        }

        if (character === "\r" || character === "\n") {
          cleanup();
          resolve(password);
          return;
        }

        if (character === "\u007f" || character === "\b") {
          password = password.slice(0, -1);
          continue;
        }

        if (character >= " " && character !== "\u007f") {
          password += character;
        }
      }
    };

    stdin.on("data", onData);
  });
}

async function main() {
  const terminal = createInterface({
    input: stdin,
    output: stdout
  });

  let name: string;
  let email: string;
  let role: "MANAGER" | "STAFF";

  try {
    console.log("\n=== Cadastro de usuário de teste ===\n");

    name = (await terminal.question("Nome do usuário: ")).trim();

    email = (
      await terminal.question("E-mail do usuário: ")
    ).trim().toLowerCase();

    const selectedRole = (
      await terminal.question("Perfil (MANAGER ou STAFF): ")
    ).trim().toUpperCase();

    if (selectedRole !== "MANAGER" && selectedRole !== "STAFF") {
      throw new Error("Perfil inválido. Utilize MANAGER ou STAFF.");
    }

    role = selectedRole;
  } finally {
    terminal.close();
  }

  if (!name || name.length > 120) {
    throw new Error("O nome deve ter entre 1 e 120 caracteres.");
  }

  if (
    email.length > 255 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw new Error("Informe um endereço de e-mail válido.");
  }

  const password = await readHiddenPassword(
    "Senha (mínimo 12 caracteres): "
  );

  if (password.length < 12 || password.length > 128) {
    throw new Error("A senha deve ter entre 12 e 128 caracteres.");
  }

  const confirmation = await readHiddenPassword("Confirme a senha: ");

  if (password !== confirmation) {
    throw new Error("As senhas não correspondem.");
  }

  const passwordHash = await hashPassword(password);

  await prisma.$transaction(
    async (transaction) => {
      const existingUser = await transaction.user.findUnique({
        where: { email }
      });

      if (existingUser) {
        throw new Error("Já existe um usuário cadastrado com esse e-mail.");
      }

      await transaction.user.create({
        data: {
          name,
          email,
          passwordHash,
          role,
          isActive: true
        }
      });
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable
    }
  );

  console.log("\nUsuário de teste criado com sucesso!");
  console.log(`Perfil: ${role}`);
  console.log("A senha não foi exibida nem armazenada em texto puro.");
}

main()
  .catch((error: unknown) => {
    const message =
      error instanceof Error ? error.message : "Erro inesperado.";

    console.error("\nFalha no cadastro:", message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
