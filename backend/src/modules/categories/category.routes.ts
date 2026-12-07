
import type { FastifyInstance } from "fastify";

import {
  categoryIdSchema,
  createCategorySchema,
  updateCategorySchema
} from "./category.schemas.js";

import {
  CategoryServiceError,
  categoryService
} from "./category.service.js";

import { requireRole } from "../auth/auth.middleware.js";

export async function categoryRoutes(app: FastifyInstance) {
  // Lista somente categorias ativas para visitantes.
  app.get("/api/categories", async (_request, reply) => {
    const categories = await categoryService.listPublic();

    return reply.code(200).send(categories);
  });

  // Busca somente categorias ativas pelo ID.
  app.get<{ Params: { id: string } }>(
    "/api/categories/:id",
    async (request, reply) => {
      const params = categoryIdSchema.safeParse(request.params);

      if (!params.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "ID da categoria inválido."
        });
      }

      try {
        const category = await categoryService.findPublicById(
          params.data.id
        );

        return reply.code(200).send(category);
      } catch (error) {
        return handleRouteError(error, reply);
      }
    }
  );

  // Lista todas as categorias no painel administrativo.
  app.get(
    "/api/admin/categories",
    {
      preHandler: requireRole("OWNER", "MANAGER")
    },
    async (_request, reply) => {
      const categories = await categoryService.listAdmin();

      return reply.code(200).send(categories);
    }
  );

  // Busca qualquer categoria pelo ID no painel administrativo.
  app.get<{ Params: { id: string } }>(
    "/api/admin/categories/:id",
    {
      preHandler: requireRole("OWNER", "MANAGER")
    },
    async (request, reply) => {
      const params = categoryIdSchema.safeParse(request.params);

      if (!params.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "ID da categoria inválido."
        });
      }

      try {
        const category = await categoryService.findAdminById(
          params.data.id
        );

        return reply.code(200).send(category);
      } catch (error) {
        return handleRouteError(error, reply);
      }
    }
  );

  // Cria uma categoria (OWNER ou MANAGER).
  app.post(
    "/api/categories",
    {
      preHandler: requireRole("OWNER", "MANAGER")
    },
    async (request, reply) => {
      const body = createCategorySchema.safeParse(request.body);

      if (!body.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Os dados informados são inválidos.",
          details: body.error.issues
        });
      }

      try {
        const category = await categoryService.create(body.data);

        return reply.code(201).send(category);
      } catch (error) {
        return handleRouteError(error, reply);
      }
    }
  );

  // Atualiza uma categoria (OWNER ou MANAGER).
  app.patch<{ Params: { id: string } }>(
    "/api/categories/:id",
    {
      preHandler: requireRole("OWNER", "MANAGER")
    },
    async (request, reply) => {
      const params = categoryIdSchema.safeParse(request.params);

      if (!params.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "ID da categoria inválido."
        });
      }

      const body = updateCategorySchema.safeParse(request.body);

      if (!body.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Os dados informados são inválidos.",
          details: body.error.issues
        });
      }

      try {
        const category = await categoryService.update(
          params.data.id,
          body.data
        );

        return reply.code(200).send(category);
      } catch (error) {
        return handleRouteError(error, reply);
      }
    }
  );

  // Exclui uma categoria (somente OWNER).
  app.delete<{ Params: { id: string } }>(
    "/api/categories/:id",
    {
      preHandler: requireRole("OWNER")
    },
    async (request, reply) => {
      const params = categoryIdSchema.safeParse(request.params);

      if (!params.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "ID da categoria inválido."
        });
      }

      try {
        await categoryService.delete(params.data.id);

        return reply.code(204).send();
      } catch (error) {
        return handleRouteError(error, reply);
      }
    }
  );
}

// Converte erros conhecidos do serviço em respostas HTTP.
function handleRouteError(error: unknown, reply: any) {
  if (error instanceof CategoryServiceError) {
    if (error.code === "NOT_FOUND") {
      return reply.code(404).send({
        error: error.code,
        message: error.message
      });
    }

    if (error.code === "CONFLICT") {
      return reply.code(409).send({
        error: error.code,
        message: error.message
      });
    }
  }

  throw error;
}
