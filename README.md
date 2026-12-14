# Banco de Horas

**Português** · [English](README.en.md)

Sistema web de **registro de ponto e banco de horas** para pequenas equipes: o colaborador bate o
ponto com um clique, acompanha o saldo em tempo real e pede correções; o administrador aprova
ajustes, cadastra feriados e exporta relatórios em CSV e PDF. Roda num servidor Node.js com banco
SQLite e funciona no computador e no celular.

![Tela inicial do colaborador](docs/img/inicio.png)

## Como funciona

### 1. Bater o ponto

O colaborador entra com e-mail e senha e cai na tela **Início**. O botão grande registra, na
ordem, **entrada → início do intervalo → fim do intervalo → saída**, sempre com o horário do
servidor. O cartão _Hoje_ mostra as horas trabalhadas ao vivo e o progresso da jornada; o cartão
_Banco de horas_ mostra o saldo acumulado (verde = crédito, vermelho = débito) e os saldos da
semana e do mês. No mesmo lugar ele escreve o **relatório do dia** (atividades desenvolvidas).

Voltou ao trabalho depois da saída? O botão **Registrar retorno ao trabalho** abre um novo período, encerrado
em **Registrar nova saída**. O tempo fora não conta. Um retorno esquecido é lançado em **Ponto**, em **Retornos
ao trabalho**; se passar da meia-noite (até 12 horas), conta no dia em que começou.

|          Retorno em andamento          |           Lançar um retorno esquecido            |
| :------------------------------------: | :----------------------------------------------: |
| ![Início](docs/img/retorno-inicio.png) | ![Registro de ponto](docs/img/retorno-ponto.png) |

### 2. Corrigir um dia

Esqueceu de bater o ponto? Na tela **Ponto** o colaborador vê os registros do mês e envia uma
**solicitação de ajuste** com os horários corretos e o motivo.

![Registro de ponto e solicitação de ajuste](docs/img/ponto.png)

### 3. Aprovar ajustes

O administrador vê cada pedido comparando o **registro atual** com o **proposto** e aprova ou
rejeita (com justificativa). Toda alteração fica no histórico de auditoria do dia.

![Solicitações de ajuste](docs/img/ajustes.png)

### 4. Relatórios

Relatórios **diário, semanal e mensal** por colaborador: horas trabalhadas × previstas, saldo do
período, banco acumulado, situação de cada dia e atividades desenvolvidas. Exportação em **CSV**,
**PDF** ou impressão.

![Relatório semanal](docs/img/relatorios.png)

### 5. Equipe e feriados

O administrador cadastra os usuários (cargo, departamento, jornada diária, dias de trabalho, data
de início e saldo inicial do banco, perfil de acesso) e os **feriados**, que zeram a jornada
prevista do dia para todos.

![Cadastro de usuários](docs/img/usuarios.png)

<details>
<summary><b>Mais telas</b>: login, feriados e celular</summary>

|                   Login                    |                   Feriados                    |                       Celular                       |
| :----------------------------------------: | :-------------------------------------------: | :-------------------------------------------------: |
| <img src="docs/img/login.png" width="300"> | <img src="docs/img/feriados.png" width="300"> | <img src="docs/img/celular-inicio.png" width="160"> |

</details>

> As imagens usam dados fictícios e são geradas automaticamente com `npm run capturas`.

### 6. Backup automático

Ao iniciar, o sistema copia o banco para `data/backups` (configurável em `BACKUP_DIR`), no máximo uma vez por
dia, confere a integridade da cópia e mantém as últimas 30. O administrador vê na tela **Início** a data da
cópia, ou um aviso se ela falhar. Para restaurar: pare o servidor, copie o arquivo escolhido sobre
`data/banco-de-horas.db` e apague os arquivos `-wal` e `-shm`.

![Estado do backup na tela do administrador](docs/img/backup.png)

## Instalação

Requer **Node.js 24** ou mais novo.

```bash
git clone https://github.com/Ranaeeg/banco-de-horas.git
cd banco-de-horas
npm install
cp .env.example .env      # no Windows: copy .env.example .env
npm start
```

Abra **http://127.0.0.1:3000**. No primeiro acesso o sistema pede o cadastro do
**administrador**, que depois cadastra os demais usuários.

### Uso diário no Windows (sem abrir o terminal)

```bash
npm run atalhos
```

Compila o lançador e cria o atalho **Banco de Horas** na área de trabalho e no Menu Iniciar. A
instalação remove o atalho antigo da pasta **Inicializar**. Ao clicar, o lançador sobe o servidor
sem janela de terminal e abre o sistema no Edge ou no navegador padrão.

Enquanto a página estiver aberta, ela envia sinais de presença. O servidor iniciado pelo atalho
encerra após três minutos sem atividade. Ajuste `IDLE_SHUTDOWN_MINUTES` no `.env` (use `0` para
desativar). Para iniciar pelo PowerShell, use `scripts/windows/iniciar.ps1 -Abrir` após a instalação.

### Comandos

| Comando                           | O que faz                                                            |
| --------------------------------- | -------------------------------------------------------------------- |
| `npm start`                       | Sobe o servidor                                                      |
| `npm run dev`                     | Sobe o servidor e reinicia a cada alteração no código                |
| `npm run atalhos`                 | Cria os atalhos do Windows (`-- -Remover` para desfazer)             |
| `npm run parar`                   | Para o servidor que está rodando em segundo plano                    |
| `npm run importar -- backup.json` | Importa um backup `.json` (inclusive da versão antiga, só-navegador) |
| `npm test`                        | Testes de domínio e de API (`node:test`)                             |
| `npm run test:e2e`                | Testes ponta a ponta no navegador (Playwright, desktop e celular)    |
| `npm run capturas`                | Regenera as imagens deste README                                     |
| `npm run lint` / `npm run format` | ESLint + Prettier                                                    |

### Configuração (`.env`)

| Variável                                      | Padrão                   | Para que serve                                                          |
| --------------------------------------------- | ------------------------ | ----------------------------------------------------------------------- |
| `PORT` / `HOST`                               | `3000` / `127.0.0.1`     | Porta e interface; `0.0.0.0` libera o acesso pela rede local            |
| `IDLE_SHUTDOWN_MINUTES`                       | `3`                      | Minutos sem atividade para encerrar ao abrir pelo atalho (`0` desativa) |
| `DB_PATH`                                     | `data/banco-de-horas.db` | Arquivo do banco SQLite                                                 |
| `TZ`                                          | `America/Sao_Paulo`      | Fuso que define "hoje" e o horário das batidas                          |
| `SESSION_TTL_HOURS`                           | `12`                     | Duração da sessão de login                                              |
| `LOGIN_MAX_ATTEMPTS` / `LOGIN_WINDOW_MINUTES` | `5` / `15`               | Limite de tentativas de login erradas                                   |
| `NODE_ENV=production`                         |                          | Atrás de HTTPS: liga cookie `Secure` e HSTS                             |

## Regras de cálculo

- **Trabalhado** = (saída − entrada) − (fim do intervalo − início do intervalo).
- **Previsto** = jornada diária do usuário nos seus dias de trabalho; zero nos demais dias, em
  **feriados** cadastrados e em dias marcados como _Folga / feriado / abono_.
- **Saldo do dia** = trabalhado − previsto. Trabalho fora dos dias de trabalho conta inteiro como
  crédito.
- Dia de trabalho passado **sem registro** conta como falta.
- O dia de **hoje** só entra no saldo depois da saída (até lá aparece "em andamento").
- Dia passado com entrada mas **sem saída** não soma horas e gera aviso até ser ajustado.
- **Banco acumulado** = saldo inicial + soma dos saldos desde a data de início do usuário.
- Um intervalo por dia; jornadas que atravessam a meia-noite não são suportadas.

**Validações:** horários sempre crescentes (entrada < intervalo < saída); sem lançamentos de
horário em datas futuras; um registro por colaborador por dia; batida duplicada no mesmo minuto é
bloqueada; e-mail único, senha com no mínimo 6 caracteres e sempre pelo menos um administrador.

## Segurança

- Senhas com **bcrypt**; sessão em cookie `httpOnly` com expiração.
- Limite de tentativas de login por IP + e-mail.
- Perfis **Administrador** e **Colaborador**: o colaborador só vê os próprios dados e corrige o
  ponto por solicitação; somente o administrador altera registros, usuários e feriados.
- **Histórico de auditoria** de cada alteração de registro.
- Cabeçalhos de segurança com Helmet; o servidor é a única fonte do horário das batidas.
- Backup e restauração em _Perfil_ (administrador) ou copiando o arquivo do banco.

## Padrão visual

A interface adota a identidade **Kronos Assessoria**: paleta em tons de mármore, azul Egeu e areia
dourada, layout responsivo (com barra inferior no celular) e suporte automático a tema claro e
escuro via `prefers-color-scheme`. As fontes `Manrope`, `Marcellus` e `Cinzel` (`.woff2`) são
servidas localmente em `public/fonts/`, sem CDN externa — 100% offline e compatível com a política
`Content-Security-Policy` (`'self'`) do Helmet.

## Arquitetura

```
public/          Interface (HTML + CSS + JavaScript em módulos e fontes .woff2 em public/fonts/, sem build)
shared/          Regras de domínio usadas pelo servidor e pela interface (datas, cálculos, validações)
src/server/      API REST: Express 5, SQLite (node:sqlite), serviços, repositórios e migrations
src/cli/         Comando de importação de backups
scripts/         Capturas do README e atalhos/lançador sob demanda do Windows
test/            Testes de domínio e de API (node:test)
e2e/             Testes ponta a ponta (Playwright)
docs/adr/        Decisões de arquitetura
```

As decisões estão registradas em [ADR 0001](docs/adr/0001-persistencia-local-sem-backend.md) (versão
original, só no navegador), [ADR 0002](docs/adr/0002-backend-node-express-sqlite.md) (backend
Node.js + SQLite) e [ADR 0003](docs/adr/0003-lancador-windows-sob-demanda.md) (lançador Windows sob
demanda).
