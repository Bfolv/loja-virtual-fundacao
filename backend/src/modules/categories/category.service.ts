
import { Prisma } from "../../generated/prisma/client.ts";
import { prisma } from "../../database/prisma.js";

import type {
  CreateCategoryInput,
  UpdateCategoryInput
} from "./category.schemas.js";

export class CategoryServiceError extends Error {
  constructor(
    public readonly code: "NOT_FOUND" | "CONFLICT",
    message: string
  ) {
    super(message);
    this.name = "CategoryServiceError";
  }
}

function generateSlug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function handlePrismaError(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError
  ) {
    if (error.code === "P2002") {
      throw new CategoryServiceError(
        "CONFLICT",
        "Já existe uma categoria com esse slug."
      );
    }

    if (error.code === "P2025") {
      throw new CategoryServiceError(
        "NOT_FOUND",
        "Categoria não encontrada."
      );
    }

    if (error.code === "P2003") {
      throw new CategoryServiceError(
        "CONFLICT",
        "Não é possível excluir esta categoria porque existem produtos vinculados a ela."
      );
    }
  }

  throw error;
}

export class CategoryService {
  // Lista somente categorias ativas para visitantes.
  async listPublic() {
    return prisma.category.findMany({
      where: {
        isActive: true
      },
      orderBy: [
        { position: "asc" },
        { name: "asc" }
      ]
    });
  }

  // Busca somente categorias ativas pelo ID.
  async findPublicById(id: string) {
    const category = await prisma.category.findFirst({
      where: {
        id,
        isActive: true
      }
    });

    if (!category) {
      throw new CategoryServiceError(
        "NOT_FOUND",
        "Categoria não encontrada."
      );
    }

    return category;
  }

  // Lista todas as categorias para o painel administrativo.
  async listAdmin() {
    return prisma.category.findMany({
      orderBy: [
        { position: "asc" },
        { name: "asc" }
      ]
    });
  }

  // Busca qualquer categoria pelo ID para o painel administrativo.
  async findAdminById(id: string) {
    const category = await prisma.category.findUnique({
      where: { id }
    });

    if (!category) {
      throw new CategoryServiceError(
        "NOT_FOUND",
        "Categoria não encontrada."
      );
    }

    return category;
  }

  // Cria uma categoria.
  async create(data: CreateCategoryInput) {
    const slug = data.slug ?? generateSlug(data.name);

    if (!slug) {
      throw new CategoryServiceError(
        "CONFLICT",
        "Não foi possível gerar um slug válido para essa categoria."
      );
    }

    try {
      return await prisma.category.create({
        data: {
          name: data.name,
          slug,
          position: data.position
        }
      });
    } catch (error) {
      handlePrismaError(error);
    }
  }

  // Atualiza uma categoria.
  async update(id: string, data: UpdateCategoryInput) {
    try {
      return await prisma.category.update({
        where: { id },
        data
      });
    } catch (error) {
      handlePrismaError(error);
    }
  }

  // Exclui uma categoria somente quando não existem produtos vinculados.
  async delete(id: string) {
    try {
      return await prisma.category.delete({
        where: { id }
      });
    } catch (error) {
      handlePrismaError(error);
    }
  }
}

export const categoryService = new CategoryService();
