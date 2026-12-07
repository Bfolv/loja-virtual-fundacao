import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const mocks = vi.hoisted(() => ({
  prisma: {
    $connect: vi.fn(),
    $disconnect: vi.fn(),
    productImage: {
      findFirst: vi.fn()
    }
  },

  getSessionUser: vi.fn(),

  listProductImages: vi.fn(),
  addProductImage: vi.fn(),
  updateProductImageAltText: vi.fn(),
  reorderProductImages: vi.fn(),
  deleteProductImage: vi.fn()
}));

vi.mock("../backend/src/database/prisma.js", () => ({
  prisma: mocks.prisma
}));

vi.mock("../backend/src/modules/auth/auth.service.js", () => ({
  getSessionUser: mocks.getSessionUser,
  verifyCredentials: vi.fn(),
  createSession: vi.fn(),
  deleteSession: vi.fn()
}));

vi.mock("../backend/src/modules/products/product-image.service.js", () => ({
  listProductImages: mocks.listProductImages,
  addProductImage: mocks.addProductImage,
  updateProductImageAltText: mocks.updateProductImageAltText,
  reorderProductImages: mocks.reorderProductImages,
  deleteProductImage: mocks.deleteProductImage,

  ProductImageServiceError: class ProductImageServiceError extends Error {
    constructor(
      public readonly code:
        | "NOT_FOUND"
        | "LIMIT_REACHED"
        | "CONFLICT"
        | "INVALID_IMAGE"
        | "FILE_TOO_LARGE"
        | "STORAGE_ERROR",
      message: string
    ) {
      super(message);
      this.name = "ProductImageServiceError";
    }
  }
}));

const PRODUCT_ID = "182f0ab7-11f5-4754-a12a-7909e33b4e25";
const IMAGE_ID = "1b704a21-c825-4eb8-8033-79f29b2c10a2";
const SECOND_IMAGE_ID = "2b704a21-af6f-4da0-8df3-72f3717548e9";
const FILE_NAME = "1635571a-af6f-4da0-8df3-72f3717548e9.webp";
const FILE_PATH = `products/${PRODUCT_ID}/${FILE_NAME}`;

const IMAGE_BYTES = Buffer.from("imagem-webp-de-teste");

const ORIGIN = "http://localhost:3000";

const users = {
  "owner-token": {
    id: "owner-id",
    name: "Owner",
    email: "owner@example.com",
    role: "OWNER" as const
  },
  "manager-token": {
    id: "manager-id",
    name: "Manager",
    email: "manager@example.com",
    role: "MANAGER" as const
  },
  "staff-token": {
    id: "staff-id",
    name: "Staff",
    email: "staff@example.com",
    role: "STAFF" as const
  }
};

let app: Awaited<ReturnType<typeof import("../backend/src/app.ts").buildApp>>;
let temporaryRoot: string;
let storageRoot: string;

const previousEnvironment = {
  storageDir: process.env.STORAGE_DIR,
  appOrigin: process.env.APP_ORIGIN,
  nodeEnv: process.env.NODE_ENV
};

function cookie(token: string) {
  return `session=${token}`;
}

function multipartPayload(options?: {
  file?: Buffer;
  altText?: string;
}) {
  const boundary = "----VitestImageBoundary";

  const parts: Buffer[] = [];

  if (options?.altText !== undefined) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="altText"\r\n\r\n` +
        `${options.altText}\r\n`
      )
    );
  }

  if (options?.file !== undefined) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="file"; filename="teste.png"\r\n` +
        `Content-Type: image/png\r\n\r\n`
      )
    );

    parts.push(options.file);
    parts.push(Buffer.from("\r\n"));
  }

  parts.push(Buffer.from(`--${boundary}--\r\n`));

  return {
    payload: Buffer.concat(parts),
    contentType: `multipart/form-data; boundary=${boundary}`
  };
}

function authenticatedHeaders(token: string) {
  return {
    origin: ORIGIN,
    cookie: cookie(token)
  };
}

describe("ProductImage HTTP Routes", () => {
  beforeAll(async () => {
    temporaryRoot = await mkdtemp(
      path.join(os.tmpdir(), "product-image-http-tests-")
    );

    storageRoot = path.join(temporaryRoot, "storage");

    await mkdir(
      path.join(storageRoot, "products", PRODUCT_ID),
      { recursive: true }
    );

    await writeFile(
      path.join(storageRoot, "products", PRODUCT_ID, FILE_NAME),
      IMAGE_BYTES
    );

    process.env.STORAGE_DIR = storageRoot;
    process.env.APP_ORIGIN = ORIGIN;
    process.env.NODE_ENV = "test";

    const { buildApp } = await import("../backend/src/app.ts");

    app = await buildApp();
    await app.ready();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }

    await rm(temporaryRoot, {
      recursive: true,
      force: true
    });

    if (previousEnvironment.storageDir === undefined) {
      delete process.env.STORAGE_DIR;
    } else {
      process.env.STORAGE_DIR = previousEnvironment.storageDir;
    }

    if (previousEnvironment.appOrigin === undefined) {
      delete process.env.APP_ORIGIN;
    } else {
      process.env.APP_ORIGIN = previousEnvironment.appOrigin;
    }

    if (previousEnvironment.nodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = previousEnvironment.nodeEnv;
    }
  });

  beforeEach(() => {
    vi.clearAllMocks();

    mocks.prisma.$connect.mockResolvedValue(undefined);
    mocks.prisma.$disconnect.mockResolvedValue(undefined);

    mocks.prisma.productImage.findFirst.mockResolvedValue(null);

    mocks.getSessionUser.mockImplementation(async (token: string) => {
      return users[token as keyof typeof users] ?? null;
    });

    mocks.listProductImages.mockResolvedValue([]);
    mocks.addProductImage.mockResolvedValue({
      id: IMAGE_ID,
      productId: PRODUCT_ID,
      filePath: FILE_PATH,
      altText: "Imagem de teste",
      position: 0
    });

    mocks.updateProductImageAltText.mockResolvedValue({
      id: IMAGE_ID,
      productId: PRODUCT_ID,
      altText: "Texto atualizado",
      position: 0
    });

    mocks.reorderProductImages.mockResolvedValue([]);
    mocks.deleteProductImage.mockResolvedValue(undefined);
  });

  describe("Autorização da listagem administrativa", () => {
    it("deve rejeitar usuário não autenticado", async () => {
      const response = await app.inject({
        method: "GET",
        url: `/api/admin/products/${PRODUCT_ID}/images`
      });

      expect(response.statusCode).toBe(401);
      expect(response.json().error).toBe("UNAUTHORIZED");
    });

    it("deve rejeitar perfil STAFF", async () => {
      const response = await app.inject({
        method: "GET",
        url: `/api/admin/products/${PRODUCT_ID}/images`,
        headers: {
          cookie: cookie("staff-token")
        }
      });

      expect(response.statusCode).toBe(403);
      expect(response.json().error).toBe("FORBIDDEN");
    });

    it("deve permitir OWNER", async () => {
      const response = await app.inject({
        method: "GET",
        url: `/api/admin/products/${PRODUCT_ID}/images`,
        headers: {
          cookie: cookie("owner-token")
        }
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual([]);
      expect(mocks.listProductImages).toHaveBeenCalledWith(PRODUCT_ID);
    });

    it("deve permitir MANAGER", async () => {
      const response = await app.inject({
        method: "GET",
        url: `/api/admin/products/${PRODUCT_ID}/images`,
        headers: {
          cookie: cookie("manager-token")
        }
      });

      expect(response.statusCode).toBe(200);
    });

    it("deve rejeitar UUID inválido", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/admin/products/id-invalido/images",
        headers: {
          cookie: cookie("owner-token")
        }
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error).toBe("VALIDATION_ERROR");
      expect(mocks.listProductImages).not.toHaveBeenCalled();
    });
  });

  describe("Proteção CSRF", () => {
    it("deve rejeitar requisição sem Origin", async () => {
      const response = await app.inject({
        method: "POST",
        url: `/api/products/${PRODUCT_ID}/images`,
        headers: {
          cookie: cookie("owner-token")
        }
      });

      expect(response.statusCode).toBe(403);
      expect(response.json().error).toBe("CSRF_ORIGIN_MISSING");
    });

    it("deve rejeitar origem diferente da configurada", async () => {
      const response = await app.inject({
        method: "POST",
        url: `/api/products/${PRODUCT_ID}/images`,
        headers: {
          origin: "https://site-malicioso.example",
          cookie: cookie("owner-token")
        }
      });

      expect(response.statusCode).toBe(403);
      expect(response.json().error).toBe("CSRF_ORIGIN_FORBIDDEN");
    });

    it("deve rejeitar origem inválida", async () => {
      const response = await app.inject({
        method: "POST",
        url: `/api/products/${PRODUCT_ID}/images`,
        headers: {
          origin: "origem-invalida",
          cookie: cookie("owner-token")
        }
      });

      expect(response.statusCode).toBe(403);
      expect(response.json().error).toBe("CSRF_ORIGIN_INVALID");
    });
  });

  describe("Upload de imagens", () => {
    it("deve permitir upload para OWNER", async () => {
      const form = multipartPayload({
        file: Buffer.from("conteudo-de-teste"),
        altText: "Imagem principal"
      });

      const response = await app.inject({
        method: "POST",
        url: `/api/products/${PRODUCT_ID}/images`,
        headers: {
          ...authenticatedHeaders("owner-token"),
          "content-type": form.contentType
        },
        payload: form.payload
      });

      expect(response.statusCode).toBe(201);
      expect(response.json().id).toBe(IMAGE_ID);

      expect(mocks.addProductImage).toHaveBeenCalledWith(
        PRODUCT_ID,
        expect.any(Buffer),
        "Imagem principal"
      );
    });

    it("deve permitir upload para MANAGER", async () => {
      const form = multipartPayload({
        file: Buffer.from("conteudo-de-teste")
      });

      const response = await app.inject({
        method: "POST",
        url: `/api/products/${PRODUCT_ID}/images`,
        headers: {
          ...authenticatedHeaders("manager-token"),
          "content-type": form.contentType
        },
        payload: form.payload
      });

      expect(response.statusCode).toBe(201);
    });

    it("deve rejeitar upload para STAFF", async () => {
      const form = multipartPayload({
        file: Buffer.from("conteudo-de-teste")
      });

      const response = await app.inject({
        method: "POST",
        url: `/api/products/${PRODUCT_ID}/images`,
        headers: {
          ...authenticatedHeaders("staff-token"),
          "content-type": form.contentType
        },
        payload: form.payload
      });

      expect(response.statusCode).toBe(403);
      expect(mocks.addProductImage).not.toHaveBeenCalled();
    });

    it("deve rejeitar upload sem arquivo", async () => {
      const form = multipartPayload({
        altText: "Sem arquivo"
      });

      const response = await app.inject({
        method: "POST",
        url: `/api/products/${PRODUCT_ID}/images`,
        headers: {
          ...authenticatedHeaders("owner-token"),
          "content-type": form.contentType
        },
        payload: form.payload
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error).toBe("FILE_REQUIRED");
    });

    it("deve rejeitar UUID inválido no upload", async () => {
      const form = multipartPayload({
        file: Buffer.from("conteudo-de-teste")
      });

      const response = await app.inject({
        method: "POST",
        url: "/api/products/id-invalido/images",
        headers: {
          ...authenticatedHeaders("owner-token"),
          "content-type": form.contentType
        },
        payload: form.payload
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error).toBe("VALIDATION_ERROR");
      expect(mocks.addProductImage).not.toHaveBeenCalled();
    });
  });

  describe("Atualização de texto alternativo", () => {
    it("deve atualizar altText para OWNER", async () => {
      const response = await app.inject({
        method: "PATCH",
        url: `/api/products/${PRODUCT_ID}/images/${IMAGE_ID}`,
        headers: authenticatedHeaders("owner-token"),
        payload: {
          altText: "Novo texto alternativo"
        }
      });

      expect(response.statusCode).toBe(200);

      expect(mocks.updateProductImageAltText).toHaveBeenCalledWith(
        PRODUCT_ID,
        IMAGE_ID,
        "Novo texto alternativo"
      );
    });

    it("deve rejeitar altText acima de 180 caracteres", async () => {
      const response = await app.inject({
        method: "PATCH",
        url: `/api/products/${PRODUCT_ID}/images/${IMAGE_ID}`,
        headers: authenticatedHeaders("owner-token"),
        payload: {
          altText: "A".repeat(181)
        }
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error).toBe("VALIDATION_ERROR");
      expect(mocks.updateProductImageAltText).not.toHaveBeenCalled();
    });

    it("deve rejeitar atualização por STAFF", async () => {
      const response = await app.inject({
        method: "PATCH",
        url: `/api/products/${PRODUCT_ID}/images/${IMAGE_ID}`,
        headers: authenticatedHeaders("staff-token"),
        payload: {
          altText: "Texto"
        }
      });

      expect(response.statusCode).toBe(403);
      expect(mocks.updateProductImageAltText).not.toHaveBeenCalled();
    });
  });

  describe("Reordenação de imagens", () => {
    it("deve aceitar lista válida de IDs", async () => {
      mocks.reorderProductImages.mockResolvedValue([
        { id: IMAGE_ID, position: 0 },
        { id: SECOND_IMAGE_ID, position: 1 }
      ]);

      const response = await app.inject({
        method: "PATCH",
        url: `/api/products/${PRODUCT_ID}/images/reorder`,
        headers: authenticatedHeaders("owner-token"),
        payload: {
          imageIds: [IMAGE_ID, SECOND_IMAGE_ID]
        }
      });

      expect(response.statusCode).toBe(200);

      expect(mocks.reorderProductImages).toHaveBeenCalledWith(
        PRODUCT_ID,
        [IMAGE_ID, SECOND_IMAGE_ID]
      );
    });

    it("deve rejeitar IDs repetidos", async () => {
      const response = await app.inject({
        method: "PATCH",
        url: `/api/products/${PRODUCT_ID}/images/reorder`,
        headers: authenticatedHeaders("owner-token"),
        payload: {
          imageIds: [IMAGE_ID, IMAGE_ID]
        }
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error).toBe("VALIDATION_ERROR");
      expect(mocks.reorderProductImages).not.toHaveBeenCalled();
    });

    it("deve rejeitar lista vazia", async () => {
      const response = await app.inject({
        method: "PATCH",
        url: `/api/products/${PRODUCT_ID}/images/reorder`,
        headers: authenticatedHeaders("owner-token"),
        payload: {
          imageIds: []
        }
      });

      expect(response.statusCode).toBe(400);
      expect(mocks.reorderProductImages).not.toHaveBeenCalled();
    });
  });

  describe("Exclusão de imagens", () => {
    it("deve permitir exclusão para OWNER", async () => {
      const response = await app.inject({
        method: "DELETE",
        url: `/api/products/${PRODUCT_ID}/images/${IMAGE_ID}`,
        headers: authenticatedHeaders("owner-token")
      });

      expect(response.statusCode).toBe(204);
      expect(mocks.deleteProductImage).toHaveBeenCalledWith(
        PRODUCT_ID,
        IMAGE_ID
      );
    });

    it("deve permitir exclusão para MANAGER", async () => {
      const response = await app.inject({
        method: "DELETE",
        url: `/api/products/${PRODUCT_ID}/images/${IMAGE_ID}`,
        headers: authenticatedHeaders("manager-token")
      });

      expect(response.statusCode).toBe(204);
    });

    it("deve rejeitar exclusão por STAFF", async () => {
      const response = await app.inject({
        method: "DELETE",
        url: `/api/products/${PRODUCT_ID}/images/${IMAGE_ID}`,
        headers: authenticatedHeaders("staff-token")
      });

      expect(response.statusCode).toBe(403);
      expect(mocks.deleteProductImage).not.toHaveBeenCalled();
    });
  });

  describe("Mapeamento de erros dos serviços", () => {
    it("deve converter NOT_FOUND em HTTP 404", async () => {
      const { ProductImageServiceError } = await import(
        "../backend/src/modules/products/product-image.service.ts"
      );

      mocks.listProductImages.mockRejectedValue(
        new ProductImageServiceError("NOT_FOUND", "Produto não encontrado.")
      );

      const response = await app.inject({
        method: "GET",
        url: `/api/admin/products/${PRODUCT_ID}/images`,
        headers: {
          cookie: cookie("owner-token")
        }
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().error).toBe("NOT_FOUND");
    });

    it("deve converter LIMIT_REACHED em HTTP 409", async () => {
      const { ProductImageServiceError } = await import(
        "../backend/src/modules/products/product-image.service.ts"
      );

      mocks.addProductImage.mockRejectedValue(
        new ProductImageServiceError("LIMIT_REACHED", "Limite atingido.")
      );

      const form = multipartPayload({
        file: Buffer.from("conteudo-de-teste")
      });

      const response = await app.inject({
        method: "POST",
        url: `/api/products/${PRODUCT_ID}/images`,
        headers: {
          ...authenticatedHeaders("owner-token"),
          "content-type": form.contentType
        },
        payload: form.payload
      });

      expect(response.statusCode).toBe(409);
      expect(response.json().error).toBe("LIMIT_REACHED");
    });
  });

  describe("Acesso HTTP aos arquivos de imagem", () => {
    it("deve permitir acesso público quando produto e categoria estão ativos", async () => {
      mocks.prisma.productImage.findFirst.mockResolvedValue({
        filePath: FILE_PATH,
        product: {
          status: "ACTIVE",
          category: {
            isActive: true
          }
        }
      });

      const response = await app.inject({
        method: "GET",
        url: `/uploads/products/${PRODUCT_ID}/${FILE_NAME}`
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toContain("image/webp");
      expect(response.headers["cache-control"]).toBe("public, max-age=3600");
      expect(response.rawPayload).toEqual(IMAGE_BYTES);
    });

    it("deve bloquear acesso anônimo a produto não publicado", async () => {
      mocks.prisma.productImage.findFirst.mockResolvedValue({
        filePath: FILE_PATH,
        product: {
          status: "DRAFT",
          category: {
            isActive: true
          }
        }
      });

      const response = await app.inject({
        method: "GET",
        url: `/uploads/products/${PRODUCT_ID}/${FILE_NAME}`
      });

      expect(response.statusCode).toBe(403);
      expect(response.json().error).toBe("FORBIDDEN");
    });

    it("deve permitir OWNER acessar imagem de produto não publicado", async () => {
      mocks.prisma.productImage.findFirst.mockResolvedValue({
        filePath: FILE_PATH,
        product: {
          status: "DRAFT",
          category: {
            isActive: true
          }
        }
      });

      const response = await app.inject({
        method: "GET",
        url: `/uploads/products/${PRODUCT_ID}/${FILE_NAME}`,
        headers: {
          cookie: cookie("owner-token")
        }
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["cache-control"]).toBe("private, no-store");
    });

    it("deve permitir MANAGER acessar imagem de produto não publicado", async () => {
      mocks.prisma.productImage.findFirst.mockResolvedValue({
        filePath: FILE_PATH,
        product: {
          status: "DRAFT",
          category: {
            isActive: true
          }
        }
      });

      const response = await app.inject({
        method: "GET",
        url: `/uploads/products/${PRODUCT_ID}/${FILE_NAME}`,
        headers: {
          cookie: cookie("manager-token")
        }
      });

      expect(response.statusCode).toBe(200);
    });

    it("deve bloquear STAFF em imagem privada", async () => {
      mocks.prisma.productImage.findFirst.mockResolvedValue({
        filePath: FILE_PATH,
        product: {
          status: "DRAFT",
          category: {
            isActive: true
          }
        }
      });

      const response = await app.inject({
        method: "GET",
        url: `/uploads/products/${PRODUCT_ID}/${FILE_NAME}`,
        headers: {
          cookie: cookie("staff-token")
        }
      });

      expect(response.statusCode).toBe(403);
    });

    it("deve bloquear acesso público quando a categoria está inativa", async () => {
      mocks.prisma.productImage.findFirst.mockResolvedValue({
        filePath: FILE_PATH,
        product: {
          status: "ACTIVE",
          category: {
            isActive: false
          }
        }
      });

      const response = await app.inject({
        method: "GET",
        url: `/uploads/products/${PRODUCT_ID}/${FILE_NAME}`
      });

      expect(response.statusCode).toBe(403);
    });

    it("deve retornar 400 para caminho de imagem inválido", async () => {
      const response = await app.inject({
        method: "GET",
        url: `/uploads/products/${PRODUCT_ID}/arquivo-invalido.webp`
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error).toBe("INVALID_IMAGE_PATH");
      expect(mocks.prisma.productImage.findFirst).not.toHaveBeenCalled();
    });

    it("deve retornar 404 quando a imagem não está registrada no banco", async () => {
      mocks.prisma.productImage.findFirst.mockResolvedValue(null);

      const response = await app.inject({
        method: "GET",
        url: `/uploads/products/${PRODUCT_ID}/${FILE_NAME}`
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().error).toBe("NOT_FOUND");
    });

    it("deve retornar 404 quando o registro existe mas o arquivo não existe", async () => {
      const missingFileName = "2635571a-af6f-4da0-8df3-72f3717548e9.webp";

      mocks.prisma.productImage.findFirst.mockResolvedValue({
        filePath: `products/${PRODUCT_ID}/${missingFileName}`,
        product: {
          status: "ACTIVE",
          category: {
            isActive: true
          }
        }
      });

      const response = await app.inject({
        method: "GET",
        url: `/uploads/products/${PRODUCT_ID}/${missingFileName}`
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().error).toBe("NOT_FOUND");
    });
  });

  describe("Comportamento geral da aplicação", () => {
    it("deve responder ao health check", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/health"
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().status).toBe("ok");
      expect(response.json().service).toBe("loja-virtual-api");
    });

    it("deve retornar 404 para rota de API inexistente", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/rota-que-nao-existe"
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().error).toBe("NOT_FOUND");
    });
  });
});
