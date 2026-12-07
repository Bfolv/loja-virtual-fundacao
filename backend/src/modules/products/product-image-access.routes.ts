
import type { FastifyInstance } from "fastify";
import path from "node:path";
import { readFile } from "node:fs/promises";

import { prisma } from "../../database/prisma.js";

const STORAGE_ROOT = path.resolve(
  process.env.STORAGE_DIR ?? path.join(process.cwd(), "storage")
);

// Valida UUIDs no formato hexadecimal padrão.
// Não restringe versão ou variante do UUID.
const UUID_REGEX =
  "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

const IMAGE_PATH_REGEX = new RegExp(
  `^products/(${UUID_REGEX})/(${UUID_REGEX})\\.webp$`,
  "i"
);

export async function productImageAccessRoutes(
  app: FastifyInstance
) {
  app.get<{
    Params: {
      productId: string;
      fileName: string;
    };
  }>(
    "/uploads/products/:productId/:fileName",
    async (request, reply) => {
      const { productId, fileName } = request.params;

      const imagePath = `products/${productId}/${fileName}`;

      // Valida a estrutura do caminho antes de consultar o banco.
      if (!IMAGE_PATH_REGEX.test(imagePath)) {
        return reply.code(400).send({
          error: "INVALID_IMAGE_PATH",
          message: "Caminho da imagem inválido."
        });
      }

      // A imagem precisa estar registrada e vinculada ao produto.
      const image = await prisma.productImage.findFirst({
        where: {
          productId,
          filePath: imagePath
        },
        select: {
          filePath: true,
          product: {
            select: {
              status: true,
              category: {
                select: {
                  isActive: true
                }
              }
            }
          }
        }
      });

      if (!image) {
        return reply.code(404).send({
          error: "NOT_FOUND",
          message: "Imagem não encontrada."
        });
      }

      // Imagens só são públicas quando o produto e sua categoria
      // estão ativos.
      const isPublic =
        image.product.status === "ACTIVE" &&
        image.product.category?.isActive === true;

      // Produtos não públicos exigem autenticação OWNER ou MANAGER.
      if (!isPublic) {
        const userRole = request.currentUser?.role;

        if (userRole !== "OWNER" && userRole !== "MANAGER") {
          return reply.code(403).send({
            error: "FORBIDDEN",
            message: "Você não tem permissão para acessar esta imagem."
          });
        }
      }

      // Resolve o caminho absoluto e impede saída do diretório permitido.
      const absolutePath = path.resolve(
        STORAGE_ROOT,
        ...image.filePath.split("/")
      );

      const expectedRoot =
        path.resolve(STORAGE_ROOT, "products") + path.sep;

      if (!absolutePath.startsWith(expectedRoot)) {
        return reply.code(400).send({
          error: "INVALID_IMAGE_PATH",
          message: "Caminho da imagem inválido."
        });
      }

      try {
        const imageBuffer = await readFile(absolutePath);

        return reply
          .type("image/webp")
          .header(
            "Cache-Control",
            isPublic ? "public, max-age=3600" : "private, no-store"
          )
          .send(imageBuffer);
      } catch (error) {
        if (
          typeof error === "object" &&
          error !== null &&
          "code" in error &&
          error.code === "ENOENT"
        ) {
          return reply.code(404).send({
            error: "NOT_FOUND",
            message: "Arquivo da imagem não encontrado."
          });
        }

        request.log.error(error);

        return reply.code(500).send({
          error: "STORAGE_ERROR",
          message: "Não foi possível carregar a imagem."
        });
      }
    }
  );
}
