import { prisma } from "../../database/prisma.js";

export class StoreSettingsServiceError extends Error {
  constructor(
    message: string,
    public readonly code: "INVALID_WHATSAPP"
  ) {
    super(message);
    this.name = "StoreSettingsServiceError";
  }
}

/**
 * Mantém apenas os dígitos e normaliza números brasileiros locais
 * acrescentando o código do país (55).
 *
 * Números internacionais devem ser informados com o código do país.
 */
function normalizeWhatsapp(value: string | null | undefined): string | null {
  if (value == null || value.trim() === "") return null;

  const digits = value.replace(/\D/g, "");

  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }

  if (digits.length >= 12 && digits.length <= 15) {
    return digits;
  }

  throw new StoreSettingsServiceError(
    "Informe um número válido com DDD. Para números internacionais, inclua o código do país.",
    "INVALID_WHATSAPP"
  );
}

async function getOrCreateSettings() {
  const existing = await prisma.storeSetting.findFirst({
    orderBy: { createdAt: "asc" }
  });

  if (existing) return existing;

  // Cada instalação possui seu próprio banco. O registro é criado sob
  // demanda, aproveitando os campos e defaults já existentes no schema.
  try {
    return await prisma.storeSetting.create({
      data: {
        name: "Minha Loja",
        slug: "minha-loja",
        whatsapp: null
      }
    });
  } catch (error) {
    // Protege contra duas primeiras requisições simultâneas tentando criar
    // a configuração padrão com o mesmo slug.
    const createdByAnotherRequest = await prisma.storeSetting.findFirst({
      orderBy: { createdAt: "asc" }
    });

    if (createdByAnotherRequest) return createdByAnotherRequest;
    throw error;
  }
}

export const StoreSettingsService = {
  async get() {
    const settings = await getOrCreateSettings();
    return {
      name: settings.name,
      whatsapp: settings.whatsapp
    };
  },

  async update(input: { name?: string; whatsapp?: string | null }) {
    const settings = await getOrCreateSettings();
    const whatsapp = normalizeWhatsapp(input.whatsapp);

    const updated = await prisma.storeSetting.update({
      where: { id: settings.id },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        whatsapp
      }
    });

    return {
      name: updated.name,
      whatsapp: updated.whatsapp
    };
  }
};
