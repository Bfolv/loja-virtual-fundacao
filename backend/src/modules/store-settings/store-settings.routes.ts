import type { FastifyPluginAsync } from "fastify";
import { requireRole } from "../auth/auth.middleware.js";
import { updateStoreSettingsSchema } from "./store-settings.schemas.js";
import {
  StoreSettingsService,
  StoreSettingsServiceError
} from "./store-settings.service.js";

export const storeSettingsRoutes: FastifyPluginAsync = async app => {
  // O número é público porque a vitrine precisa montar o link de contato.
  // Nenhuma outra configuração interna da loja é exposta por esta rota.
  app.get("/api/store-settings", async (_request, reply) => {
    try {
      return await StoreSettingsService.get();
    } catch (error) {
      app.log.error(error);
      return reply.code(500).send({
        error: "STORE_SETTINGS_READ_FAILED",
        message: "Não foi possível carregar as configurações de contato."
      });
    }
  });

  app.get(
    "/api/admin/store-settings",
    { preHandler: requireRole("OWNER", "MANAGER") },
    async (_request, reply) => {
      try {
        return await StoreSettingsService.get();
      } catch (error) {
        app.log.error(error);
        return reply.code(500).send({
          error: "STORE_SETTINGS_READ_FAILED",
          message: "Não foi possível carregar as configurações da loja."
        });
      }
    }
  );

  app.put(
    "/api/admin/store-settings",
    { preHandler: requireRole("OWNER", "MANAGER") },
    async (request, reply) => {
      const parsed = updateStoreSettingsSchema.safeParse(request.body);

      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Os dados informados são inválidos.",
          details: parsed.error.flatten()
        });
      }

      try {
        return await StoreSettingsService.update(parsed.data);
      } catch (error) {
        if (error instanceof StoreSettingsServiceError) {
          return reply.code(400).send({
            error: error.code,
            message: error.message
          });
        }

        app.log.error(error);
        return reply.code(500).send({
          error: "STORE_SETTINGS_UPDATE_FAILED",
          message: "Não foi possível salvar as configurações da loja."
        });
      }
    }
  );
};
