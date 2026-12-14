# Banco de Horas (Time Bank)

[Português](README.md) · **English**

A web app for **time tracking and overtime banking** ("banco de horas", the Brazilian time-off-in-lieu
system) for small teams. Employees clock in with one click, follow their balance in real time and
request corrections; the administrator approves adjustments, registers holidays and exports
reports as CSV and PDF. It runs on a Node.js server with a SQLite database and works on desktop
and mobile.

> The interface is in Brazilian Portuguese. The screenshots below use fictional data.

![Employee home screen](docs/img/inicio.png)

## How it works

### 1. Clocking in

Employees sign in with e-mail and password and land on **Início** (Home). The big button records,
in order, **clock-in → break start → break end → clock-out**, always using the server's time.
The _Hoje_ (Today) card shows hours worked live and progress toward the daily schedule; the
_Banco de horas_ card shows the accumulated balance (green = credit, red = debit) plus the week's
and month's balances. The **daily report** (activities performed) is written right there.

Back at work after clocking out? The **Registrar retorno ao trabalho** button opens a new period, closed with
**Registrar nova saída**. Time away does not count. A forgotten return is added in **Ponto**, under **Retornos ao
trabalho**; if it crosses midnight (up to 12 hours), it counts on the day it started.

|          Return in progress          |          Adding a forgotten return          |
| :----------------------------------: | :-----------------------------------------: |
| ![Home](docs/img/retorno-inicio.png) | ![Time records](docs/img/retorno-ponto.png) |

### 2. Fixing a day

Forgot to clock in? On **Ponto** (Time records) employees see the month's records and send an
**adjustment request** with the correct times and a reason.

![Time records and adjustment request](docs/img/ponto.png)

### 3. Approving adjustments

The administrator reviews each request comparing the **current record** with the **proposed** one,
and approves or rejects it (with a note). Every change is kept in the day's audit history.

![Adjustment requests](docs/img/ajustes.png)

### 4. Reports

**Daily, weekly and monthly** reports per employee: hours worked × expected, period balance,
accumulated bank, each day's status and the activities performed. Export to **CSV**, **PDF** or
print.

![Weekly report](docs/img/relatorios.png)

### 5. Team and holidays

The administrator manages users (job title, department, daily hours, workdays, start date and
initial balance, access role) and **holidays**, which set the expected hours of that day to zero
for everyone.

![User management](docs/img/usuarios.png)

<details>
<summary><b>More screens</b>: sign-in, holidays and mobile</summary>

|                  Sign-in                   |                   Holidays                    |                       Mobile                        |
| :----------------------------------------: | :-------------------------------------------: | :-------------------------------------------------: |
| <img src="docs/img/login.png" width="300"> | <img src="docs/img/feriados.png" width="300"> | <img src="docs/img/celular-inicio.png" width="160"> |

</details>

> Screenshots are generated automatically with `npm run capturas`.

### 6. Automatic backup

On startup the system copies the database to `data/backups` (set `BACKUP_DIR` to change it), at most once a day,
checks the copy and keeps the last 30. Administrators see the date of the copy on the **Início** screen, or a
warning if it fails. To restore: stop the server, copy the chosen file over `data/banco-de-horas.db` and delete
the `-wal` and `-shm` files.

![Backup status on the administrator screen](docs/img/backup.png)

## Getting started

Requires **Node.js 24** or newer.

```bash
git clone https://github.com/Ranaeeg/banco-de-horas.git
cd banco-de-horas
npm install
cp .env.example .env      # on Windows: copy .env.example .env
npm start
```

Open **http://127.0.0.1:3000**. On first access the app asks you to create the **administrator**,
who then registers the other users.

### Daily use on Windows (no terminal)

```bash
npm run atalhos
```

Builds the launcher and creates a **Banco de Horas** shortcut on the desktop and in the Start
Menu. Installation removes the old **Startup** shortcut. Clicking the shortcut starts the server
without a console window and opens the app in Edge or the default browser.

The page sends presence pings while open. The server started by the shortcut shuts down after
three minutes without activity. Set `IDLE_SHUTDOWN_MINUTES` in `.env` to change the timeout (use
`0` to disable it). After installation, you can also run `scripts/windows/iniciar.ps1 -Abrir` from
PowerShell.

### Commands

| Command                           | What it does                                                           |
| --------------------------------- | ---------------------------------------------------------------------- |
| `npm start`                       | Starts the server                                                      |
| `npm run dev`                     | Starts the server and restarts it on every code change                 |
| `npm run atalhos`                 | Creates the Windows shortcuts (`-- -Remover` removes them)             |
| `npm run parar`                   | Stops the server running in the background                             |
| `npm run importar -- backup.json` | Imports a `.json` backup (including from the old browser-only version) |
| `npm test`                        | Domain and API tests (`node:test`)                                     |
| `npm run test:e2e`                | End-to-end browser tests (Playwright, desktop and mobile)              |
| `npm run capturas`                | Regenerates the screenshots in this README                             |
| `npm run lint` / `npm run format` | ESLint + Prettier                                                      |

### Configuration (`.env`)

| Variable                                      | Default                  | Purpose                                                                 |
| --------------------------------------------- | ------------------------ | ----------------------------------------------------------------------- |
| `PORT` / `HOST`                               | `3000` / `127.0.0.1`     | Port and interface; `0.0.0.0` allows access from the local network      |
| `IDLE_SHUTDOWN_MINUTES`                       | `3`                      | Idle minutes before shutting down when started via shortcut (`0` = off) |
| `DB_PATH`                                     | `data/banco-de-horas.db` | SQLite database file                                                    |
| `TZ`                                          | `America/Sao_Paulo`      | Time zone that defines "today" and clock times                          |
| `SESSION_TTL_HOURS`                           | `12`                     | Sign-in session length                                                  |
| `LOGIN_MAX_ATTEMPTS` / `LOGIN_WINDOW_MINUTES` | `5` / `15`               | Limit on failed sign-in attempts                                        |
| `NODE_ENV=production`                         |                          | Behind HTTPS: enables `Secure` cookies and HSTS                         |

## Calculation rules

- **Worked** = (clock-out − clock-in) − (break end − break start).
- **Expected** = the user's daily hours on their workdays; zero on other days, on registered
  **holidays** and on days marked as _day off / holiday / excused_.
- **Day balance** = worked − expected. Work outside the user's workdays counts fully as credit.
- A past workday **with no record** counts as an absence.
- **Today** only enters the balance after clock-out (until then it shows as "in progress").
- A past day with clock-in but **no clock-out** adds no hours and shows a warning until fixed.
- **Accumulated bank** = initial balance + sum of balances since the user's start date.
- One break per day; shifts crossing midnight are not supported.

**Validation:** times must increase (clock-in < break < clock-out); no times on future dates; one
record per employee per day; a duplicate punch within the same minute is blocked; unique e-mail,
passwords of at least 6 characters and always at least one administrator.

## Security

- Passwords hashed with **bcrypt**; session in an expiring `httpOnly` cookie.
- Failed sign-in limit per IP + e-mail.
- **Administrator** and **Employee** roles: employees only see their own data and fix records
  through requests; only administrators change records, users and holidays.
- **Audit history** of every record change.
- Security headers via Helmet; the server is the only source of punch times.
- Backup and restore under _Perfil_ (administrator) or by copying the database file.

## Visual design

The interface adopts the **Kronos Assessoria** visual identity: a marble, Aegean blue and golden
sand palette, responsive layout (with a bottom navigation bar on mobile) and automatic light and
dark theme support via `prefers-color-scheme`. The `Manrope`, `Marcellus` and `Cinzel` `.woff2`
fonts are served locally from `public/fonts/` with no external CDN — 100% offline and compliant with
Helmet's `'self'` `Content-Security-Policy`.

## Architecture

```
public/          UI (HTML + CSS + ES-module JavaScript and local .woff2 fonts in public/fonts/, no build step)
shared/          Domain rules shared by server and UI (dates, calculations, validation)
src/server/      REST API: Express 5, SQLite (node:sqlite), services, repositories and migrations
src/cli/         Backup import command
scripts/         README screenshots and Windows shortcuts/on-demand launcher
test/            Domain and API tests (node:test)
e2e/             End-to-end tests (Playwright)
docs/adr/        Architecture decision records (in Portuguese)
```

See [ADR 0001](docs/adr/0001-persistencia-local-sem-backend.md) (original browser-only version),
[ADR 0002](docs/adr/0002-backend-node-express-sqlite.md) (Node.js + SQLite backend) and
[ADR 0003](docs/adr/0003-lancador-windows-sob-demanda.md) (on-demand Windows launcher).
