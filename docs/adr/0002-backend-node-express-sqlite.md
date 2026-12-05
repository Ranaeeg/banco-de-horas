# ADR 0002 — Backend Node.js + Express + SQLite (node:sqlite), servidor como autoridade

- **Status:** aceita (substitui a [ADR 0001](0001-persistencia-local-sem-backend.md))
- **Data:** 2026-12-05

## Contexto

A ADR 0001 escolheu uma aplicação só de navegador porque a máquina de destino não tinha runtime de
servidor. Ela mesma registrou os limites: dados presos a um navegador, autenticação apenas
organizacional (qualquer pessoa com acesso às ferramentas do navegador altera registros e saldos) e
nenhum controle de acesso real para uso em equipe.

Agora o ambiente tem Node 26, npm e Git, e o sistema precisa ser usado por vários colaboradores em
rede, com:

- horário da batida vindo de um relógio confiável (o do servidor, não o do navegador);
- validação e cálculo de saldo feitos num ponto único que o usuário não controla;
- perfis com permissão de verdade (colaborador vê só os próprios dados);
- trilha de auditoria e fluxo de aprovação de ajustes.

## Decisão

1. **Node.js + Express 5** servindo a API REST (`/api/...`) e os arquivos estáticos da interface.
2. **SQLite pelo módulo nativo `node:sqlite`** (`DatabaseSync`): um arquivo de banco, sem servidor
   de banco e **sem dependência nativa para compilar no Windows**. Esquema por *migrations*
   versionadas (`src/server/db/migrations/NNN_nome.sql`), aplicadas na inicialização e registradas
   na tabela `schema_migrations`.
3. **Servidor é a autoridade.** Toda gravação passa pelos serviços do backend, que validam com as
   mesmas regras de domínio e calculam os saldos. A interface apenas exibe o que a API devolve (a
   validação no navegador, quando existe, é só para resposta rápida).
4. **Regras de domínio compartilhadas como módulos ES** em `shared/` (`constants`, `messages`,
   `time`, `calc`, `validation`, `report`). O Node importa os mesmos arquivos que o navegador
   recebe em `/shared/...`: uma única implementação de cada regra, sem build.
5. **Batida de ponto com o relógio do servidor**, no fuso configurado em `TZ` (`.env`). O cliente
   envia apenas *qual* batida quer registrar.
6. **Segurança**
   - Senhas com **bcrypt** (`bcryptjs`, implementação em JS puro — mesmo algoritmo, sem compilação).
   - **Sessão no servidor** (tabela `sessions`, guardando só o hash SHA-256 do token) e cookie
     `httpOnly`, `SameSite=Strict`, `Secure` em produção. Logout revoga a sessão de fato.
   - Requisições que alteram dados exigem `Content-Type: application/json` (um formulário de outro
     site não consegue enviá-lo sem *preflight*), somando-se ao `SameSite=Strict` contra CSRF.
   - Limite de tentativas de login por IP + e-mail (resposta 429 com `Retry-After`).
   - Cabeçalhos de segurança com `helmet` (CSP sem scripts/estilos inline).
   - Segredos e configuração em `.env` (modelo em `.env.example`; `.env` fora do Git).
7. **Perfis:** o administrador lê e altera tudo; o colaborador lê só os próprios dados, bate o
   próprio ponto, escreve o relatório do dia e **pede ajustes** de horários, que um administrador
   aprova ou rejeita. Assim o horário registrado pelo servidor não pode ser reescrito pelo próprio
   colaborador sem aprovação, e toda alteração fica na auditoria (quem, quando, valor anterior).
8. **Migração** do backup `.json` da versão anterior por `npm run importar -- backup.json`. O hash
   antigo (SHA-256 com sal) não é seguro para guardar como está; ele é **envolvido em bcrypt**
   (`bcrypt(sha256(sal:senha))`), o usuário entra com a senha de sempre e, no primeiro login, a
   senha é regravada como bcrypt puro.
9. **Relatório em PDF gerado no servidor** com `pdfkit` (JS puro), além do CSV.

## Alternativas rejeitadas

- **Manter só o navegador (ADR 0001):** não oferece relógio confiável, permissão real nem
  auditoria — exatamente o que passou a ser exigido.
- **`better-sqlite3` / `sqlite3`:** dependências nativas que exigem compilação (Visual Studio Build
  Tools) no Windows quando não há binário pronto; `node:sqlite` resolve o mesmo sem isso.
- **PostgreSQL/MySQL:** exigiriam instalar e operar um servidor de banco; desproporcional para uma
  equipe pequena. A camada de repositórios isola o SQL caso a troca seja necessária no futuro.
- **JWT em `localStorage`:** exposto a XSS e não revogável no logout sem lista de bloqueio; sessão
  no servidor com cookie `httpOnly` é mais simples e mais segura aqui.
- **`bcrypt` (nativo) / `argon2`:** dependem de binários nativos; `bcryptjs` dá o mesmo formato de
  hash sem compilação (custo de CPU maior, irrelevante para o volume de logins).
- **Framework SPA com bundler (React/Vue):** a interface atual em JS puro atende; trocá-la não
  faz parte do problema. Os scripts viraram módulos ES (agora servidos por HTTP), sem build.
- **Duplicar as regras no servidor:** dois cálculos de saldo divergem com o tempo; por isso o
  domínio virou módulo compartilhado.

## Consequências

- É preciso **Node 26** (ou outro com `node:sqlite` estável) e `npm install`; a aplicação deixa de
  abrir com dois cliques no `index.html`.
- Os dados ficam num arquivo SQLite (`DB_PATH`, padrão `data/banco-de-horas.db`): o **backup é
  copiar esse arquivo** com o servidor parado (ou exportar o `.json` pela tela Perfil).
- `node:sqlite` é síncrono: cada consulta bloqueia o processo por microssegundos. Para o volume de
  uma equipe (alguns registros por dia por pessoa) isso é desprezível; a camada de dados é a única a
  conhecer o driver, se um dia for preciso trocá-lo.
- O fuso horário do servidor (`TZ`) define "hoje" e o horário das batidas para todos os usuários.
- Colaboradores perdem a edição direta de horários: passam a solicitar ajuste. Administradores
  continuam com o lançamento manual direto (auditado).
- Limite de login é em memória: reinicia com o processo e não é compartilhado entre instâncias
  (suficiente para uma instância única; com várias, mover para o banco).
