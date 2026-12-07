
import { Prisma } from "../../generated/prisma/client.ts";
import { prisma } from "../../database/prisma.js";
import { deleteProductImageDirectory } from "./product-image-storage.service.js";

import type {
  CreateProductInput,
  UpdateProductInput
} from "./product.schemas.js";

export class ProductServiceError extends Error {
  constructor(
    public readonly code:
      | "NOT_FOUND"
      | "CONFLICT"
      | "CATEGORY_NOT_FOUND",
    message: string
  ) {
    super(message);
    this.name = "ProductServiceError";
  }
}

// Gera um slug a partir do nome do produto.
function generateSlug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Trata erros conhecidos do Prisma.
function handlePrismaError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      throw new ProductServiceError(
        "CONFLICT",
        "Já existe um produto com esse slug ou SKU."
      );
    }

    if (error.code === "P2025") {
      throw new ProductServiceError(
        "NOT_FOUND",
        "Produto não encontrado."
      );
    }

    if (error.code === "P2003") {
      throw new ProductServiceError(
        "CATEGORY_NOT_FOUND",
        "A categoria informada não existe."
      );
    }
  }

  throw error;
}

export class ProductService {
  // Lista produtos ativos vinculados a categorias ativas.
  async listPublic() {
    return prisma.product.findMany({
      where: {
        status: "ACTIVE",
        category: {
          isActive: true
        }
      },
      include: {
        category: true,
        images: {
          orderBy: {
            position: "asc"
          }
        }
      },
      orderBy: {
        createdAt: "desc"
      }
    });
  }

  // Busca produtos ativos somente quando sua categoria também está ativa.
  async findPublicById(id: string) {
    const product = await prisma.product.findFirst({
      where: {
        id,
        status: "ACTIVE",
        category: {
          isActive: true
        }
      },
      include: {
        category: true,
        images: {
          orderBy: {
            position: "asc"
          }
        }
      }
    });

    if (!product) {
      throw new ProductServiceError(
        "NOT_FOUND",
        "Produto não encontrado."
      );
    }

    return product;
  }

  // Lista todos os produtos para o painel administrativo.
  async listAdmin() {
    return prisma.product.findMany({
      include: {
        category: true,
        images: {
          orderBy: {
            position: "asc"
          }
        }
      },
      orderBy: {
        createdAt: "desc"
      }
    });
  }

  // Busca qualquer produto pelo ID para o painel administrativo.
  async findAdminById(id: string) {
    const product = await prisma.product.findUnique({
      where: { id },
      include: {
        category: true,
        images: {
          orderBy: {
            position: "asc"
          }
        }
      }
    });

    if (!product) {
      throw new ProductServiceError(
        "NOT_FOUND",
        "Produto não encontrado."
      );
    }

    return product;
  }

  // Cadastra um produto.
  async create(data: CreateProductInput) {
    const slug = data.slug ?? generateSlug(data.name);

    if (!slug) {
      throw new ProductServiceError(
        "CONFLICT",
        "Não foi possível gerar um slug válido para esse produto."
      );
    }

    try {
      return await prisma.product.create({
        data: {
          name: data.name,
          slug,
          description: data.description,
          sku: data.sku,
          categoryId: data.categoryId,
          priceCents: data.priceCents,
          compareAtCents: data.compareAtCents,
          stockQuantity: data.stockQuantity,
          condition: data.condition,
          status: data.status
        },
        include: {
          category: true,
          images: true
        }
      });
    } catch (error) {
      handlePrismaError(error);
    }
  }

  // Atualiza parcialmente um produto.
  async update(id: string, data: UpdateProductInput) {
    try {
      return await prisma.product.update({
        where: { id },
        data,
        include: {
          category: true,
          images: true
        }
      });
    } catch (error) {
      handlePrismaError(error);
    }
  }

  // Exclui um produto e tenta remover seus arquivos físicos.
  async delete(id: string) {
    try {
      // Primeiro exclui o produto do banco.
      // As imagens relacionadas são removidas pela exclusão em cascata.
      const deletedProduct = await prisma.product.delete({
        where: { id }
      });

      // Depois remove a pasta física de imagens do produto.
      // Uma falha na limpeza não desfaz a exclusão já realizada no banco.
      try {
        await deleteProductImageDirectory(id);
      } catch (error) {
        console.error(
          `[ProductService] Produto ${id} excluído do banco, mas houve falha ao remover sua pasta de imagens:`,
          error
        );
      }

      return deletedProduct;
    } catch (error) {
      handlePrismaError(error);
    }
  }
}

export const productService = new ProductService();
