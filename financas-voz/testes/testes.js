const t = require('node:test'), a = require('node:assert');
const I = require('../app/src/main/assets/interprete.js'), { Assistente, valido } = require('../app/src/main/assets/assistente.js');
const HOJE = new Date(2026, 11, 23); // quarta-feira
const novo = d => { const s = { grav: 0 }; s.a = new Assistente(d, () => { s.grav++; return s.falha ? false : true; }, () => HOJE); s.f = (...x) => x.map(y => s.a.ouvir(y)).pop(); return s; };

t('números por extenso', () => {
  for (const [e, s] of [['mil e duzentos reais', '1200 reais'], ['2 mil e 500', '2500'], ['três mil', '3000'], ['cento e vinte e três', '123'], ['quarenta e cinco e noventa', '45 e 90'],
    ['uma tv de dois mil e quatrocentos', 'uma tv de 2400'], ['vinte e um', '21'], ['1,5 mil', '1500'], ['mil', '1000'], ['quinze e cinquenta', '15 e 50'], ['R$45,90', 'R$ 45,90'], ['mil quinhentos e trinta e dois', '1532'], ['1.500', '1.500']])
    a.equal(I.numerizar(e), s, e);
});
t('valores', () => {
  for (const [e, v] of [['R$ 45,90', 4590], ['45 reais e 90 centavos', 4590], ['45 e 90', 4590], ['1.500', 150000], ['1.500,50', 150050], ['90 centavos', 90], ['2 cafés por 15 reais', 1500], ['2 cafés 15', 1500], ['2400', 240000], ['10 reais e 5 centavos', 1005], ['0', null], ['45 reais', 4500], ['um real', 100]]) {
    const r = I.acharValor(I.norm(I.numerizar(e))); a.equal(r && r.valor, v, e);
  }
});
t('lançamentos falados', () => {
  const c = [
    ['Gastei 45 reais e 90 no mercado no Pix ontem', { tipo: 'despesa', valor: 4590, data: '2026-12-22', pagamento: 'Pix', descricao: 'Mercado', categoria: 'Mercado', pago: true }],
    ['gastei trinta e dois reais na padaria', { valor: 3200, descricao: 'Padaria', categoria: 'Alimentação', data: '2026-12-23' }],
    ['recebi 3 mil de salário', { tipo: 'receita', valor: 300000, categoria: 'Salário', descricao: 'Salário' }],
    ['comprei uma TV de 2400 em 10 vezes no cartão', { valor: 240000, parcelas: 10, pagamento: 'Crédito', descricao: 'TV', categoria: 'Eletrônicos' }],
    ['comprei um celular em 10 vezes de 240 reais', { valor: 240000, parcelas: 10, descricao: 'Celular' }],
    ['conta de luz de 180 reais vence dia 10', { valor: 18000, data: '2027-01-10', pago: false, descricao: 'Luz', categoria: 'Moradia' }],
    ['aluguel de 1500 todo dia 5', { valor: 150000, fixa: 5, data: '2027-01-05', descricao: 'Aluguel', pago: false }],
    ['100 reais de gasolina no posto Shell no débito', { valor: 10000, pagamento: 'Débito', descricao: 'Gasolina no posto Shell', categoria: 'Transporte' }],
    ['paguei 80 reais na farmácia dia 15', { valor: 8000, data: '2026-12-15', categoria: 'Saúde' }],
    ['gastei 50 no cinema sábado', { valor: 5000, data: '2026-12-19', categoria: 'Lazer', descricao: 'Cinema' }],
    ['gastei 20 reais com açaí em 3 de março', { valor: 2000, data: '2026-03-03', descricao: 'Açaí' }],
    ['paguei 200 reais para o João pelo conserto', { valor: 20000, descricao: 'João pelo conserto', categoria: 'Outros' }],
    ['paguei 200 de salário da diarista', { tipo: 'despesa', categoria: 'Moradia' }],
    ['Netflix 55 e 90 todo mês dia 12', { valor: 5590, fixa: 12, descricao: 'Netflix', categoria: 'Lazer' }],
    ['gastei 60 reais em 2 pizzas', { valor: 6000, descricao: '2 pizzas' }]
  ];
  for (const [f, e] of c) { const r = I.interpretar(f, HOJE); a.ok(r.lanc, f + ' => ' + r.acao); for (const k in e) a.equal(r.lanc[k], e[k], f + ' / ' + k); }
});
t('só grava depois do sim', () => {
  const s = novo(); a.match(s.f('gastei 45 reais no mercado').fala, /Confirma\?/); a.equal(s.grav, 0); a.equal(s.a.d.lancamentos.length, 0);
  s.f('não'); a.equal(s.grav, 0);
  a.ok(s.f('gastei 45 reais no mercado', 'sim').gravou); a.equal(s.a.saldo(), -4500);
  s.f('gastei 10 no uber'); const r = s.f('sim, mas o valor foi 20 reais'); a.ok(!r.gravou); a.match(r.fala, /R\$ 20,00/);
  a.ok(!s.f('blá blá').gravou); s.f('pode gravar'); a.equal(s.a.saldo(), -6500);
});
t('correções antes de gravar', () => {
  const s = novo(); s.f('gastei 45 no mercado', 'não, foi 50 reais', 'foi ontem no pix', 'categoria casa da praia', 'nome feira do bairro', 'isso mesmo');
  const l = s.a.d.lancamentos[0]; a.equal(l.valor, 5000); a.equal(l.data, '2026-12-22'); a.equal(l.pagamento, 'Pix'); a.equal(l.descricao, 'Feira do bairro');
});
t('pergunta valor que faltou', () => { const s = novo(); a.match(s.f('gastei no mercado').fala, /valor/); s.f('trinta e sete e cinquenta', 'sim'); a.equal(s.a.d.lancamentos[0].valor, 3750); });
t('parcelas somam o total', () => {
  const s = novo(); s.f('comprei uma TV de 1000 reais em 3 vezes no cartão', 'pular', 'sim'); const l = s.a.d.lancamentos;
  a.deepEqual(l.map(x => x.valor), [33334, 33333, 33333]); a.deepEqual(l.map(x => x.pago), [true, false, false]); a.deepEqual(l.map(x => x.data), ['2026-12-23', '2027-01-23', '2027-02-23']);
});
t('contas: dar baixa, fixas', () => {
  const s = novo(); s.f('conta de luz de 180 reais vence dia 28', 'sim'); a.equal(s.a.saldo(), 0);
  a.match(s.f('paguei a conta de luz').fala, /Marcar Luz/); s.f('sim'); a.equal(s.a.saldo(), -18000); a.equal(s.a.d.lancamentos.length, 1);
  s.f('aluguel de 1500 todo dia 5', 'sim'); a.equal(s.a.abertas().length, 1);
  const s2 = novo(JSON.parse(JSON.stringify(s.a.d))); a.equal(s2.a.abertas().length, 1);
  const fev = new Assistente(JSON.parse(JSON.stringify(s.a.d)), () => true, () => new Date(2027, 1, 1)); a.equal(fev.abertas().length, 3);
  s.f('apagar conta fixa aluguel', 'sim'); a.equal(s.a.abertas().length, 0); a.equal(s.a.d.fixas.length, 0);
});
t('corrigir, apagar, desfazer', () => {
  const s = novo(); s.f('gastei 45 no mercado', 'sim'); s.f('gastei 20 no uber', 'sim');
  s.f('corrigir o último para 25 reais', 'sim'); a.equal(s.a.d.lancamentos[1].valor, 2500);
  s.f('mudar a categoria do mercado para lazer', 'sim'); a.equal(s.a.d.lancamentos[0].categoria, 'Lazer');
  s.f('mudar a data do uber para ontem', 'sim'); a.equal(s.a.d.lancamentos[1].data, '2026-12-22');
  s.f('apagar uber', 'sim'); a.equal(s.a.d.lancamentos.length, 1); s.f('desfazer', 'sim'); a.equal(s.a.d.lancamentos.length, 2);
  s.f('apagar o último', 'sim'); a.equal(s.a.d.lancamentos.length, 1); a.equal(s.a.d.lancamentos[0].descricao, 'Mercado');
  s.f('apagar tudo', 'sim'); a.equal(s.a.d.lancamentos.length, 1); s.f('sim'); a.equal(s.a.d.lancamentos.length, 0);
});
t('limite, saldo, consultas', () => {
  const s = novo(); s.f('meu saldo é 2 mil reais', 'sim'); a.equal(s.a.saldo(), 200000);
  s.f('limite de 800 reais para mercado', 'sim'); a.equal(s.a.d.limites.Mercado, 80000); s.f('gastei 300 no mercado', 'sim');
  a.match(s.f('qual meu saldo').fala, /1\.700,00/); a.match(s.f('quanto gastei este mês').fala, /300,00/); a.match(s.f('quanto gastei com mercado').fala, /300,00 com mercado/);
  a.match(s.f('quanto gastei no mês passado').fala, /0,00 no mês/); a.match(s.f('quanto resta do limite de mercado').fala, /500,00/); a.match(s.f('o que tenho para pagar').fala, /não tem contas/); a.equal(s.a.pend, null);
});
t('falha ao gravar não altera nada nem diz que gravou', () => { const s = novo(); s.falha = true; const r = s.f('gastei 45 no mercado', 'sim'); a.ok(!r.gravou); a.match(r.fala, /Não consegui/); a.equal(s.a.d.lancamentos.length, 0); });
t('cópia de segurança', () => {
  const s = novo(); s.f('gastei 45 no mercado', 'sim'); const c = JSON.stringify(s.a.d); a.ok(valido(JSON.parse(c)));
  s.f('apagar o último', 'sim'); s.a.proporRestauracao(c); s.f('sim'); a.equal(s.a.d.lancamentos.length, 1);
  a.match(s.a.proporRestauracao('{"versao":1}').fala, /não é uma cópia/); a.match(s.a.proporRestauracao('x').fala, /não é uma cópia/);
});
t('nome da pessoa', () => {
  for (const [f, e] of [['meu nome é maria da silva', 'Maria da Silva'], ['Me chamo João', 'João'], ['pode me chamar de Ana', 'Ana'], ['mudar meu nome para José Carlos', 'José Carlos'], ['meu nome é R A Y', 'Ray'], ['meu nome é erre a ípsilon A', 'Raya'], ['Meu nome Pedro', 'Pedro'], ['meu nome é Édson', 'Édson']])
    { const s = novo(); s.f(f); a.equal(s.a.pend && s.a.pend.nome, e, f); }
  const s = novo(); s.f('meu nome é Raiane'); a.equal(s.grav, 0); a.equal(s.a.d.nome, ''); s.f('não, é R A Y A N E'); a.equal(s.a.pend.nome, 'Rayane'); s.f('sim'); a.equal(s.a.d.nome, 'Rayane');
  s.f('meu nome é Bia', 'não'); a.equal(s.a.d.nome, 'Rayane'); s.f('apagar tudo', 'sim', 'sim'); a.equal(s.a.d.nome, 'Rayane'); s.f('desfazer', 'não');
  s.f('apagar meu nome', 'sim'); a.equal(s.a.d.nome, '');
});
t('dados da versão 1.0, sem nome, continuam valendo', () => {
  const s = novo(); s.f('gastei 45 no mercado', 'sim'); const v = JSON.parse(JSON.stringify(s.a.d)); delete v.nome; a.ok(valido(v));
  const s2 = novo(v); s2.f('meu nome é Ana', 'sim'); a.equal(s2.a.d.lancamentos.length, 1); a.equal(s2.a.d.nome, 'Ana');
});
t('saldo inicial, percentuais e alertas', () => {
  const s = novo(); s.f('meu saldo inicial é 1000 reais', 'sim'); a.equal(s.a.inicial('2026-12'), 100000);
  let r = s.f('gastei 500 no mercado', 'sim'); a.ok(!r.alerta); a.equal(s.a.alertas().length, 0);
  let p = s.a.painel('2026-12'); a.equal(p.pInicial, 0.5); a.equal(p.pFinal, 1); a.equal(p.final, s.a.saldo());
  a.match(s.f('qual o percentual de gastos').fala, /50% do saldo inicial e 100% do saldo atual/);
  r = s.f('gastei 300 no aluguel', 'sim'); a.match(r.fala, /80% do saldo inicial/);
  r = s.f('gastei 200 no uber', 'sim'); a.ok(!r.alerta, 'gastar exatamente o saldo inicial não é passar'); a.equal(s.a.painel('2026-12').pFinal, null);
  s.f('recebi 900 de salário', 'sim'); r = s.f('gastei 50 no cinema', 'sim'); a.match(r.fala, /passaram do saldo inicial em R\$ 50,00/);
  r = s.f('gastei 10 no cinema', 'sim'); a.ok(!r.alerta, 'não repete o mesmo alerta');
  a.match(s.f('quais são os alertas').fala, /passaram do saldo inicial em R\$ 60,00/);
  s.f('meu saldo inicial é 5 mil', 'sim'); a.equal(s.a.inicial('2026-12'), 500000); a.equal(s.a.saldo(), 500000 + 90000 - 106000); a.equal(s.a.alertas().length, 0);
});
t('saldo inicial zerado não gera percentual', () => { const s = novo(); s.f('gastei 50 no mercado', 'sim'); const p = s.a.painel('2026-12'); a.equal(p.pInicial, null); a.equal(p.pFinal, null); a.match(s.a.alertas()[0].texto, /negativo/); a.match(s.f('qual a porcentagem de gastos').fala, /Não dá/); });
t('saldo passa de um mês para o outro', () => {
  const s = novo(); s.f('gastei 100 no mercado em 10 de novembro', 'sim'); s.f('meu saldo é 900 reais', 'sim'); s.f('gastei 50 no uber', 'sim');
  a.equal(s.a.inicial('2026-11'), 100000); a.equal(s.a.painel('2026-11').final, 90000); a.equal(s.a.inicial('2026-12'), 90000);
  const d = s.a.diario('2026-12'); a.equal(d.length, 23); a.equal(d[21].saldo, 90000); a.equal(d[22].saldo, 85000); a.equal(s.a.diario('2026-11').length, 30);
});
t('contas atrasadas, vencendo e previsão', () => {
  const s = novo(); s.f('meu saldo inicial é 100 reais', 'sim'); a.equal(s.a.previsao(), null); s.f('conta de luz de 180 reais vence dia 25', 'sim');
  a.equal(s.a.previsao(), -8000); a.deepEqual(s.a.alertas().map(x => x.chave), ['inicialPrev', 'vence', 'previsao']);
  const dep = new Assistente(JSON.parse(JSON.stringify(s.a.d)), () => true, () => new Date(2026, 11, 28)); a.equal(dep.alertas()[0].chave, 'atrasada');
});
t('saudação pela hora', () => {
  for (const [h, e] of [[4, 'Boa noite'], [5, 'Bom dia'], [12, 'Boa tarde'], [18, 'Boa noite']]) { const x = new Assistente(null, () => true, () => new Date(2026, 11, 23, h)); a.equal(x.saudacao(), e); }
});
const lanc = f => { const r = I.interpretar(f, HOJE); a.ok(r.lanc, f + ' => ' + r.acao); return r.lanc; };
t('agendamentos falados', () => {
  const c = [
    ['agendar pagamento de 300 reais do dentista para dia 15', { tipo: 'despesa', valor: 30000, data: '2027-01-15', pago: false, descricao: 'Dentista', categoria: 'Saúde' }],
    ['programar recebimento de 1000 reais do cliente João para 20 de janeiro', { tipo: 'receita', valor: 100000, data: '2027-01-20', pago: false, descricao: 'Cliente João' }],
    ['agende um Pix de 200 reais para a Maria na sexta-feira', { valor: 20000, data: '2026-12-25', pagamento: 'Pix', pago: false, descricao: 'Maria' }],
    ['agendar hoje 50 reais de gás', { data: '2026-12-23', pago: false }],
    ['vou receber 500 reais de aluguel amanhã', { tipo: 'receita', data: '2026-12-24', pago: false }],
    ['agendar pagamento de 80 reais da farmácia', { semData: true, valor: 8000 }],
    ['marcar pagamento de 90 reais da escola para dia 28', { data: '2026-12-28', pago: false, descricao: 'Escola' }],
    ['faxina de 150 reais toda sexta-feira', { data: '2026-12-25', rec: { u: 'd', n: 7 }, descricao: 'Faxina', pago: false }],
    ['pagar 100 reais de terapia a cada 15 dias', { rec: { u: 'd', n: 15 }, data: '2026-12-23', descricao: 'Terapia' }],
    ['seguro do carro de 1200 reais todo ano em 10 de março', { rec: { u: 'm', n: 12 }, data: '2027-03-10', valor: 120000 }],
    ['curso de 200 reais todo dia 10 por 6 meses', { rec: { u: 'm', n: 1, vezes: 6 }, fixa: 10, data: '2027-01-10', descricao: 'Curso' }],
    ['aluguel de 1500 todo dia 5 a partir de março', { fixa: 5, data: '2027-03-05' }],
    ['academia de 90 reais todo mês até junho', { rec: { u: 'm', n: 1, ate: '2027-06-30' }, fixa: 23, data: '2026-12-23' }],
    ['internet de 120 reais todo dia 8 no débito automático', { auto: true, pagamento: 'Débito', fixa: 8, descricao: 'Internet' }],
    ['iptu de 400 reais a cada 2 meses a partir do dia 10', { rec: { u: 'm', n: 2 }, data: '2027-01-10', fixa: 10 }],
    ['gastei 100 reais no mercado', { rec: null, auto: false, semData: false, pago: true }],
    ['gastei 60 reais com débito no posto', { pagamento: 'Débito', auto: false, pago: true }]
  ];
  for (const [f, e] of c) { const l = lanc(f); for (const k in e) a.deepEqual(l[k], e[k], f + ' / ' + k); }
});
t('pergunta o dia quando falta', () => {
  const s = novo(); a.match(s.f('agendar pagamento de 80 reais da farmácia').fala, /Para que dia/); a.match(s.f('blá').fala, /Não entendi o dia/);
  a.match(s.f('dia 30').fala, /a pagar 30 de dezembro. Confirma/); a.equal(s.grav, 0); a.equal(s.f('sim').fala.slice(0, 9), 'Agendado.'); a.equal(s.a.d.lancamentos[0].pago, false);
});
t('agendados entram nos saldos sem mexer no saldo atual', () => {
  const s = novo(); s.f('meu saldo inicial é 1000 reais', 'sim'); s.f('agendar pagamento de 300 reais do dentista para dia 28', 'sim'); s.f('programar recebimento de 500 reais do cliente para dia 10 de janeiro', 'sim');
  a.equal(s.a.saldo(), 100000); const d = s.a.painel('2026-12', true), j = s.a.painel('2027-01', true);
  a.deepEqual([d.inicial, d.aPagar, d.final], [100000, 30000, 70000]); a.deepEqual([j.inicial, j.aReceber, j.final], [70000, 50000, 120000]); a.equal(s.a.painel('2026-12').final, 100000);
  a.equal(s.a.saldoEm('2026-12-27'), 100000); a.equal(s.a.saldoEm('2026-12-28'), 70000);
  const x = s.a.diario('2026-12', true); a.equal(x.length, 31); a.equal(x[22].saldo, 100000); a.equal(x[27].saldo, 70000); a.equal(x[30].saldo, d.final); a.equal(s.a.diario('2027-01', true)[30].saldo, j.final);
  a.match(s.f('qual o saldo previsto para janeiro').fala, /31 de janeiro de 2027 será de R\$ 1\.200,00/); a.match(s.f('qual vai ser meu saldo no fim do mês').fala, /700,00/); a.match(s.f('quanto tenho a receber').fala, /500,00 a receber/); a.match(s.f('o que está agendado').fala, /300,00/);
  s.f('paguei o dentista', 'sim'); a.equal(s.a.saldo(), 70000); a.equal(s.a.painel('2026-12', true).final, 70000);
});
t('repetições chegam a qualquer mês e respeitam o fim', () => {
  const s = novo(); s.f('curso de 200 reais todo dia 10 por 6 meses', 'sim'); s.f('faxina de 100 reais toda sexta-feira', 'sim');
  const p = ym => s.a.painel(ym, true).plano; const cur = ym => p(ym).filter(l => l.descricao === 'Curso').length;
  a.deepEqual(['2026-12', '2027-01', '2027-06', '2027-07'].map(cur), [0, 1, 1, 0]); a.equal(p('2027-03').filter(l => l.descricao === 'Faxina').length, 4);
  a.equal(s.a.saldoEm('2027-12-31') , -(6 * 20000 + 10000 * 54));
  const d2 = JSON.parse(JSON.stringify(s.a.d)); a.ok(valido(d2)); const dep = new Assistente(d2, () => true, () => new Date(2027, 6, 1)); a.equal(dep.d.fixas.length, 1); a.equal(dep.abertas().filter(l => l.descricao === 'Curso').length, 6);
  a.equal(dep.saldoEm('2027-12-31'), -(6 * 20000 + 10000 * 54));
});
t('dia 31 não se perde nos meses curtos', () => { const s = novo(); s.f('aluguel de 100 todo dia 31', 'sim'); a.deepEqual(['2027-02', '2027-03', '2027-04'].map(m => s.a.painel(m, true).plano[0].data), ['2027-02-28', '2027-03-31', '2027-04-30']); });
t('atrasada pesa no mês corrente, uma vez só', () => {
  const s = novo(); s.f('conta de luz de 100 reais vence dia 28', 'sim'); const dep = new Assistente(JSON.parse(JSON.stringify(s.a.d)), () => true, () => new Date(2027, 0, 10));
  a.equal(dep.painel('2027-01', true).aPagar, 10000); a.equal(dep.painel('2026-12', true).aPagar, 0); a.equal(dep.painel('2027-02', true).inicial, -10000);
});
t('baixa automática no dia', () => {
  const s = novo(); s.f('internet de 120 reais todo dia 28 no débito automático', 'sim'); a.equal(s.a.saldo(), 0);
  let g = 0; const dep = new Assistente(JSON.parse(JSON.stringify(s.a.d)), () => { g++; return true; }, () => new Date(2026, 11, 28)); a.equal(dep.saldo(), -12000); a.equal(g, 1); a.ok(dep.alertas().some(x => x.chave === 'baixas'));
  const falha = new Assistente(JSON.parse(JSON.stringify(s.a.d)), () => false, () => new Date(2026, 11, 28)); a.equal(falha.saldo(), 0);
});
t('adiar e mudar valor da conta fixa', () => {
  const s = novo(); s.f('conta de luz de 100 reais vence dia 28', 'sim'); s.f('adiar a luz para dia 5', 'sim'); a.equal(s.a.d.lancamentos[0].data, '2027-01-05');
  s.f('aluguel de 1500 todo dia 5', 'sim'); s.f('mudar o valor da conta fixa aluguel para 1600', 'sim'); a.equal(s.a.d.fixas[0].valor, 160000); a.equal(s.a.painel('2027-01', true).aPagar, 170000); a.equal(s.a.painel('2027-05', true).aPagar, 160000);
});
t('conta fixa gravada na versão 1.1 continua funcionando', () => {
  const v = { versao: 1, seq: 9, base: 0, limites: {}, nome: '', lancamentos: [], fixas: [{ id: 1, tipo: 'despesa', descricao: 'Aluguel', categoria: 'Moradia', pagamento: null, valor: 1000, dia: 5, proximo: '2027-02' }] };
  a.ok(valido(v)); const s = novo(v); a.equal(s.a.d.fixas[0].proximo, '2027-02-05'); a.equal(s.a.painel('2027-03', true).aPagar, 1000); a.ok(valido(s.a.d));
});
t('alerta do dia em que o saldo fica negativo e lembretes', () => {
  const s = novo(); s.f('meu saldo é 100 reais', 'sim'); const r = s.f('agendar pagamento de 300 reais do dentista para dia 28', 'sim'); a.match(r.fala, /negativo em 28 de dezembro: -R\$ 200,00/);
  const l = s.a.lembretes(); a.match(l['2026-12-27'], /^Amanhã: Dentista R\$ 300,00/); a.match(l['2026-12-28'], /^Hoje: Dentista/); a.equal(Object.keys(l).length, 2);
});
t('grafia do nome: letra dita, soletrada ou escolhida', () => {
  for (const [f, e] of [['meu nome é Taiane com ípsilon', 'Tayane'], ['meu nome é Taiane com Y', 'Tayane'], ['meu nome é Danieli com y', 'Daniely'], ['meu nome é Carina com ka', 'Karina'], ['meu nome é Valter com dáblio', 'Walter'], ['meu nome é Luís com z', 'Luíz'],
    ['meu nome é soletrando T A Y A N E', 'Tayane'], ['meu nome é TA Y ANE', 'Tayane'], ['meu nome é tê a ípsilon a N E', 'Tayane'], ['meu nome é Taiane com y no lugar do i', 'Tayane'], ['meu nome é Ana Maria', 'Ana Maria'], ['meu nome é Maria e José', 'Maria e José'], ['meu nome é José de Sá', 'José de Sá']]) { const s = novo(); s.f(f); a.equal(s.a.pend && s.a.pend.nome, e, f); }
  for (const c of ['com ípsilon', 'não, com ípsilon', 'é com ípsilon', 'se escreve com y', 'é escrito com y', 'troca o i por y', 'y no lugar do i', 'não, é T A Y A N E', 'soletrando T A Y A N E']) { const s = novo(); s.f('meu nome é Taiane', c); a.equal(s.a.pend.nome, 'Tayane', c); a.equal(s.grav, 0); s.f('sim'); a.equal(s.a.d.nome, 'Tayane'); }
  const s = novo(); s.f('meu nome é Taiane'); a.match(s.f('Taiane').fala, /de novo/); a.match(s.f('com xis').fala, /Soletre/); a.equal(s.a.pend.nome, 'Taiane'); s.f('sim');
  s.f('meu nome é com ípsilon', 'sim'); a.equal(s.a.d.nome, 'Tayane'); a.ok(I.grafias('Taiane').includes('Tayane')); a.deepEqual(I.grafias('Ana'), []);
});

const cartao = () => { const s = novo(); s.f('meu saldo inicial é 3000 reais', 'sim', 'meu cartão fecha dia 28 e vence dia 5', 'sim'); return s; };
t('cartão: fatura certa para cada dia de compra', () => {
  const s = cartao(); a.deepEqual(s.a.d.cartao, { fecha: 28, vence: 5 });
  a.deepEqual(['2026-12-27', '2026-12-28', '2027-01-01', '2027-01-27', '2027-02-28'].map(x => s.a.faturaDe(x)), ['2027-01-05', '2027-02-05', '2027-02-05', '2027-02-05', '2027-04-05']);
  s.a.d.cartao = { fecha: 3, vence: 10 }; a.deepEqual(['2026-12-02', '2026-12-03'].map(x => s.a.faturaDe(x)), ['2026-12-10', '2027-01-10']); a.equal(s.a.fechaDe('2027-01-10'), '2027-01-03');
  s.a.d.cartao = { fecha: 31, vence: 7 }; a.equal(s.a.faturaDe('2027-02-27'), '2027-03-07'); a.equal(s.a.faturaDe('2027-02-28'), '2027-04-07');
  a.ok(valido(s.a.d)); a.ok(!valido({ ...s.a.d, cartao: { fecha: 0, vence: 5 } }));
});
t('cartão: compra só sai do saldo quando a fatura é paga', () => {
  const s = cartao(); a.match(s.f('gastei 200 no mercado no crédito').fala, /fatura de 5 de janeiro/); s.f('sim', 'comprei um tênis de 300 reais em 3 vezes no cartão', 'sim');
  a.equal(s.a.saldo(), 300000); a.equal(s.a.saldoEm('2027-01-05'), 270000); a.equal(s.a.saldoEm('2027-03-05'), 250000);
  a.match(s.f('quanto gastei com mercado').fala, /200,00/); a.match(s.f('quanto gastei este mês').fala, /300,00 neste mês, sendo R\$ 300,00 no cartão/);
  a.match(s.f('quanto está a fatura do cartão').fala, /aberta está em R\$ 300,00/); a.match(s.f('quantas parcelas faltam').fala, /Tênis: faltam 3 parcelas, R\$ 300,00/);
  a.equal(s.a.agenda('2027-01-31').filter(l => l.fatura).length, 1); a.match(s.a.lembretes()['2027-01-05'], /Fatura do cartão R\$ 300,00/);
  a.match(s.f('paguei a fatura do cartão').fala, /Pagar R\$ 300,00 da fatura/); s.f('sim'); a.equal(s.a.saldo(), 270000); a.equal(s.a.faturas().length, 2); a.equal(s.a.painel('2026-12').saidas, 30000);
  a.match(s.f('quanto gastei este mês').fala, /300,00 neste mês/); a.ok(valido(s.a.d));
});
t('cartão: pagamento em parte, a mais e sem compras', () => {
  let s = cartao(); s.f('gastei 200 no mercado no crédito', 'sim', 'gastei 100 no uber no crédito', 'sim'); a.match(s.f('paguei 250 reais da fatura').fala, /deixar R\$ 50,00/); s.f('sim');
  a.equal(s.a.saldo(), 275000); a.equal(s.a.faturas()[0].total, 5000);
  s = cartao(); s.f('gastei 200 no mercado no crédito', 'sim'); a.match(s.f('paguei a fatura do cartão de 230 reais').fala, /30,00 a mais/); s.f('sim'); a.equal(s.a.saldo(), 277000);
  s = cartao(); s.f('gastei 200 no mercado no crédito', 'sim', 'estorno de 50 reais do mercado no crédito', 'sim'); a.equal(s.a.faturas()[0].total, 15000); s.f('paguei a fatura', 'sim'); a.equal(s.a.saldo(), 285000);
  a.match(s.f('paguei a fatura').fala, /Não há compras/); a.equal(s.a.pend, null);
  s = novo(); s.f('gastei 200 no mercado no crédito', 'pular', 'sim'); a.equal(s.a.saldo(), -20000); a.match(s.f('paguei a fatura do cartão de 200 reais').fala, /duas vezes/);
  s = novo(); a.match(s.f('paguei a fatura da internet de 100 reais').fala, /Fatura da internet/);
});
t('cartão: pergunta os dias na primeira compra e continua', () => {
  const s = novo(); a.match(s.f('gastei 200 no mercado no crédito').fala, /fecha e que dia vence/); a.match(s.f('fecha dia 25 e vence dia 5').fala, /fecha no dia 25 e vence no dia 5/); a.equal(s.grav, 0);
  const r = s.f('sim'); a.match(r.fala, /Cartão gravado. Despesa de R\$ 200,00.*fatura de 5 de janeiro.*Confirma/); a.equal(s.a.d.lancamentos.length, 0); s.f('sim'); a.equal(s.a.d.lancamentos[0].data, '2027-01-05');
  const s2 = novo(); s2.f('gastei 200 no mercado no crédito', 'fecha dia 25'); a.match(s2.f('dia 5').fala, /25 e vence no dia 5/); const s3 = novo(); s3.f('gastei 200 no mercado no crédito', 'vence dia 10', 'sim', 'sim'); a.deepEqual(s3.a.d.cartao, { fecha: 3, vence: 10 });
  s3.f('muda o vencimento do cartão para dia 15', 'sim'); a.deepEqual(s3.a.d.cartao, { fecha: 3, vence: 15 }); a.equal(s3.a.d.lancamentos[0].data, '2027-01-15');
});
t('cartão: parcelas antigas, fixas, correções e limite', () => {
  const s = novo(); s.f('comprei uma TV de 1000 reais em 3 vezes no cartão', 'pular', 'sim'); a.equal(s.a.saldo(), -33334); s.f('meu cartão fecha dia 28 e vence dia 5', 'sim'); a.equal(s.a.saldo(), -33334);
  a.deepEqual(s.a.d.lancamentos.map(l => l.data), ['2026-12-23', '2027-02-05', '2027-03-05']);
  const f = cartao(); f.f('Netflix 50 todo mês dia 12 no cartão', 'sim'); a.equal(f.a.painel('2027-02', true).aPagar, 5000); a.equal(f.a.painel('2027-04', true).aPagar, 5000); a.equal(f.a.painel('2027-01', true).aPagar, 0);
  const dep = new Assistente(JSON.parse(JSON.stringify(f.a.d)), () => true, () => new Date(2027, 1, 1)); a.equal(dep.faturas()[0].total, 5000);
  const c = cartao(); c.f('gastei 200 no mercado no pix', 'sim', 'mudar o pagamento do último para crédito', 'sim'); a.equal(c.a.saldo(), 300000); c.f('mudar o pagamento do último para pix', 'sim'); a.equal(c.a.saldo(), 280000); a.equal(c.a.d.lancamentos[0].data, '2026-12-23');
  c.f('comprei uma TV de 1000 reais em 2 vezes no cartão', 'sim', 'corrigir o último para 900 reais', 'sim'); a.deepEqual(c.a.d.lancamentos.slice(1).map(l => l.valor), [45000, 45000]); a.match(c.f('apagar o último').fala, /as 2 parcelas de TV/); c.f('sim'); a.equal(c.a.d.lancamentos.length, 1);
  c.f('limite de 100 reais para lazer', 'sim'); a.match(c.f('gastei 150 no cinema no crédito', 'sim').fala, /Lazer passou do limite em R\$ 50,00/);
});
t('vários lançamentos na mesma frase', () => {
  const ok = [['gastei 45 no mercado e 30 na farmácia', ['Mercado 4500', 'Farmácia 3000']], ['gastei quarenta e cinco no mercado e trinta e dois e cinquenta na farmácia', ['Mercado 4500', 'Farmácia 3250']],
    ['gastei cinquenta reais no mercado e recebi cem do João', ['Mercado 5000', 'João 10000']], ['uber 25 reais, almoço 38 e padaria 12', ['Uber 2500', 'Almoço 3800', 'Padaria 1200']], ['recebi 3000 de salário e 500 de bônus', ['Salário 300000', 'Bônus 50000']],
    ['gastei 10 no café, 20 no lanche e mais 5 com água', ['Café 1000', 'Lanche 2000', 'Água 500']], ['aluguel de 1500 todo dia 5 e condomínio de 400 todo dia 10', ['Aluguel 150000', 'Condomínio 40000']]];
  for (const [f, e] of ok) { const s = novo(); a.match(s.f(f).fala, new RegExp('^' + e.length + ' lançamentos'), f); a.equal(s.grav, 0); s.f('sim'); a.deepEqual(s.a.d.lancamentos.map(l => l.descricao + ' ' + l.valor), e, f); }
  for (const f of ['gastei 32 e 50 na padaria', 'gastei 45 reais e 90 no mercado', 'comprei 2 pães e 3 leites por 20 reais', 'gastei 60 com pizza e refrigerante', 'gastei 100 no mercado e padaria', 'gastei 60 em 2 pizzas e 1 refrigerante', 'gastei 1.234,50 no conserto', 'comprei uma TV de 2400 em 10 vezes no cartão', 'agendar 100 reais de luz para 5 de janeiro', 'gastei 45 reais no mercado e 90 centavos']) a.equal(I.separar(f, HOJE), null, f);
  const s = novo(); s.f('ontem gastei 45 no mercado e 30 na farmácia', 'sim'); a.deepEqual(s.a.d.lancamentos.map(l => l.data), ['2026-12-22', '2026-12-22']); s.f('gastei 1 no café e 2 no pão', 'não'); a.equal(s.a.d.lancamentos.length, 2);
  s.f('conta de luz de 180 vence dia 28', 'sim'); s.f('paguei 180 de luz e 90 de água', 'sim'); a.equal(s.a.abertas().length, 0); a.equal(s.a.d.lancamentos.length, 4); s.f('desfazer', 'sim'); a.equal(s.a.abertas().length, 1);
});
t('pagar só uma parte da conta', () => {
  const s = novo(); s.f('conta de luz de 180 reais vence dia 28', 'sim'); a.match(s.f('paguei 100 reais da conta de luz').fala, /deixar R\$ 80,00 em aberto/); s.f('sim'); a.equal(s.a.saldo(), -10000); a.equal(s.a.abertas()[0].valor, 8000);
  a.match(s.f('paguei metade da conta de luz').fala, /Pagar R\$ 40,00/); a.match(s.f('foi tudo').fala, /Marcar Luz, de R\$ 80,00/); s.f('não');
  a.match(s.f('paguei a luz com 70 reais').fala, /Marcar Luz, de R\$ 70,00/); s.f('sim'); a.equal(s.a.abertas().length, 0); a.equal(s.a.saldo(), -17000);
});
t('poupança não é gasto', () => {
  const s = novo(); s.f('meu saldo inicial é 1000', 'sim');
  for (const f of ['guardei 200 reais na poupança', 'transferi 100 reais para a poupança']) s.f(f, 'sim');
  a.equal(s.a.saldo(), 70000); a.equal(s.a.guardado(), 30000); const p = s.a.painel('2026-12'); a.deepEqual([p.saidas, p.final], [0, 70000]); a.equal(s.a.diario('2026-12')[22].saldo, 70000);
  a.match(s.f('quanto gastei este mês').fala, /R\$ 0,00/); s.f('tirei 50 da poupança', 'sim'); a.equal(s.a.saldo(), 75000); a.match(s.f('quanto tenho na poupança').fala, /250,00/);
  s.f('tenho 3000 na poupança', 'sim'); a.equal(s.a.guardado(), 300000); a.equal(s.a.saldo(), 75000);
  s.f('guardar 100 reais na poupança todo dia 5', 'sim'); a.equal(s.a.saldoEm('2027-01-31'), 65000); a.equal(s.a.painel('2027-01', true).final, 65000); a.equal(s.a.painel('2027-01', true).saidas, 0); a.equal(s.a.diario('2027-01', true)[30].saldo, 65000); a.ok(valido(s.a.d));
});
t('devolução, outra moeda, saque e meta', () => {
  const s = novo(); s.f('estorno de 50 reais do mercado', 'sim'); s.f('Pedro me devolveu 100 reais', 'sim'); a.equal(s.a.saldo(), 15000); a.deepEqual(s.a.d.lancamentos.map(l => l.descricao), ['Estorno mercado', 'Pedro']);
  a.match(s.f('gastei 15 dólares no jogo').fala, /em reais/); a.match(s.f('15 dólares').fala, /Não entendi/); s.f('80 reais', 'sim'); a.equal(s.a.saldo(), 7000);
  const g = s.grav; a.match(s.f('saquei 100 reais no caixa eletrônico').fala, /não muda seu saldo/); a.match(s.f('quero economizar 1000 reais por mês').fala, /que dia do mês/); a.equal(s.a.pend, null); a.equal(s.grav, g);
});
t('o último é o último falado', () => {
  const s = novo(); s.f('aluguel de 1500 todo dia 5', 'sim', 'gastei 45 no mercado', 'sim'); const dep = new Assistente(JSON.parse(JSON.stringify(s.a.d)), () => true, () => new Date(2027, 1, 1));
  a.match(dep.ouvir('corrigir o último para 50 reais').fala, /Em Mercado/);
  const v = JSON.parse(JSON.stringify(s.a.d)); v.lancamentos.forEach(l => { delete l.g; }); a.match(new Assistente(v, () => true, () => new Date(2027, 1, 1)).ouvir('apagar o último').fala, /Mercado/);
});
t('quanto posso gastar por dia', () => {
  const s = novo(); s.f('meu saldo é 900 reais', 'sim'); a.equal(s.a.podeGastar().porDia, 10000); // 9 dias, de 23 a 31
  s.f('conta de luz de 450 reais vence dia 28', 'sim'); a.equal(s.a.podeGastar().porDia, 5000);
  s.f('agendar recebimento de 5000 reais do cliente para dia 31', 'sim'); a.equal(s.a.podeGastar().porDia, 5625); // até o dia 30: 450 / 8
  s.f('aluguel de 1500 todo dia 5', 'sim'); a.match(s.f('quanto posso gastar por dia').fala, /56,25 por dia até 31 de dezembro.*Já separei R\$ 1\.500,00 para as contas até 10 de janeiro/);
  const z = novo(); z.f('meu saldo é 900 reais', 'sim', 'aluguel de 450 todo dia 5', 'sim'); a.equal(z.a.podeGastar().porDia, 5000); z.f('recebo', 'recebimento de 450 todo dia 4', 'sim'); a.equal(z.a.podeGastar().porDia, 10000);
  s.f('agendar pagamento de 2000 do carro para dia 24', 'sim'); a.match(s.f('quanto ainda posso gastar').fala, /não sobra/);
});

t('metas: criar, guardar, acompanhar', () => {
  for (const [f, e] of [['quero juntar 5 mil para a viagem até julho', ['Viagem', 500000, '2027-07-31']], ['criar meta de 5000 reais para viagem ao Chile', ['Viagem ao Chile', 500000, null]], ['meta viagem 5 mil até o fim do ano que vem', ['Viagem', 500000, '2027-12-31']],
    ['quero economizar 2000 reais para comprar uma bicicleta em 10 meses', ['Bicicleta', 200000, '2027-10-23']], ['criar meta de viagem de 5000 reais', ['Viagem', 500000, null]], ['nova meta carro novo 30 mil até dezembro de 2028', ['Carro', 3000000, '2028-12-31']], ['quero guardar 1000 para o Natal até dezembro', ['Natal', 100000, '2026-12-31']]]) {
    const s = novo(); s.f(f); a.ok(s.a.pend && s.a.pend.c, f); a.equal(s.grav, 0); s.f('sim'); const m = s.a.d.metas[0]; a.deepEqual([m.nome, m.alvo, m.prazo || null], e, f); a.ok(valido(s.a.d)); }
  const s = novo(); s.f('meu saldo inicial é 3000', 'sim'); a.match(s.f('quero juntar 5 mil para a viagem até julho').fala, /714,29 por mês/); s.f('sim');
  a.match(s.f('guardei 500 para a viagem').fala, /para a meta Viagem/); a.match(s.f('sim').fala, /Viagem está em 10% da meta, faltam R\$ 4\.500,00/); a.equal(s.a.saldo(), 250000); a.equal(s.a.guardado(), 50000);
  s.f('coloquei 100 na viagem', 'sim', 'guardei 200 na poupança', 'sim'); const id = s.a.d.metas[0].id; a.equal(s.a.naMeta(id), 60000); a.equal(s.a.guardado(), 80000);
  s.f('tirei 50 da viagem', 'sim'); a.equal(s.a.naMeta(id), 55000); s.f('já tenho 1000 reais na meta viagem', 'sim'); a.equal(s.a.naMeta(id), 100000); a.equal(s.a.guardado(), 120000); a.equal(s.a.saldo(), 225000);
  for (const q of ['quanto falta para a viagem', 'como está a meta da viagem', 'quais são minhas metas', 'como estão as metas']) a.match(s.f(q).fala, /R\$ 1\.000,00 de R\$ 5\.000,00, 20%. Faltam R\$ 4\.000,00/, q);
  s.f('mudar a meta viagem para 6 mil', 'sim'); a.equal(s.a.d.metas[0].alvo, 600000); s.f('mudar o prazo da meta viagem para agosto', 'sim'); a.equal(s.a.d.metas[0].prazo, '2027-08-31'); a.equal(s.a.d.metas[0].alvo, 600000);
  a.match(s.f('guardei 5000 para a viagem', 'sim').fala, /Parabéns/); a.match(s.f('apagar meta viagem').fala, /6\.000,00 continuam na poupança/); s.f('sim'); a.equal(s.a.guardado(), 620000); a.equal(s.a.d.metas.length, 0); s.f('desfazer', 'sim'); a.equal(s.a.naMeta(id), 600000); a.ok(valido(s.a.d));
});
t('metas: perguntas, depósito programado e correções', () => {
  const s = novo(); a.match(s.f('quero juntar 3 mil reais').fala, /Para que é/); a.match(s.f('viagem').fala, /Meta Viagem, juntar R\$ 3\.000,00/); a.match(s.f('até julho').fala, /julho de 2027/); a.match(s.f('4 mil').fala, /4\.000,00/); s.f('sim'); a.deepEqual([s.a.d.metas[0].alvo, s.a.d.metas[0].prazo], [400000, '2027-07-31']);
  s.f('criar meta para carro'); a.match(s.f('10 mil').fala, /Meta Carro/); s.f('sim'); a.match(s.f('criar meta carro 5 mil').fala, /já tem a meta/);
  s.f('guardar 300 reais para a viagem todo dia 28', 'sim'); const v = s.a.d.metas[0]; a.equal(s.a.andamento(v).chega, '2028-01-28'); a.equal(s.a.saldoEm('2026-12-31'), -30000);
  a.match(s.f('guardei 300 para a viagem').fala, /programado para 28 de dezembro/); s.f('sim'); a.equal(s.a.naMeta(v.id), 30000); a.equal(s.a.saldoEm('2026-12-31'), -30000); a.match(s.f('corrigir o último para 350 reais').fala, /300,00 para R\$ 350,00/); s.f('não');
  s.f('guardei 100 na poupança'); a.match(s.f('para o carro').fala, /meta Carro/); s.f('sim'); a.equal(s.a.naMeta(s.a.d.metas[1].id), 10000);
  a.match(s.f('guardei 50 para o carro e gastei 30 no almoço').fala, /para a meta Carro.*Almoço/); s.f('sim'); a.equal(s.a.naMeta(s.a.d.metas[1].id), 15000);
  a.match(s.f('tirei 900 da meta carro').fala, /só há R\$ 150,00/); s.f('não'); a.match(s.f('quanto tenho na poupança').fala, /450,00 na poupança, sendo R\$ 300,00 para Viagem e R\$ 150,00 para Carro/);
  s.f('gastei 80 com viagem', 'sim'); a.equal(s.a.naMeta(v.id), 30000); s.f('apagar meta viagem', 'sim'); a.equal(s.a.d.fixas.length, 0); a.equal(s.a.planejados('2028-01-01').length, 0);
  a.match(novo().f('quais são minhas metas').fala, /ainda não tem metas/); a.match(s.f('limite de 800 reais para mercado').fala, /Limite de/); s.f('sim'); a.match(s.f('quanto falta do limite de mercado').fala, /restam/); a.ok(s.f('colocar o microfone na tela inicial').atalho);
  const z = novo(); z.f('meu saldo é 3000', 'sim', 'criar meta viagem 5 mil', 'sim', 'criar meta carro 30 mil', 'sim', 'guardei 500 para a viagem', 'sim', 'guardei 400 na poupança', 'sim'); const [vi, ca] = z.a.d.metas.map(m => m.id);
  z.f('transferi 300 da poupança para a conta', 'sim'); a.deepEqual([z.a.saldo(), z.a.guardado()], [240000, 60000]); z.f('passei 100 da viagem para o carro', 'sim'); a.deepEqual([z.a.saldo(), z.a.naMeta(vi), z.a.naMeta(ca)], [240000, 40000, 10000]);
  z.f('gastei 300 da meta viagem', 'sim'); a.deepEqual([z.a.saldo(), z.a.naMeta(vi), z.a.painel('2026-12').saidas], [240000, 10000, 30000]); z.f('transferi 50 da meta viagem para a conta', 'sim'); a.deepEqual([z.a.saldo(), z.a.naMeta(vi)], [245000, 5000]);
  z.f('aumentar a meta viagem para 7 mil até dezembro de 2027', 'sim'); a.deepEqual([z.a.d.metas[0].alvo, z.a.d.metas[0].prazo], [700000, '2027-12-31']); z.f('mudar o prazo da meta viagem para 15 de março', 'sim'); a.deepEqual([z.a.d.metas[0].alvo, z.a.d.metas[0].prazo], [700000, '2027-03-15']);
  z.f('mudar o nome da meta viagem para férias', 'sim'); a.equal(z.a.d.metas[0].nome, 'Férias'); a.match(z.f('qual o saldo da meta férias').fala, /50,00 de/); a.match(z.f('paguei a luz e guardei 100 para o carro').fala, /um por vez/); a.equal(z.a.pend, null); a.equal(z.f('ver metas').tela, 'inicio');
  a.ok(!valido({ ...s.a.d, metas: [{ id: 1, nome: 'x', alvo: 0, base: 0 }] }));
});
t('nome digitado', () => {
  const s = novo(); a.ok(s.a.digitarNome('  thays   da Silva ').gravou); a.equal(s.a.d.nome, 'Thays da Silva'); a.equal(s.a.pend, null);
  a.ok(!s.a.digitarNome('   ').gravou); a.equal(s.a.d.nome, 'Thays da Silva'); s.f('gastei 45 no mercado'); s.a.digitarNome('McLeod'); a.equal(s.a.d.nome, 'McLeod'); s.f('sim'); a.equal(s.a.d.lancamentos.length, 1);
  s.f('meu nome é Ana'); s.a.digitarNome('Thays'); a.equal(s.a.pend, null); s.falha = true; a.ok(!s.a.digitarNome('Bia').gravou); a.equal(s.a.d.nome, 'Thays');
});
t('nome: M e N no final', () => {
  for (const [ditas, e] of [[['Karen', 'com m no final'], 'Karem'], [['Karen', 'termina com eme'], 'Karem'], [['Karen', 'com m de Maria'], 'Karem'], [['Karen', 'eme de Maria'], 'Karem'], [['Karen', 'M'], 'Karem'], [['Karen', 'é m não n'], 'Karem'], [['Karen', 'troca o n por m'], 'Karem'],
    [['Karen', 'K A R E M de Maria'], 'Karem'], [['Karen', 'K-A-R-E-M'], 'Karem'], [['Karem', 'ene de navio'], 'Karen'], [['Miriam', 'termina com n'], 'Mirian'], [['Mirian', 'com m no final'], 'Miriam'], [['Karen com m de Maria'], 'Karem'], [['Bia de Barros'], 'Bia de Barros'], [['José', 'Zé'], 'Zé'], [['Erica', 'com k'], 'Erika'], [['Maria da Silva'], 'Maria da Silva']]) {
    const s = novo(); s.f('meu nome é ' + ditas[0]); ditas.slice(1).forEach(x => s.f(x)); a.equal(s.a.pend && s.a.pend.nome, e, ditas.join(' > ')); }
  a.ok(I.grafias('Mayron').slice(0, 2).includes('Mayrom')); a.ok(I.grafias('Mairon').includes('Mayrom')); a.deepEqual(I.grafias('Ana'), []);
});
const dia = (...a) => () => new Date(...a);
t('perguntas: maior gasto, comparar, pagamento e período', () => {
  const s = novo(); // 23/12/2026, quarta-feira
  s.f('meu saldo inicial é 5000', 'sim', 'gastei 200 no mercado no pix dia 10 de novembro', 'sim', 'gastei 100 no mercado dia 28 de novembro', 'sim', 'gastei 90 na farmácia no pix ontem', 'sim', 'gastei 150 no mercado no pix hoje', 'sim', 'gastei 300 no mercado no débito dia 5', 'sim', 'gastei 40 de uber em dinheiro dia 6', 'sim');
  const q = (f, re) => { a.match(s.f(f).fala, re, f); a.equal(s.a.pend, null, f); };
  q('qual foi meu maior gasto do mês', /maior gasto neste mês foi Mercado, R\$ 300,00, 5 de dezembro.*mais pesou foi \S+, com R\$ 450,00/); q('maior gasto da semana', /nesta semana foi Mercado, R\$ 150,00, hoje/); q('quais foram meus maiores gastos', /R\$ 300,00.*R\$ 150,00.*R\$ 90,00/);
  q('com o que mais gastei', /você gastou mais com \S+, com R\$ 450,00; Saúde/); q('onde gastei mais no mês passado', /No mês passado.*R\$ 300,00/); q('em que categoria eu mais gastei', /R\$ 450,00/);
  for (const f of ['gastei mais que no mês passado', 'eu gastei mais do que no mês passado', 'estou gastando menos que o mês passado', 'comparar com o mês passado', 'gastei mais que em novembro', 'quanto gastei a mais que no mês passado']) q(f, /R\$ 580,00 neste mês.*até o dia 23, eram R\$ 200,00. São R\$ 380,00 a mais, ou 190%. O total .* foi R\$ 300,00/);
  q('gastei mais com mercado que no mês passado', /R\$ 450,00 com mercado/); q('gastei mais que na semana passada', /R\$ 240,00 nesta semana|Não tenho gastos/); q('gastei mais que no ano passado', /Não tenho gastos/);
  q('quanto gastei no pix esta semana', /R\$ 240,00 no Pix nesta semana/); q('quanto gastei com mercado no pix', /R\$ 150,00 com mercado no Pix neste mês/); q('quanto gastei em dinheiro', /R\$ 40,00 em dinheiro/); q('quanto gastei no débito no mês passado', /R\$ 0,00 no débito no mês passado/); q('quanto gastei no cartão de crédito', /R\$ 0,00 no cartão de crédito/);
  q('quanto gastei nos últimos 2 dias', /R\$ 240,00 nos últimos 2 dias/); q('quanto gastei do dia 1 ao dia 10', /R\$ 340,00 do dia 1 ao dia 10 de dezembro/); q('quanto gastei no dia 5', /R\$ 300,00 no dia 5 de dezembro/); q('quanto gastei nos últimos 3 meses', /R\$ 880,00/); q('quanto gastei anteontem', /R\$ 0,00 anteontem/);
  q('quanto gastei com mercado', /R\$ 450,00 com mercado neste mês/); q('quanto gastei', /gastou R\$ 580,00 neste mês/); q('resumo do mês passado', /entrou R\$ 0,00 e saiu R\$ 300,00.*maior peso/); a.equal(s.f('resumo do mês passado').ym, '2026-11');
  a.match(s.f('gastei mais 50 no mercado').fala, /R\$ 50,00/);
});
t('resumo do mês, gasto fora do comum e cópia', () => {
  const s = novo(); let agora = dia(2026, 8, 1, 10); s.a.agora = () => agora();
  for (const m of [8, 9, 10]) { agora = dia(2026, m, 3, 10); s.f('gastei 400 no mercado', 'sim', 'recebi 3000 de salário', 'sim', 'gastei 60 de uber', 'sim'); }
  const fora = () => s.a.alertas().filter(x => x.chave.startsWith('fora')).map(x => x.texto);
  s.f('guardei 100 na poupança', 'sim'); agora = dia(2026, 11, 1, 10); const r = s.a.resumoNovo(); a.deepEqual([r.ym, r.entrou, r.saiu, r.sobrou, r.guardou, r.antes], ['2026-11', 300000, 46000, 254000, 10000, 46000]);
  a.match(s.a.falaResumo(r, 'em novembro'), /Em novembro, entrou R\$ 3\.000,00 e saiu R\$ 460,00. Sobrou R\$ 2\.540,00.*Você guardou R\$ 100,00. Saiu o mesmo que em outubro/); agora = dia(2026, 11, 8); a.equal(s.a.resumoNovo(), null);
  s.f('gastei 450 no mercado', 'sim'); a.deepEqual(fora(), []); a.match(s.f('gastei 60 no mercado', 'sim').fala, /Atenção: \S+ já soma R\$ 510,00 neste mês, acima do que você costuma gastar no mês inteiro, R\$ 400,00/); a.equal(fora().length, 1);
  s.f('gastei 90 de uber', 'sim'); a.equal(fora().length, 1); s.f('limite de 600 para mercado', 'sim'); a.equal(fora().length, 0);
  a.ok(s.a.d.lancamentos.length >= 10); const cop = () => s.a.alertas().some(x => x.chave === 'copia'), dias = () => Object.entries(s.a.lembretes()).filter(x => /cópia/.test(x[1])).map(x => x[0]);
  a.ok(cop()); a.deepEqual(dias(), ['2027-01-01']); a.match(s.a.lembretes()['2027-01-01'], /resumo de dezembro/); s.a.copiaEm = '2026-11-08'; a.ok(cop()); a.equal(dias()[0], '2026-12-08'); s.a.copiaEm = '2026-12-08'; a.ok(!cop()); a.deepEqual(dias(), ['2027-01-08']); s.a.copiaEm = '2026-10-31'; a.ok(dias().includes('2026-12-31'));
  for (const f of ['salvar cópia de segurança', 'fazer backup', 'fazer uma cópia dos meus dados']) a.ok(s.f(f).copia, f); a.ok(s.f('restaurar backup').restaurar); a.match(s.f('quando foi a última cópia').fala, /31 de outubro/); a.ok(!s.f('gastei 10 na cópia da chave').copia); s.f('não');
  const n = novo(); n.a.agora = dia(2026, 11, 1); a.equal(n.a.resumoNovo(), null); a.deepEqual(n.a.alertas(), []); // quem acabou de começar não recebe nada disso
});
t('perguntas: dias da semana e formas soltas', () => {
  const s = novo(); // quarta, 23/12/2026
  s.f('gastei 10 no mercado dia 19', 'sim', 'gastei 20 no mercado dia 20', 'sim', 'gastei 40 no mercado dia 21', 'sim', 'gastei 80 no mercado dia 18', 'sim');
  for (const [f, re] of [['quanto gastei no fim de semana', /R\$ 30,00 no fim de semana do dia 19/], ['quanto gastei de segunda a sexta', /R\$ 40,00 de segunda a sexta, a partir do dia 21/], ['quanto gastei na segunda', /R\$ 40,00 na segunda, dia 21/], ['quanto gastei na sexta-feira', /R\$ 80,00 na sexta, dia 18/], ['quanto gastei com mercado no sábado', /R\$ 10,00 com mercado no sábado, dia 19/],
    ['gastei mais do que recebi', /entrou R\$ 0,00 e saiu R\$ 150,00/], ['gastei muito esse mês', /você gastou R\$ 150,00/], ['como foi meu mês', /saiu R\$ 150,00/], ['quanto gastei esta semana', /R\$ 40,00 nesta semana/]]) { a.match(s.f(f).fala, re, f); a.equal(s.a.pend, null, f); }
  a.ok(s.f('backup').copia); a.match(s.f('gastei muito dinheiro na festa').fala, /valor/);
});

// ---------- auditoria da versão 2.4 ----------
const test = t, assert = a;
const em = (dt, fs = []) => { let h = dt; const a = new Assistente(null, () => a.ok !== false, () => h); a.vai = x => { h = x; a.gerarFixas(); }; a.diz = (...L) => L.map(x => a.ouvir(x).fala).pop(); a.diz(...fs); return a; };
const DEZ10 = new Date(2026, 11, 10, 10), CARTAO = ['meu cartão fecha dia 25 e vence dia 5', 'sim'];

test('encerrar ou mudar assinatura no cartão não mexe na compra já feita', () => {
  const a = em(DEZ10, [...CARTAO, 'Netflix 40 todo dia 10 no cartão', 'sim', 'mudar a conta fixa netflix para 60', 'sim']);
  assert.deepEqual(a.d.lancamentos.map(l => l.valor), [4000, 6000]);
  a.diz('apagar conta fixa netflix', 'sim');
  assert.deepEqual(a.d.lancamentos.map(l => l.compra), ['2026-12-10']);
});
test('conta que se repete com fim continua editável depois de toda agendada', () => {
  const a = em(DEZ10, ['curso de 200 todo dia 15 por 2 meses', 'sim', 'mudar a conta fixa curso para 100', 'sim']);
  assert.deepEqual(a.d.lancamentos.map(l => l.valor), [10000, 10000]);
  a.diz('apagar conta fixa curso', 'sim'); assert.equal(a.d.lancamentos.length, 0);
});
test('cópia antiga restaurada e desfazer trazem os dados até hoje', () => {
  const velho = em(new Date(2026, 5, 10), ['aluguel de 1500 todo dia 5 no débito automático', 'sim']), a = em(DEZ10);
  a.proporRestauracao(JSON.stringify(velho.d)); a.diz('sim');
  assert.equal(a.saldo(), -900000);
  const b = em(new Date(2026, 10, 28), ['aluguel de 1500 todo dia 5 no débito automático', 'sim', 'gastei 10 no café', 'sim']);
  b.vai(new Date(2027, 1, 8)); b.diz('desfazer', 'sim'); assert.equal(b.saldo(), -450000);
});
test('cópia adulterada é recusada sem tocar nos dados', () => {
  const o = em(DEZ10, ['aluguel de 1500 todo dia 5', 'sim', 'gastei 45 no mercado', 'sim']).d, a = em(DEZ10, ['gastei 10 no café', 'sim']);
  const muda = f => { const x = JSON.parse(JSON.stringify(o)); f(x); return JSON.stringify(x); };
  for (const f of [x => { x.lancamentos[0].data = '2026-99-99'; }, x => { x.lancamentos[0].data = '2026-02-31'; }, x => { x.lancamentos[0].parcela = '<img src=x>'; }, x => { x.lancamentos[0].valor = 9e15; },
    x => { x.fixas[0].proximo = '0001-01-01'; }, x => { x.fixas[0].dia = 99; }, x => { x.lancamentos[1].id = x.lancamentos[0].id; }]) {
    assert.match(a.proporRestauracao(muda(f)).fala, /não é uma cópia/); assert.equal(a.pend, null);
  }
  a.proporRestauracao(muda(x => { x.seq = 1; })); a.diz('sim', 'gastei 5 no pão', 'sim');
  const ids = a.d.lancamentos.concat(a.d.fixas).map(l => l.id); assert.equal(new Set(ids).size, ids.length);
});
test('falha no meio de uma gravação devolve tudo como estava', () => {
  const a = em(DEZ10, ['gastei 45 no mercado', 'sim']);
  a.pend = { fazer() { a.d.base = 99; throw new Error('x'); } }; assert.match(a.diz('sim'), /Nada foi alterado/); assert.equal(a.d.base, 0);
  a.diz('apagar o último'); a.ok = false; a.digitarNome('Ana'); a.ok = true; assert.equal(a.pend, null);
});
test('procura por palavra inteira', () => {
  const a = em(DEZ10, ['conta de gasolina de 200 vence dia 20', 'sim', 'gastei 70 de gasolina', 'sim', 'não', 'gastei 30 na pizza', 'sim', 'gastei 25 na padaria', 'sim', 'comprei uma tv de 900', 'sim']);
  assert.match(a.diz('paguei 90 de gás'), /Despesa de R\$ 90,00, Gás/); a.descartar();
  assert.match(a.diz('quanto gastei com gás'), /R\$ 0,00 com gás/);
  assert.match(a.diz('quanto gastei com comida'), /R\$ 55,00 com Alimentação/);
  assert.match(a.diz('quanto gastei com padarias'), /R\$ 25,00/);
  assert.match(a.diz('mudar o pagamento da tv para débito'), /Em Tv/); // nome de duas letras
});
test('fatura vencida só com estorno passa o crédito para a próxima', () => {
  const a = em(DEZ10, [...CARTAO, 'estorno de 50 reais da loja no crédito', 'sim']); a.vai(new Date(2027, 0, 20));
  a.diz('gastei 80 na loja no crédito', 'sim'); assert.equal(a.faturas()[0].total, 3000); assert.equal(a.saldo(), 0);
});
test('frases que eram entendidas errado', () => {
  const a = em(DEZ10, ['recebi 4000 de salário', 'sim', 'recebi 300 da Maria', 'sim', 'conta de luz de 150 vence dia 10 de janeiro', 'sim']);
  for (const [f, re] of [['não gastei nada hoje', /não gravei nada/], ['gastei um milhão de reais na casa', /1\.000\.000,00, Casa/], ['recebi 2 milhões e 500 mil da venda', /2\.500\.000,00/],
    ['peguei 300 reais emprestado do João', /^Receita de R\$ 300/], ['fiz um pix de 150 para o João', /150,00, João,.*Pix/], ['quanto recebi da Maria', /R\$ 300,00 de maria/],
    ['quando vence a luz', /Luz: R\$ 150,00, vence 10 de janeiro/], ['quanto é o aluguel', /Não achei/], ['quanto vou pagar em janeiro', /^Em janeiro, uma conta.*150,00/], ['quanto vou pagar em fevereiro', /não tem contas/],
    ['quanto vou gastar este mês', /Neste mês já saiu/], ['zerar meu saldo', /para R\$ 0,00/], ['meu saldo é zero', /para R\$ 0,00/], ['gastei 100 reais segunda', /7 de dezembro/],
    ['gastei 100 reais na segunda parcela da tv', /Segunda parcela da tv,.*hoje/], ['gastei 0 reais no mercado', /valor de Mercado\?/], ['quanto gastei com conta de luz', /com luz/], ['mudar a voz do aplicativo', /Escolha a voz/]]) {
    assert.match(a.diz(f), re, f); if (a.pend) a.descartar();
  }
});
test('adiar é sempre para depois', () => {
  const a = em(new Date(2026, 11, 20, 10), ['conta de luz de 150 vence dia 28', 'sim']);
  assert.match(a.diz('adiar a luz para dia 20'), /para 20 de janeiro/); a.descartar();
  assert.match(a.diz('adiar a luz para dia 30'), /para 30 de dezembro/); a.descartar();
  assert.match(a.diz('antecipar a luz para dia 22'), /para 22 de dezembro/);
});
test('débito automático que vence hoje já sai do saldo', () => {
  const a = em(DEZ10, ['pagar luz de 100 hoje no débito automático', 'sim']); assert.equal(a.saldo(), -10000); a.gerarFixas(); assert.equal(a.saldo(), -10000);
});
