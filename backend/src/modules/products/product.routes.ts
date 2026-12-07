
import type { FastifyInstance } from "fastify";

import {
  productIdSchema,
  createProductSchema,
  updateProductSchema
} from "./product.schemas.js";

import {
  ProductServiceError,
  productService
} from "./product.service.js";

import { requireRole } from "../auth/auth.middleware.js";

export async function productRoutes(app: FastifyInstance) {
  // Lista somente produtos ativos (público).
  app.get("/api/products", async (_request, reply) => {
    const products = await productService.listPublic();

    return reply.code(200).send(products);
  });

  // Busca somente produtos ativos pelo ID (público).
  app.get<{ Params: { id: string } }>(
    "/api/products/:id",
    async (request, reply) => {
      const params = productIdSchema.safeParse(request.params);

      if (!params.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "ID do produto inválido."
        });
      }

      try {
        const product = await productService.findPublicById(
          params.data.id
        );

        return reply.code(200).send(product);
      } catch (error) {
        return handleRouteError(error, reply);
      }
    }
  );

  // Lista todos os produtos para OWNER e MANAGER.
  app.get(
    "/api/admin/products",
    {
      preHandler: requireRole("OWNER", "MANAGER")
    },
    async (_request, reply) => {
      const products = await productService.listAdmin();

      return reply.code(200).send(products);
    }
  );

  // Busca qualquer produto pelo ID para OWNER e MANAGER.
  app.get<{ Params: { id: string } }>(
    "/api/admin/products/:id",
    {
      preHandler: requireRole("OWNER", "MANAGER")
    },
    async (request, reply) => {
      const params = productIdSchema.safeParse(request.params);

      if (!params.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "ID do produto inválido."
        });
      }

      try {
        const product = await productService.findAdminById(
          params.data.id
        );

        return reply.code(200).send(product);
      } catch (error) {
        return handleRouteError(error, reply);
      }
    }
  );

  // Cria um produto (OWNER ou MANAGER).
  app.post(
    "/api/products",
    {
      preHandler: requireRole("OWNER", "MANAGER")
    },
    async (request, reply) => {
      const body = createProductSchema.safeParse(request.body);

      if (!body.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Os dados informados são inválidos.",
          details: body.error.issues
        });
      }

      try {
        const product = await productService.create(body.data);

        return reply.code(201).send(product);
      } catch (error) {
        return handleRouteError(error, reply);
      }
    }
  );

  // Atualiza parcialmente um produto (OWNER ou MANAGER).
  app.patch<{ Params: { id: string } }>(
    "/api/products/:id",
    {
      preHandler: requireRole("OWNER", "MANAGER")
    },
    async (request, reply) => {
      const params = productIdSchema.safeParse(request.params);

      if (!params.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "ID do produto inválido."
        });
      }

      const body = updateProductSchema.safeParse(request.body);

      if (!body.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Os dados informados são inválidos.",
          details: body.error.issues
        });
      }

      try {
        const product = await productService.update(
          params.data.id,
          body.data
        );

        return reply.code(200).send(product);
      } catch (error) {
        return handleRouteError(error, reply);
      }
    }
  );

  // Exclui um produto (somente OWNER).
  app.delete<{ Params: { id: string } }>(
    "/api/products/:id",
    {
      preHandler: requireRole("OWNER")
    },
    async (request, reply) => {
      const params = productIdSchema.safeParse(request.params);

      if (!params.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "ID do produto inválido."
        });
      }

      try {
        await productService.delete(params.data.id);

        return reply.code(204).send();
      } catch (error) {
        return handleRouteError(error, reply);
      }
    }
  );
}

// Converte erros conhecidos do serviço em respostas HTTP.
function handleRouteError(error: unknown, reply: any) {
  if (error instanceof ProductServiceError) {
    if (
      error.code === "NOT_FOUND" ||
      error.code === "CATEGORY_NOT_FOUND"
    ) {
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
