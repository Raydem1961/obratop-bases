# Finanças por Voz (Android)

Controle financeiro pessoal em que toda gravação é feita por voz: a pessoa fala, o aplicativo repete o resumo e só grava depois do toque em "Sim" (dizer "sim" também vale, se o microfone for aberto). A exceção é o nome da pessoa, que também pode ser digitado.

- `app/src/main/assets/interprete.js`: entende a frase falada
- `app/src/main/assets/assistente.js`: conversa, cálculos e regras de gravação
- `app/src/main/assets/app.js`: telas
- `app/src/main/assets/graficos.js`: gráficos
- `app/src/main/java/`: microfone, fala e arquivo no aparelho

A abertura pede a digital ou a senha do celular, de novo após 30 segundos fora do aplicativo. Se o celular não tiver bloqueio de tela, o aplicativo abre com um aviso.

Pagamentos e recebimentos futuros entram nos saldos e gráficos como previstos. Um lembrete diário, perto das 9h, avisa o que vence hoje e amanhã.

Compras no crédito entram na fatura e só saem do saldo quando ela é paga. Dinheiro guardado na poupança sai do saldo, mas não conta como despesa.

Uma meta é uma parte da poupança com nome, valor e, se a pessoa quiser, prazo. O atalho "Falar gasto" abre o aplicativo já ouvindo, depois do desbloqueio.

No começo do mês aparece o resumo do mês anterior. Uma vez por mês o aplicativo lembra de salvar uma cópia de segurança, e avisa quando uma categoria passa do que a pessoa costuma gastar.

A voz das respostas pode ser trocada em Ajuda, com velocidade e tom. Só aparecem as vozes que funcionam sem internet, para que os valores falados não saiam do celular; a voz padrão é a que a pessoa escolheu no Android.

Os dados ficam em um arquivo privado do aplicativo. O backup do Android pode incluir esse arquivo na conta Google da pessoa, se estiver ligado no celular. O aplicativo não tem permissão de internet, mas o reconhecimento de voz do celular pode processar o áudio nos servidores do fornecedor.

Testes: `node --test testes/testes.js` e `node testes/varredura.js`. Os critérios para liberar uma versão estão em `AUDITORIA.md`.

Gerar o instalador: `./gerar.sh`, com `ANDROID_HOME`, `FINANCAS_CHAVE` (arquivo .jks) e `FINANCAS_SENHA` definidos. Nunca coloque a chave neste repositório, que é público. Para atualizar sem perder dados, use sempre a mesma chave e aumente `VERSAO` no script. Com `BUNDLETOOL` apontando para o `bundletool.jar`, sai também o pacote da Google Play (`.aab`). Textos, imagens e política de privacidade da loja estão em `loja/`.
