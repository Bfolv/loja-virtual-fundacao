
import type { FastifyInstance } from "fastify";

import { loginSchema } from "./auth.schemas.js";

import {
  verifyCredentials,
  createSession,
  deleteSession
} from "./auth.service.js";

import { requireAuth } from "./auth.middleware.js";

const COOKIE_NAME = "session";

export async function authRoutes(app: FastifyInstance) {
  // Login: limita tentativas para dificultar ataques de força bruta.
  app.post(
    "/api/auth/login",
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: "15 minutes"
        }
      }
    },
    async (request, reply) => {
      const body = loginSchema.safeParse(request.body);

      if (!body.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Os dados de login são inválidos.",
          details: body.error.issues
        });
      }

      const user = await verifyCredentials(
        body.data.email,
        body.data.password
      );

      if (!user) {
        return reply.code(401).send({
          error: "INVALID_CREDENTIALS",
          message: "E-mail ou senha incorretos."
        });
      }

      const session = await createSession(user.id);

      reply.setCookie(COOKIE_NAME, session.token, {
        path: "/",
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        expires: session.expiresAt
      });

      return reply.code(200).send({
        message: "Login realizado com sucesso.",
        user
      });
    }
  );

  // Logout: encerra a sessão atual.
  app.post("/api/auth/logout", async (request, reply) => {
    const token = request.cookies?.[COOKIE_NAME];

    if (token) {
      await deleteSession(token);
    }

    reply.clearCookie(COOKIE_NAME, {
      path: "/",
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax"
    });

    return reply.code(200).send({
      message: "Logout realizado com sucesso."
    });
  });

  // Identifica o usuário da sessão atual.
  app.get(
    "/api/auth/me",
    {
      preHandler: requireAuth
    },
    async (request, reply) => {
      return reply.code(200).send({
        user: request.currentUser
      });
    }
  );
}
