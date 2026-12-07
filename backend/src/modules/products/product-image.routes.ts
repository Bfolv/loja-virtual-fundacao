
import type { FastifyInstance } from "fastify";
import "@fastify/multipart";

import {
  productImageIdSchema,
  productImageProductIdSchema,
  updateProductImageSchema,
  reorderProductImagesSchema
} from "./product-image.schemas.js";

import {
  ProductImageServiceError,
  listProductImages,
  addProductImage,
  updateProductImageAltText,
  reorderProductImages,
  deleteProductImage
} from "./product-image.service.js";

import { requireRole } from "../auth/auth.middleware.js";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

export async function productImageRoutes(app: FastifyInstance) {
  // Lista imagens de um produto.
  // OWNER e MANAGER.
  app.get<{ Params: { productId: string } }>(
    "/api/admin/products/:productId/images",
    {
      preHandler: [requireRole("OWNER", "MANAGER")]
    },
    async (request, reply) => {
      const params = productImageProductIdSchema.safeParse(
        request.params
      );

      if (!params.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "ID do produto inválido."
        });
      }

      try {
        const images = await listProductImages(
          params.data.productId
        );

        return reply.code(200).send(images);
      } catch (error) {
        return handleImageRouteError(error, reply);
      }
    }
  );

  // Envia uma imagem para o produto.
  // OWNER e MANAGER.
  app.post<{ Params: { productId: string } }>(
    "/api/products/:productId/images",
    {
      preHandler: [requireRole("OWNER", "MANAGER")]
    },
    async (request, reply) => {
      const params = productImageProductIdSchema.safeParse(
        request.params
      );

      if (!params.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "ID do produto inválido."
        });
      }

      try {
        const file = await request.file();

        if (!file) {
          return reply.code(400).send({
            error: "FILE_REQUIRED",
            message: "Envie um arquivo de imagem."
          });
        }

        if (file.file.truncated) {
          return reply.code(413).send({
            error: "FILE_TOO_LARGE",
            message: "A imagem ultrapassa o limite de 5 MB."
          });
        }

        const buffer = await file.toBuffer();

        if (buffer.length > MAX_FILE_SIZE) {
          return reply.code(413).send({
            error: "FILE_TOO_LARGE",
            message: "A imagem ultrapassa o limite de 5 MB."
          });
        }

        const altText =
          typeof file.fields.altText === "object" &&
          file.fields.altText !== null &&
          "value" in file.fields.altText
            ? String(file.fields.altText.value)
            : undefined;

        const image = await addProductImage(
          params.data.productId,
          buffer,
          altText
        );

        return reply.code(201).send(image);
      } catch (error) {
        return handleImageRouteError(error, reply);
      }
    }
  );

  // Atualiza o texto alternativo de uma imagem.
  // OWNER e MANAGER.
  app.patch<{
    Params: {
      productId: string;
      id: string;
    };
  }>(
    "/api/products/:productId/images/:id",
    {
      preHandler: [requireRole("OWNER", "MANAGER")]
    },
    async (request, reply) => {
      const params = productImageProductIdSchema
        .merge(productImageIdSchema)
        .safeParse(request.params);

      if (!params.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "ID do produto ou da imagem inválido."
        });
      }

      const body = updateProductImageSchema.safeParse(
        request.body
      );

      if (!body.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Dados inválidos para atualização."
        });
      }

      try {
        const image = await updateProductImageAltText(
          params.data.productId,
          params.data.id,
          body.data.altText ?? null
        );

        return reply.code(200).send(image);
      } catch (error) {
        return handleImageRouteError(error, reply);
      }
    }
  );

  // Reordena as imagens do produto.
  // OWNER e MANAGER.
  app.patch<{ Params: { productId: string } }>(
    "/api/products/:productId/images/reorder",
    {
      preHandler: [requireRole("OWNER", "MANAGER")]
    },
    async (request, reply) => {
      const params = productImageProductIdSchema.safeParse(
        request.params
      );

      if (!params.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "ID do produto inválido."
        });
      }

      const body = reorderProductImagesSchema.safeParse(
        request.body
      );

      if (!body.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Lista de imagens inválida."
        });
      }

      try {
        const images = await reorderProductImages(
          params.data.productId,
          body.data.imageIds
        );

        return reply.code(200).send(images);
      } catch (error) {
        return handleImageRouteError(error, reply);
      }
    }
  );

  // Exclui uma imagem.
  // OWNER e MANAGER.
  app.delete<{
    Params: {
      productId: string;
      id: string;
    };
  }>(
    "/api/products/:productId/images/:id",
    {
      preHandler: [requireRole("OWNER", "MANAGER")]
    },
    async (request, reply) => {
      const params = productImageProductIdSchema
        .merge(productImageIdSchema)
        .safeParse(request.params);

      if (!params.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "ID do produto ou da imagem inválido."
        });
      }

      try {
        await deleteProductImage(
          params.data.productId,
          params.data.id
        );

        return reply.code(204).send();
      } catch (error) {
        return handleImageRouteError(error, reply);
      }
    }
  );
}

function handleImageRouteError(error: unknown, reply: any) {
  if (error instanceof ProductImageServiceError) {
    switch (error.code) {
      case "NOT_FOUND":
        return reply.code(404).send({
          error: "NOT_FOUND",
          message: error.message
        });

      case "LIMIT_REACHED":
        return reply.code(409).send({
          error: "LIMIT_REACHED",
          message: error.message
        });

      case "CONFLICT":
        return reply.code(409).send({
          error: "CONFLICT",
          message: error.message
        });

      case "INVALID_IMAGE":
        return reply.code(400).send({
          error: "INVALID_IMAGE",
          message: error.message
        });

      case "FILE_TOO_LARGE":
        return reply.code(413).send({
          error: "FILE_TOO_LARGE",
          message: error.message
        });

      case "STORAGE_ERROR":
        return reply.code(500).send({
          error: "STORAGE_ERROR",
          message: error.message
        });
    }
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "FST_REQ_FILE_TOO_LARGE"
  ) {
    return reply.code(413).send({
      error: "FILE_TOO_LARGE",
      message: "A imagem ultrapassa o limite de 5 MB."
    });
  }

  requestErrorLog(error);

  return reply.code(500).send({
    error: "INTERNAL_SERVER_ERROR",
    message: "Ocorreu um erro interno ao processar a imagem."
  });
}

function requestErrorLog(error: unknown) {
  console.error("Erro nas rotas de imagens:", error);
}
