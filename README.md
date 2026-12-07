# Loja Virtual — Fundação V1.0

## Objetivo e arquitetura
Produto de lojas virtuais independentes: cada cliente terá sua própria instalação, banco PostgreSQL, arquivos e credenciais. O cliente contrata a hospedagem; esta base será empacotada para instalação e atualização.

- Frontend: HTML/CSS/JS (protótipo visual original preservado em `frontend/public/index.html`).
- Backend: Node.js + TypeScript + Fastify.
- Banco: PostgreSQL + Prisma ORM 7 + migrations.
- Validação: Zod.
- Deploy planejado: Docker Compose + Nginx.

## Requisitos
- Node.js 24.x e npm.
- Docker Desktop com Docker Compose.

## Preparação no Windows (PowerShell)
1. Extraia o ZIP e abra o PowerShell na pasta `loja-virtual-fundacao`.
2. Crie o arquivo local de ambiente: `Copy-Item .env.example .env`.
3. Revise a `DATABASE_URL` do `.env` para corresponder à senha local do PostgreSQL. Não compartilhe nem publique o `.env`.
4. Instale as dependências: `npm.cmd install`.
5. Gere o Prisma Client: `npm.cmd run db:generate`.
6. Compile o TypeScript: `npm.cmd run build`.

**Não execute migrations ainda** até validar a geração do client e o build e confirmar a configuração do banco.

Depois dessa validação, iniciaremos o PostgreSQL e criaremos a primeira migration em uma etapa separada.

## Comandos úteis
- Desenvolvimento: `npm.cmd run dev`
- Testes: `npm.cmd test`
- API health: `http://localhost:3000/api/health`

## Segurança e estado
- Não versionar `.env`, `node_modules`, `dist`, tokens ou credenciais.
- A autenticação, CRUD e operações comerciais ainda serão implementados por etapas.
- O protótipo original ainda usa mecanismos locais de demonstração; não deve ser exposto como loja de produção antes da migração para API/backend.
- O Dockerfile será revisado depois da validação local do Prisma 7, pois o client gerado usa diretório customizado.

## Roadmap fechado
- **V1.0:** fundação, migração do layout, autenticação, API de produtos/categorias, painel seguro, armazenamento de imagens, WhatsApp e testes responsivos.
- **V1.1:** pedidos, estoque, clientes, pagamentos, entrega, relatórios, backup/restauração.
- **V1.2:** banners, identidade visual, preview, histórico/restauração de versões e permissões.
- **V2.0:** IA conversacional, sugestões visuais e de descrições, alterações propostas com aprovação humana, publicação assistida e histórico.

Cada etapa será validada antes de avançar.
