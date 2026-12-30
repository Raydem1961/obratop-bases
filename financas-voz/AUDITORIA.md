# Critérios de aprovação

Uma versão só sai se todos os itens passarem. A lista é fixa: auditar é rodar esta lista inteira, não procurar exemplos novos a cada vez. Quando um defeito escapar dela, ele entra aqui como regra nova, junto com a correção.

| Área | Regra | Como se confere |
|---|---|---|
| Gravação | Nada é gravado sem confirmação; se a gravação falhar, nada muda | `testes/varredura.js` |
| Contas | Saldo, painel, gráfico, previsão e mês seguinte dão o mesmo número | `testes/varredura.js` |
| Tempo | Reabrir o aplicativo logo depois de gravar não muda nenhum número | `testes/varredura.js` |
| Histórico | Mexer em conta fixa não altera o que já aconteceu | `testes/varredura.js` |
| Datas | Todo dia de 4 anos, com ano bissexto e dia 31, gera data válida | `testes/varredura.js` |
| Cópia | A própria cópia sempre é aceita; cópia adulterada é recusada sem tocar nos dados | `testes/varredura.js` e `testes/testes.js` |
| Texto | Nenhuma resposta sai vazia ou com erro técnico | `testes/varredura.js` |
| Frases | Todas as frases conhecidas são entendidas como esperado | `testes/testes.js` |
| Tela | Toques e falas ao acaso não quebram a tela, nem em 330 px, nem no modo escuro | navegador automático |
| Instalador | Mesma chave das versões anteriores, sem permissão de internet, abre no Android | `apksigner` e emulador |
| Loja | O pacote `.aab` é válido e gera um instalador com o mesmo conteúdo do `.apk` | `bundletool` |
| Android 16 | Abre, e o gesto de voltar sai do aplicativo sem travar | gesto: emulador; abertura: só em celular de verdade, porque o emulador sem aceleração derruba qualquer aplicativo com página (conferido com um aplicativo mínimo) |

A varredura também é conferida: ela tem de reprovar a versão 2.3, que tem defeitos conhecidos.

## Só dá para conferir em um celular de verdade

- [ ] Abre e mostra os dados no Android 16
- [ ] Digital na abertura
- [ ] Gesto de voltar: fecha o cartão aberto, volta para Início e só depois sai
- [ ] Microfone: atalho "Falar gasto" e o ajuste "Abrir o app já ouvindo"
- [ ] Microfone abre sozinho depois de "gastei no mercado" (falta o valor)
- [ ] Troca da voz, velocidade e tom em Ajuda
- [ ] Lembrete das 9h
- [ ] Salvar a cópia no Google Drive e restaurar
