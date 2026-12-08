import Fastify, { type FastifyInstance } from "fastify";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import multipart from "@fastify/multipart";
import path from "node:path";
import fastifyStatic from "@fastify/static";
import cookie from "@fastify/cookie";
import { productImageAccessRoutes } from "./modules/products/product-image-access.routes.js";

import { prisma } from "./database/prisma.js";

import { loadCurrentUser } from "./modules/auth/auth.middleware.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { categoryRoutes } from "./modules/categories/category.routes.js";
import { productRoutes } from "./modules/products/product.routes.js";
import { productImageRoutes } from "./modules/products/product-image.routes.js";
import { storeSettingsRoutes } from "./modules/store-settings/store-settings.routes.js";

export async function buildApp(): Promise<FastifyInstance> {
  const isProduction = process.env.NODE_ENV === "production";

  // Em produção, a origem pública deve ser configurada explicitamente.
  const configuredOrigin =
    process.env.APP_ORIGIN ??
    (isProduction ? undefined : "http://localhost:3000");

  if (!configuredOrigin) {
    throw new Error("APP_ORIGIN precisa ser definida em produção.");
  }

  let allowedOrigin: string;

  try {
    const parsedOrigin = new URL(configuredOrigin);

    if (parsedOrigin.origin !== configuredOrigin) {
      throw new Error("APP_ORIGIN deve conter somente a origem.");
    }

    if (isProduction && parsedOrigin.protocol !== "https:") {
      throw new Error("APP_ORIGIN precisa utilizar HTTPS em produção.");
    }

    allowedOrigin = parsedOrigin.origin;
  } catch (error) {
    throw new Error(
      "APP_ORIGIN inválida. Informe uma origem completa, como https://minhaloja.com.br.",
      { cause: error }
    );
  }

  const app = Fastify({
    logger: {
      level: isProduction ? "info" : "debug",
      redact: [
        "req.headers.authorization",
        "req.headers.cookie",
        "res.headers.set-cookie"
      ]
    },
    trustProxy: isProduction
  });

  // Conecta ao PostgreSQL quando a aplicação estiver pronta.
  app.addHook("onReady", async () => {
    await prisma.$connect();
    app.log.info("Conexão com PostgreSQL estabelecida.");
  });

  // Encerra a conexão com o PostgreSQL ao fechar a aplicação.
  app.addHook("onClose", async () => {
    await prisma.$disconnect();
    app.log.info("Conexão com PostgreSQL encerrada.");
  });

  // Mantém CSP ativa: scripts e folhas de estilo vêm da própria origem.
  // A exceção de estilo inline é restrita a atributos style existentes; não libera scripts.
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        styleSrcAttr: ["'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "blob:"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'self'"]
      }
    }
  });

  // Limite geral de requisições.
  await app.register(rateLimit, {
    max: 100,
    timeWindow: "1 minute"
  });

  // Registra o suporte a cookies.
  await app.register(cookie);

  // Suporte a upload de imagens.
  await app.register(multipart, {
    limits: {
      files: 1,
      fileSize: 5 * 1024 * 1024,
      fields: 1,
      parts: 2
    }
  });

  // Proteção CSRF por validação estrita da origem.
  const unsafeMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);

  app.addHook("onRequest", async (request, reply) => {
    if (!unsafeMethods.has(request.method)) return;

    const requestOrigin = request.headers.origin;
    if (!requestOrigin) {
      return reply.code(403).send({
        error: "CSRF_ORIGIN_MISSING",
        message: "A origem da requisição não foi informada."
      });
    }

    let normalizedOrigin: string;
    try {
      normalizedOrigin = new URL(requestOrigin).origin;
    } catch {
      return reply.code(403).send({
        error: "CSRF_ORIGIN_INVALID",
        message: "A origem da requisição é inválida."
      });
    }

    if (normalizedOrigin !== allowedOrigin) {
      return reply.code(403).send({
        error: "CSRF_ORIGIN_FORBIDDEN",
        message: "A origem da requisição não é autorizada."
      });
    }
  });

  // Identifica o usuário autenticado em cada requisição.
  app.addHook("preHandler", loadCurrentUser);

  await app.register(authRoutes);

  // Arquivos públicos do frontend.
  await app.register(fastifyStatic, {
    root: path.resolve(process.cwd(), "frontend/public"),
    prefix: "/"
  });

  await app.register(categoryRoutes);
  await app.register(productRoutes);
  await app.register(productImageRoutes);
  await app.register(productImageAccessRoutes);
  await app.register(storeSettingsRoutes);

  app.get("/api/health", async () => ({
    status: "ok",
    service: "loja-virtual-api",
    timestamp: new Date().toISOString()
  }));

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith("/api/")) {
      return reply.code(404).send({
        error: "NOT_FOUND",
        message: "Rota da API não encontrada."
      });
    }

    return reply.code(404).type("text/plain").send("Página não encontrada.");
  });

  return app;
}
