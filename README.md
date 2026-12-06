# Banco de Horas — Registro de Ponto

Sistema web para registro de ponto (entrada, intervalo e saída), controle de banco de horas,
diário de atividades e relatórios diário, semanal e mensal, com exportação em CSV e PDF.

## Como rodar

Não precisa instalar nada.

1. Abra a pasta do projeto.
2. Dê dois cliques em **`index.html`** (abre no navegador padrão: Chrome, Edge ou Firefox atuais).
3. No primeiro acesso, cadastre o **administrador**. Pronto.

> Dica: crie um atalho/favorito para o `index.html`. Os dados ficam salvos no navegador e
> continuam lá ao fechar e reabrir.

**Opcional (servidor local):** se preferir acessar por `http://`, qualquer servidor estático
serve, por exemplo `npx serve .` ou `python -m http.server`. Atenção: os dados ficam guardados
por endereço, então `file://` e `http://localhost` têm bases separadas (use o backup para migrar).

## Funcionalidades

| Área                   | O que faz                                                                                                                                                                           |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Início (dashboard)** | Status do dia, horas trabalhadas ao vivo, botão de bater ponto, saldo acumulado (verde/vermelho), saldo da semana e do mês, relatório do dia e últimos dias                         |
| **Ponto**              | Lançamento e edição manual de horários e atividades de qualquer dia, tipo do dia (normal ou folga/feriado/abono), lista mensal                                                      |
| **Relatórios**         | Diário, semanal (segunda a domingo) e mensal, por colaborador; horas trabalhadas × previstas, saldo do período, banco acumulado e atividades; exportação **CSV** e **Imprimir/PDF** |
| **Usuários** (admin)   | Cadastro, edição e exclusão: nome, e-mail/login, senha, cargo, departamento, carga horária diária, início do banco, saldo inicial e perfil                                          |
| **Perfil**             | Edição dos próprios dados e senha; administradores também fazem **backup/restauração**                                                                                              |

### Regras de cálculo

- **Trabalhado** = (saída − entrada) − (fim do intervalo − início do intervalo).
- **Previsto** = carga horária diária em dias úteis (segunda a sexta); 0 em fins de semana e em
  dias marcados como _Folga / feriado / abono_.
- **Saldo do dia** = trabalhado − previsto. Trabalho no fim de semana conta inteiro como crédito.
- Dia útil passado **sem registro** conta como falta (saldo negativo da jornada).
- O dia de **hoje** só entra no saldo depois do registro de saída (antes disso aparece como
  "em andamento").
- Dia passado com entrada mas **sem saída** não soma horas e gera um aviso no dashboard até ser
  ajustado.
- **Saldo acumulado** = saldo inicial + soma dos saldos desde a data de início do banco do usuário.
- Um intervalo por dia; jornadas que atravessam a meia-noite não são suportadas.

### Validações

- Horários devem ser crescentes: entrada < início do intervalo < fim do intervalo < saída
  (ex.: saída anterior à entrada é recusada).
- Fim do intervalo exige início; saída com intervalo aberto é recusada.
- Não é possível lançar horários em datas futuras (folgas futuras podem ser lançadas).
- Um único registro por colaborador por dia: escolher uma data já registrada pede confirmação
  para abrir o registro existente, e salvar por cima de um existente pede confirmação.
- Bater o ponto duas vezes no mesmo minuto é bloqueado.
- E-mail único, senha com no mínimo 6 caracteres, sempre pelo menos um administrador.

## Estrutura

```
index.html                 Página única da aplicação
css/styles.css             Estilos (tema claro/escuro automático, responsivo, impressão)
js/constants.js            Constantes de domínio e todos os textos/mensagens
js/domain/                 Regras puras: datas (time), cálculos (calc), validações
js/data/storage.js         Persistência (localStorage) — única camada que acessa os dados
js/services/               Autenticação e casos de uso (salvar ponto, bater ponto, usuários)
js/ui/                     Componentes compartilhados (diálogo, avisos, formulário de usuário)
js/views/                  Telas: login, dashboard, ponto, relatórios, usuários, perfil
js/app.js                  Roteamento (#/rota) e inicialização
tests/                     Testes automatizados das regras de negócio
docs/adr/                  Decisões de arquitetura
```

## Testes

Abra **`tests/index.html`** no navegador. O título mostra "TODOS OS TESTES PASSARAM" ou a lista
de falhas. Cobrem cálculo de horas, saldos (diário, período e acumulado), faltas, folgas, dia em
andamento, sequência de batidas e todas as validações de registro e de usuário.

## Backup e segurança dos dados

- Os dados ficam no navegador deste computador. **Limpar dados de navegação apaga o histórico.**
- Em _Perfil → Backup dos dados_, exporte um `.json` periodicamente; use _Restaurar backup_ para
  recuperar ou levar os dados a outro computador/navegador.
- As senhas são guardadas com hash SHA-256 e sal, mas a proteção é local: para uso em rede com
  controle de acesso real é necessário um backend (veja `docs/adr/0001-persistencia-local-sem-backend.md`).
