/* Varredura: em vez de exemplos escolhidos, combina frases, dias e situações ao acaso e confere regras que valem sempre.
   Uso: node testes/varredura.js [quantidade] [semente]. Termina com erro se alguma regra falhar. */
const { Assistente, validaCopia } = require('../app/src/main/assets/assistente.js');
const I = require('../app/src/main/assets/interprete.js');
const N = +process.argv[2] || 400; let sd = +process.argv[3] || 1;
const R = n => { sd = (sd + 0x6D2B79F5) | 0; let t = Math.imul(sd ^ (sd >>> 15), 1 | sd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; }, um = L => L[R(L.length)];
const VERBO = ['gastei', 'paguei', 'comprei', 'recebi', 'ganhei', 'guardei', 'tirei', 'agendar', 'programar', 'receber', 'pagar', 'estorno de', 'transferi', 'mandei um pix de', 'quanto gastei', 'quanto recebi', 'quanto vou pagar', 'quando vence', 'apagar', 'corrigir', 'mudar', 'mudar o valor de', 'adiar', 'antecipar', 'limite de', 'meu saldo é', 'quero juntar', 'mudar a meta', 'apagar conta fixa', 'mudar a conta fixa', 'comparar', 'não', 'sim', 'desfazer', 'meu nome é', 'meu cartão fecha', 'paguei a fatura', 'qual', 'maior gasto', 'resumo', 'zerar', ''];
const VALOR = ['45', '45 reais', '45 e 90', 'mil', '2 mil e 500', 'um milhão', '1.234,56', 'R$ 0,50', 'zero', '10 dólares', 'metade', '', ''];
const COISA = ['no mercado', 'da luz', 'do aluguel', 'na padaria', 'para a viagem', 'na poupança', 'da poupança', 'do cartão', 'da fatura', 'de salário', 'para João', 'com gás', 'da netflix', 'a tv', 'o último', 'dia 25 e vence dia 5', 'constructor', '<b>x</b>', '"; drop', '🙂', ''];
const QUANDO = ['hoje', 'ontem', 'amanhã', 'dia 31', 'dia 5', 'todo dia 31', 'toda sexta', 'em 3 vezes', '10x de 50', 'no crédito', 'no pix', 'no débito automático', 'por 3 meses', 'até março', 'para 100', 'para dia 20', 'para crédito', 'no mês passado', 'em fevereiro', 'esta semana', 'segunda', '29 de fevereiro', 'e 30 na farmácia', '', ''];
const RESP = ['sim', 'sim', 'sim', 'sim', 'não', 'foi tudo', 'dia 5', '50 reais', 'pular', 'categoria lazer', 'em 2 vezes', 'ontem', 'é receita', 'sem meta', 'com ípsilon', 'cancelar'];
const erros = new Map(), falha = (k, f) => { if (!erros.has(k)) erros.set(k, f); };
let n = 0;
for (let k = 0; k < N; k++) {
  let dia = new Date(2027 + R(3), R(12), 1 + R(31), R(24)), grava = true;
  const a = new Assistente(null, () => grava, () => dia); let copia = null, trilha = [];
  const diz = f => {
    trilha.push(f); n++; const antes = JSON.stringify(a.d), confirma = a.pend && a.pend.fazer, titulo = a.pend && a.pend.titulo; let r;
    try { r = a.ouvir(f); } catch (e) { falha('quebrou: ' + e.message, trilha.slice(-4)); return; }
    if (!r || typeof r.fala !== 'string' || !r.fala || /undefined|NaN|null|\[object|Infinity|Invalid/.test(r.fala)) falha('resposta ruim: ' + (r && r.fala), trilha.slice(-4));
    const mudou = JSON.stringify(a.d) !== antes;
    if (mudou && !confirma) falha('gravou sem confirmação', trilha.slice(-3));
    if (mudou && !grava) falha('mudou apesar de a gravação falhar', trilha.slice(-3));
    if (r.gravou) {
      // Gravou: abrir o aplicativo de novo agora não pode mudar nada.
      const x = JSON.stringify(a.d); a.gerarFixas(); if (JSON.stringify(a.d) !== x) falha('reabrir mudou os dados', trilha.slice(-4));
      // Mexer em uma conta que se repete só vale para o que ainda não aconteceu.
      if (titulo && /conta fixa/i.test(titulo)) { const h = I.iso(a.hoje), y = JSON.stringify(a.d.lancamentos.filter(l => (l.compra || l.data) < h || l.pago)); if (JSON.stringify(JSON.parse(antes).lancamentos.filter(l => (l.compra || l.data) < h || l.pago)) !== y) falha('conta fixa mudou o passado', trilha.slice(-4)); }
    }
    if (r.gravou && a.pend && confirma && a.pend.fazer === confirma) falha('proposta ficou presa', trilha.slice(-3));
  };
  if (R(2)) ['meu cartão fecha dia ' + (1 + R(31)) + ' e vence dia ' + (1 + R(31)), 'sim', 'quero juntar 5 mil para a viagem até julho', 'sim', 'aluguel de 1500 todo dia 31', 'sim', 'netflix 40 todo dia ' + (1 + R(31)) + ' no crédito', 'sim', 'conta de luz de 150 vence dia 20', 'sim'].forEach(diz);
  for (let i = 0; i < 25; i++) {
    if (!R(6)) diz(um(['apagar conta fixa ', 'mudar a conta fixa ', 'mudar a conta fixa ']) + um(['netflix', 'aluguel', 'último']) + um([' para 70 reais', '', ' para 90']));
    else if (!R(8)) diz('estorno de ' + (1 + R(3000)) + ' reais da loja no crédito');
    else diz([um(VERBO), um(VALOR), um(COISA), um(QUANDO)].filter(Boolean).join(' ') || 'oi');
    for (let j = 0; a.pend && j < 6; j++) { grava = R(12) > 0; diz(um(RESP)); grava = true; }
    a.pend = null;
    if (!R(4)) { dia = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate() + R(45), R(24)); a.gerarFixas(); }
    if (!R(9)) copia = JSON.stringify(a.d);
    if (copia && !R(12)) { a.proporRestauracao(copia); if (!a.pend) falha('recusou a própria cópia', trilha.slice(-4)); else diz('sim'); }
    if (!validaCopia(JSON.parse(JSON.stringify(a.d)))) falha('dados inválidos', trilha.slice(-4));
    // Contas que têm de fechar entre as telas.
    const h = I.iso(dia), ym = h.slice(0, 7), fim = I.iso(new Date(dia.getFullYear(), dia.getMonth() + 1, 0)), prox = I.somaMes(ym + '-01', 1).slice(0, 7);
    try {
      const p = a.painel(ym, true), q = a.painel(ym), d = a.diario(ym, true);
      if (p.final !== a.saldoEm(fim)) falha('previsto do mês diferente do saldo na data', trilha.slice(-4));
      if (d[d.length - 1].prev !== p.final) falha('gráfico diferente do painel', trilha.slice(-4));
      if (a.painel(prox, true).inicial !== p.final) falha('um mês não emenda no outro', trilha.slice(-4));
      if (q.final !== a.saldo() + a.d.lancamentos.filter(l => l.pago && l.data > fim).reduce((s, l) => s + (l.tipo === 'receita' || l.tipo === 'resgatar' ? -l.valor : l.valor), 0)) falha('saldo diferente do painel', trilha.slice(-4));
      if (a.faturas().some(f => f.total <= 0 && f.vence < h)) falha('fatura vencida sem nada a pagar', trilha.slice(-4));
      for (const t of Object.values(a.lembretes()).concat(a.alertas().map(x => x.texto), a.csv(), a.metas().map(m => a.contaMeta(m)))) if (/undefined|NaN|null|\[object|Infinity/.test(t)) falha('texto ruim', t.slice(0, 200));
    } catch (e) { falha('cálculo quebrou: ' + e.message, trilha.slice(-4)); }
  }
}
// Todo dia de 4 anos, com ano bissexto: as datas faladas existem e caem do lado certo.
for (let d = new Date(2027, 0, 1); d.getFullYear() < 2031; d = I.somaDia(d, 1)) for (const f of ['hoje', 'ontem', 'amanhã', 'dia 31', 'dia 1', 'dia 29', '31 de janeiro', '29 de fevereiro', 'na sexta', 'sexta que vem', 'semana passada', 'mês que vem', 'há 40 dias'])
  for (const fut of [false, true]) {
    const r = I.acharData(I.norm(f), d, fut), h = I.iso(d); n++;
    if (!r || I.iso(I.deIso(r.data)) !== r.data) { falha('data ruim: ' + f, h); continue; }
    if (/^(dia|31|29|na)/.test(f) && (fut ? r.data < h : r.data > h)) falha('data do lado errado: ' + f + ' ' + fut, [h, r.data]);
  }
console.log(n + ' verificações, ' + erros.size + ' tipos de falha');
for (const [k, f] of erros) console.log('- ' + k + '\n    ' + JSON.stringify(f));
process.exitCode = erros.size ? 1 : 0;
