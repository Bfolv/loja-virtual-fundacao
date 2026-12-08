# Guia de Instalação — Loja Virtual V1.0

---

## Requisitos mínimos

| Componente      | Versão        |
|-----------------|---------------|
| Node.js         | 20 LTS ou superior (recomendado: 22 ou 24) |
| PostgreSQL      | 14 ou superior |
| Sistema operacional | Ubuntu 22.04 LTS ou Debian 12 |
| RAM             | 512 MB mínimo · 1 GB recomendado |
| Disco           | 5 GB mínimo |

---

## 1. Instalar Node.js

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.7/install.sh | bash
source ~/.bashrc
nvm install --lts
node --version
```

---

## 2. Instalar PostgreSQL

```bash
sudo apt update
sudo apt install -y postgresql postgresql-contrib
sudo systemctl start postgresql
sudo systemctl enable postgresql
```

---

## 3. Criar banco de dados e usuário

```bash
sudo -u postgres psql
```

Dentro do shell do PostgreSQL:

```sql
CREATE DATABASE loja_virtual;
CREATE USER loja_app WITH ENCRYPTED PASSWORD 'SENHA_FORTE_AQUI';
GRANT ALL PRIVILEGES ON DATABASE loja_virtual TO loja_app;
\c loja_virtual
GRANT ALL ON SCHEMA public TO loja_app;
\q
```

Anote a senha — será usada no próximo passo.

---

## 4. Instalar a loja

```bash
# Copie os arquivos para o servidor e entre no diretório
cd loja-virtual-fundacao

# Instala as dependências
npm install
```

---

## 5. Configurar variáveis de ambiente

```bash
cp .env.example .env
nano .env
```

Preencha:

```env
NODE_ENV=production
HOST=0.0.0.0
PORT=3000

DATABASE_URL=postgresql://loja_app:SENHA_FORTE_AQUI@localhost:5432/loja_virtual?schema=public

# Obrigatório em produção: protocolo + domínio, sem barra no final.
APP_ORIGIN=https://seu-dominio.com.br

STORAGE_DIR=./storage
```

---

## 6. Executar as migrations

```bash
npm run db:deploy
```

Cria todas as tabelas. Pode ser executado novamente com segurança.

---

## 7. Criar o administrador inicial

```bash
npm run setup:owner
```

Informe nome, e-mail e senha (mínimo 12 caracteres). A senha é armazenada com hash — não existe senha padrão no sistema.

---

## 8. Compilar e iniciar

```bash
npm run build
npm start
```

Acesse `http://localhost:3000` para verificar.

---

## 9. Produção com PM2

```bash
npm install -g pm2
pm2 start dist/backend/src/server.js --name loja-virtual
pm2 startup
pm2 save
```

---

## 10. HTTPS com Nginx

```bash
sudo apt install -y nginx certbot python3-certbot-nginx
sudo nano /etc/nginx/sites-available/loja-virtual
```

Conteúdo:

```nginx
server {
    listen 80;
    server_name seu-dominio.com.br;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        client_max_body_size 10M;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/loja-virtual /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d seu-dominio.com.br
```

---

## 11. Configurar a loja

Acesse `https://seu-dominio.com.br/#admin` no navegador, faça login e configure:
- Nome da loja
- Número de WhatsApp para atendimento

---

## Atualização

```bash
git pull
npm install
npm run db:deploy
npm run build
pm2 restart loja-virtual
```

---

## Backup e restauração

```bash
# Realizar backup
bash scripts/backup.sh

# Restaurar backup
bash scripts/restore.sh backup_20240101_120000
```

Os arquivos ficam em `./backups/`.

---

## Solução de problemas

**Loja não abre**
- `pm2 logs loja-virtual` — verificar erros
- `pm2 status` — verificar se o processo está rodando

**Erro de banco**
- `sudo systemctl status postgresql`
- Testar conexão: `psql "$DATABASE_URL" -c "SELECT 1"`

**Upload de imagem falha**
- `chmod -R 755 storage/`

**Erro "APP_ORIGIN precisa ser definida em produção"**
- Adicionar `APP_ORIGIN=https://seu-dominio.com.br` no `.env`
