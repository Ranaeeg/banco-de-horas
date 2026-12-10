# 0003. Iniciar o Banco de Horas sob demanda no Windows

## Contexto

O atalho da pasta Inicializar mantinha o servidor local rodando desde o login. A cadeia
com `conhost.exe` e PowerShell dependia do tratamento de janelas de console pelo Windows,
que pode abrir uma janela mesmo com `-WindowStyle Hidden`.

## Decisão

Os atalhos da área de trabalho e do Menu Iniciar apontam para um executável do subsistema
GUI. Ele usa `CreateNoWindow` para iniciar o servidor, mantém os logs em `data/logs` e abre
a interface depois que a API responde.

A flag do lançador habilita o encerramento por ociosidade. Requisições HTTP e sinais de
presença da página renovam o prazo, com três minutos por padrão para acomodar a redução de
frequência dos timers em janelas minimizadas. O temporizador só corre entre requisições.
Ao expirar, o servidor fecha o HTTP antes de fechar o SQLite.

## Alternativas consideradas

- Manter o servidor na pasta Inicializar continuaria usando recursos desde o login.
- Preservar a cadeia de console oculta manteria a dependência do terminal padrão do Windows.
- Encerrar ao fechar uma página interromperia o uso simultâneo de outras páginas abertas.

## Consequências

A primeira abertura pode aguardar a partida do servidor. A instalação dos atalhos requer o
compilador do .NET Framework e remove o atalho de inicialização antigo. Os comandos
`npm start` e `npm run dev` conservam o ciclo de vida manual.
