# PLANO DE DESENVOLVIMENTO — V1.0

## Arquitetura atual

- **Frontend:** SPA em HTML/CSS/JS puro, servida pelo próprio Fastify (`frontend/public/`)
- **Backend:** Node.js + Fastify 5 + Prisma 7 + PostgreSQL
- **Linguagem:** TypeScript no backend, JavaScript no frontend
- **Autenticação:** Sessões em banco (tokenHash SHA-256), cookie HttpOnly
- **Armazenamento de imagens:** Sistema de arquivos local (`storage/products/`)
- **Testes:** Vitest 4 (unitários e de integração, 69 testes)

## Versões

| Ferramenta     | Versão  |
|----------------|---------|
| Node.js        | v24     |
| TypeScript     | 5.9.3   |
| Fastify        | 5.6.2   |
| Prisma         | 7.10.1  |
| Zod            | 4.1.12  |
| Vitest         | 4.1.12  |
| sharp          | 0.35.6  |

## Etapas

### ✅ Etapa 0 — Fundação (já concluída)
- Backend estruturado
- Autenticação e sessões
- CRUD de produtos (público e admin)
- CRUD de categorias (público e admin)
- Gerenciamento de imagens (upload, reordenação, exclusão, acesso controlado)
- Painel administrativo funcional (SPA com hash routing)
- Carrinho no frontend
- WhatsApp configurável via admin
- 69 testes aprovados

### 🔄 Etapa 1 — Galeria pública + separação loja/admin
**Status:** Em andamento

**Problemas a corrigir:**
1. `openProduct()` exibe somente a imagem principal — sem galeria de miniaturas
2. Botão "Painel administrativo" visível no cabeçalho público
3. `prepareOrder()` não abre `wa.me/` — número configurado não é usado no checkout

**Arquivos alterados:**
- `frontend/public/js/app.js` — galeria no modal, remover botão admin do header público, integrar WhatsApp no checkout
- `frontend/public/css/storefront.css` — estilos da galeria

**Critério:** Comprador vê galeria completa; botão admin não aparece na navegação pública; checkout abre WhatsApp quando número está configurado.

### ⬜ Etapa 2 — Painel administrativo completo
- Configurações da loja (nome, logo, descrição, etc.)
- Gestão de pedidos/histórico
- Validação ponta a ponta

### ⬜ Etapa 3 — Loja pública completa
- SEO básico (títulos, meta description dinâmicos)
- Página 404 adequada
- Estados de erro e carregamento
- Favicon configurável

### ⬜ Etapa 4 — Banco de dados e integridade
- Revisar migrations
- Índices e constraints
- Seed inicial

### ⬜ Etapa 5 — Segurança e produção
- Revisão de autenticação
- Headers de segurança
- Configuração HTTPS
- Rate limiting refinado

### ⬜ Etapa 6 — Backup e restauração
- Scripts de backup PostgreSQL
- Backup de arquivos de imagem
- Documentação de restauração

### ⬜ Etapa 7 — Instalação e entrega
- README de instalação
- Requisitos mínimos de hospedagem
- Script de setup inicial
- Checklist de produção

### ⬜ Etapa 8 — Testes finais
- Teste de aceitação completo
- Testes automatizados de browser (se aplicável)
- Validação em ambiente limpo

## Problemas conhecidos

| # | Descrição | Status |
|---|-----------|--------|
| 1 | Galeria pública não exibe miniaturas | A corrigir (Etapa 1) |
| 2 | Botão admin visível no header público | A corrigir (Etapa 1) |
| 3 | Checkout não abre WhatsApp | A corrigir (Etapa 1) |
| 4 | StoreSettings expõe apenas whatsapp | Aceitável para V1, expandir na Etapa 2 |

## Decisões técnicas

- Manter SPA única com hash routing em vez de criar URL separada para admin (segurança está no backend)
- Remover apenas o link visível de admin — a rota `/api/admin/*` já é protegida por `requireRole`
- WhatsApp no checkout via `wa.me/` usando número de `store-contact.js` (já carregado)
- Não usar localStorage como banco — estado do carrinho em memória é adequado para V1

## Testes executados

| Suite | Resultado | Data |
|-------|-----------|------|
| product-image-storage | ✅ (relatado) | — |
| product-image.service | ✅ (relatado) | — |
| product-image.routes | ✅ (relatado) | — |
| Total | 69 testes | — |

## Notas de execução

- PowerShell neste ambiente bloqueia `.ps1` (política de execução)
- Usar `node node_modules/vitest/vitest.mjs run` para testes
- Usar `node node_modules/typescript/bin/tsc` para compilação TypeScript
