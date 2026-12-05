# ADR 0001 — Aplicação web sem backend, com persistência no navegador

- **Status:** substituída pela [ADR 0002](0002-backend-node-express-sqlite.md)
- **Data:** 2026-12-05

## Contexto

O sistema precisa registrar ponto, calcular banco de horas, guardar o diário de atividades e gerar
relatórios, com dados persistentes entre aberturas. O requisito admite "banco de dados (ou
armazenamento local, caso seja uma aplicação sem backend)".

A máquina de destino não tem Node.js, Python nem outro runtime de servidor instalado, e o uso
previsto é individual ou de uma equipe pequena num mesmo computador.

## Decisão

Aplicação web estática (HTML, CSS e JavaScript puro, sem build), aberta direto pelo `index.html`.
Os dados ficam no `localStorage` do navegador, em um único documento JSON versionado
(`schemaVersion`), com exportação/importação de backup em `.json`.

O código é separado em camadas para que a persistência possa ser trocada sem mexer nas regras:

| Camada | Pasta | Responsabilidade |
|---|---|---|
| Domínio | `js/domain` | Datas, cálculo do banco de horas e validações (funções puras, testadas) |
| Dados | `js/data/storage.js` | Única parte que conhece o `localStorage` |
| Serviços | `js/services` | Casos de uso: valida, aplica regras e persiste |
| Interface | `js/ui`, `js/views`, `js/app.js` | Telas, componentes e roteamento por hash |

Scripts clássicos (não módulos ES) porque navegadores bloqueiam módulos carregados via `file://`.

## Alternativas rejeitadas

- **Node.js + Express + SQLite:** exigiria instalar runtime e dependências nativas; mais
  pesado do que o uso previsto justifica.
- **IndexedDB:** API assíncrona e mais complexa; o volume de dados (alguns registros por dia por
  usuário) cabe com folga no `localStorage` (~5 MB ≈ dezenas de milhares de registros).
- **Framework SPA (React/Vue) com bundler:** exigiria Node para build.

## Consequências

- Zero instalação: basta abrir o arquivo no navegador.
- Os dados ficam **neste navegador, neste computador**. Limpar os dados do navegador apaga o
  histórico — por isso existe o backup em JSON (tela *Perfil*, administradores).
- A autenticação é local (senha com SHA-256 + sal). Ela organiza o uso por perfis, mas **não**
  protege contra alguém com acesso ao computador e às ferramentas do navegador. Para uso
  multiusuário em rede, com controle de acesso real, é preciso um backend.
- Migrar para um servidor: reimplementar a interface de `BH.store` (`getUsers`, `saveEntry`, ...)
  chamando uma API, e mover as validações de `js/domain/validation.js` também para o servidor,
  que passa a ser a autoridade.
