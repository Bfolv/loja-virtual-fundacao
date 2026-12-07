
import type { FastifyReply, FastifyRequest } from "fastify";

import { getSessionUser } from "./auth.service.js";

export type AuthenticatedUser = {
  id: string;
  name: string;
  email: string;
  role: "OWNER" | "MANAGER" | "STAFF";
};

declare module "fastify" {
  interface FastifyRequest {
    currentUser: AuthenticatedUser | null;
  }
}

// Inicializa o usuário autenticado em cada requisição.
export async function loadCurrentUser(
  request: FastifyRequest
): Promise<void> {
  request.currentUser = null;

  const token = request.cookies?.session;

  if (!token) {
    return;
  }

  request.currentUser = await getSessionUser(token);
}

// Exige autenticação para acessar uma rota.
export async function requireAuth(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  if (!request.currentUser) {
    await reply.code(401).send({
      error: "UNAUTHORIZED",
      message: "É necessário fazer login para acessar este recurso."
    });
  }
}

// Exige um perfil específico.
export function requireRole(...allowedRoles: AuthenticatedUser["role"][]) {
  return async function (
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    if (!request.currentUser) {
      await reply.code(401).send({
        error: "UNAUTHORIZED",
        message: "É necessário fazer login para acessar este recurso."
      });

      return;
    }

    if (!allowedRoles.includes(request.currentUser.role)) {
      await reply.code(403).send({
        error: "FORBIDDEN",
        message: "Você não tem permissão para realizar esta operação."
      });
    }
  };
}
