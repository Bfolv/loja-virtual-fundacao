
import { Prisma } from "../../generated/prisma/client.ts";
import { prisma } from "../../database/prisma.js";

import {
  saveProductImage,
  deleteStoredProductImage,
  ProductImageStorageError
} from "./product-image-storage.service.js";

const MAX_IMAGES_PER_PRODUCT = 8;

export class ProductImageServiceError extends Error {
  constructor(
    public readonly code:
      | "NOT_FOUND"
      | "LIMIT_REACHED"
      | "CONFLICT"
      | "INVALID_IMAGE"
      | "FILE_TOO_LARGE"
      | "STORAGE_ERROR",
    message: string
  ) {
    super(message);
    this.name = "ProductImageServiceError";
  }
}

// Converte erros do armazenamento em erros conhecidos do serviço.
function handleStorageError(error: unknown): never {
  if (error instanceof ProductImageStorageError) {
    throw new ProductImageServiceError(error.code, error.message);
  }

  throw error;
}

// Registra falhas de limpeza para permitir investigação e recuperação.
async function cleanupUploadedFile(filePath: string): Promise<void> {
  try {
    await deleteStoredProductImage(filePath);
  } catch (error) {
    console.error(
      `[ProductImageService] Falha ao limpar arquivo sem registro no banco: ${filePath}`,
      error
    );
  }
}

// Lista imagens de um produto.
export async function listProductImages(productId: string) {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { id: true }
  });

  if (!product) {
    throw new ProductImageServiceError(
      "NOT_FOUND",
      "Produto não encontrado."
    );
  }

  return prisma.productImage.findMany({
    where: { productId },
    orderBy: [
      { position: "asc" },
      { createdAt: "asc" }
    ]
  });
}

// Adiciona uma imagem ao produto.
export async function addProductImage(
  productId: string,
  buffer: Buffer,
  altText?: string
) {
  if (altText !== undefined && altText.length > 180) {
    throw new ProductImageServiceError(
      "INVALID_IMAGE",
      "O texto alternativo deve ter no máximo 180 caracteres."
    );
  }

  let filePath: string;

  try {
    filePath = await saveProductImage(productId, buffer);
  } catch (error) {
    handleStorageError(error);
  }

  try {
    return await prisma.$transaction(
      async (transaction) => {
        const product = await transaction.product.findUnique({
          where: { id: productId },
          select: { id: true }
        });

        if (!product) {
          throw new ProductImageServiceError(
            "NOT_FOUND",
            "Produto não encontrado."
          );
        }

        const imageCount = await transaction.productImage.count({
          where: { productId }
        });

        if (imageCount >= MAX_IMAGES_PER_PRODUCT) {
          throw new ProductImageServiceError(
            "LIMIT_REACHED",
            "Este produto já possui o limite de 8 imagens."
          );
        }

        const highestPosition =
          await transaction.productImage.aggregate({
            where: { productId },
            _max: { position: true }
          });

        const position =
          (highestPosition._max.position ?? -1) + 1;

        return transaction.productImage.create({
          data: {
            productId,
            filePath,
            altText: altText?.trim() || null,
            position
          }
        });
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      }
    );
  } catch (error) {
    // Se o banco não registrar a imagem, tenta remover o arquivo.
    // Uma falha nessa limpeza é registrada para recuperação posterior.
    await cleanupUploadedFile(filePath);

    if (error instanceof ProductImageServiceError) {
      throw error;
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError
    ) {
      if (error.code === "P2034") {
        throw new ProductImageServiceError(
          "CONFLICT",
          "O produto foi alterado simultaneamente. Tente enviar a imagem novamente."
        );
      }

      if (error.code === "P2003" || error.code === "P2025") {
        throw new ProductImageServiceError(
          "NOT_FOUND",
          "Produto não encontrado."
        );
      }
    }

    throw error;
  }
}

// Atualiza o texto alternativo de uma imagem.
export async function updateProductImageAltText(
  productId: string,
  imageId: string,
  altText: string | null
) {
  if (altText !== null && altText.length > 180) {
    throw new ProductImageServiceError(
      "INVALID_IMAGE",
      "O texto alternativo deve ter no máximo 180 caracteres."
    );
  }

  const image = await prisma.productImage.findFirst({
    where: {
      id: imageId,
      productId
    }
  });

  if (!image) {
    throw new ProductImageServiceError(
      "NOT_FOUND",
      "Imagem não encontrada para este produto."
    );
  }

  return prisma.productImage.update({
    where: { id: imageId },
    data: {
      altText: altText?.trim() || null
    }
  });
}

// Reordena todas as imagens de um produto.
// A lista deve conter todos os IDs, sem repetições.
export async function reorderProductImages(
  productId: string,
  imageIds: string[]
) {
  if (new Set(imageIds).size !== imageIds.length) {
    throw new ProductImageServiceError(
      "INVALID_IMAGE",
      "A lista contém imagens repetidas."
    );
  }

  try {
    return await prisma.$transaction(
      async (transaction) => {
        const product = await transaction.product.findUnique({
          where: { id: productId },
          select: { id: true }
        });

        if (!product) {
          throw new ProductImageServiceError(
            "NOT_FOUND",
            "Produto não encontrado."
          );
        }

        const images = await transaction.productImage.findMany({
          where: { productId },
          select: { id: true }
        });

        if (
          images.length !== imageIds.length ||
          !imageIds.every((id) =>
            images.some((image) => image.id === id)
          )
        ) {
          throw new ProductImageServiceError(
            "INVALID_IMAGE",
            "Informe todos os IDs das imagens deste produto, sem omissões."
          );
        }

        for (const [position, imageId] of imageIds.entries()) {
          await transaction.productImage.update({
            where: { id: imageId },
            data: { position }
          });
        }

        return transaction.productImage.findMany({
          where: { productId },
          orderBy: { position: "asc" }
        });
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable
      }
    );
  } catch (error) {
    if (error instanceof ProductImageServiceError) {
      throw error;
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    ) {
      throw new ProductImageServiceError(
        "CONFLICT",
        "As imagens foram alteradas simultaneamente. Tente novamente."
      );
    }

    throw error;
  }
}

// Exclui uma imagem e seu arquivo físico.
export async function deleteProductImage(
  productId: string,
  imageId: string
) {
  const image = await prisma.productImage.findFirst({
    where: {
      id: imageId,
      productId
    }
  });

  if (!image) {
    throw new ProductImageServiceError(
      "NOT_FOUND",
      "Imagem não encontrada para este produto."
    );
  }

  // Primeiro remove o arquivo físico.
  // Se houver falha, o registro permanece disponível para nova tentativa.
  try {
    await deleteStoredProductImage(image.filePath);
  } catch (error) {
    handleStorageError(error);
  }

  // A remoção é idempotente no armazenamento:
  // se o arquivo já não existir, a próxima tentativa poderá continuar.
  try {
    await prisma.productImage.delete({
      where: { id: imageId }
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      throw new ProductImageServiceError(
        "NOT_FOUND",
        "A imagem já foi removida ou não existe mais."
      );
    }

    // Se o banco falhar, o registro permanece para permitir nova tentativa.
    console.error(
      `[ProductImageService] Arquivo removido, mas o registro ${imageId} não pôde ser excluído do banco.`,
      error
    );

    throw error;
  }

  return image;
}
