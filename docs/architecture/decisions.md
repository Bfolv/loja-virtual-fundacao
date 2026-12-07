# Decisões arquiteturais iniciais

- Cada cliente recebe uma instalação independente.
- Cada instalação possui seu próprio PostgreSQL.
- O cliente contrata e administra a hospedagem.
- A base de código é única e versionada pelo fornecedor.
- O frontend conversa com o backend por API HTTP.
- O backend é a única camada autorizada a acessar o banco.
- A IA será implementada posteriormente e não terá acesso direto ao banco.
- O protótipo antigo será migrado por partes, preservando sua interface útil.
