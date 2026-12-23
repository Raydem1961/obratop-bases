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
  const s = novo(); s.f('comprei uma TV de 1000 reais em 3 vezes no cartão', 'sim'); const l = s.a.d.lancamentos;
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
    a.equal(I.interpretar(f, HOJE).nome, e, f);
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
  let p = s.a.painel('2026-12'); a.equal(p.pInicial, 0.5); a.equal(p.pAtual, 1); a.equal(p.atual, s.a.saldo());
  a.match(s.f('qual o percentual de gastos').fala, /50% do saldo inicial e 100% do saldo atual/);
  r = s.f('gastei 300 no aluguel', 'sim'); a.match(r.fala, /80% do saldo inicial/);
  r = s.f('gastei 200 no uber', 'sim'); a.ok(!r.alerta, 'gastar exatamente o saldo inicial não é passar'); a.equal(s.a.painel('2026-12').pAtual, null);
  s.f('recebi 900 de salário', 'sim'); r = s.f('gastei 50 no cinema', 'sim'); a.match(r.fala, /passaram do saldo inicial em R\$ 50,00/);
  r = s.f('gastei 10 no cinema', 'sim'); a.ok(!r.alerta, 'não repete o mesmo alerta');
  a.match(s.f('quais são os alertas').fala, /passaram do saldo inicial em R\$ 60,00/);
  s.f('meu saldo inicial é 5 mil', 'sim'); a.equal(s.a.inicial('2026-12'), 500000); a.equal(s.a.saldo(), 500000 + 90000 - 106000); a.equal(s.a.alertas().length, 0);
});
t('saldo inicial zerado não gera percentual', () => { const s = novo(); s.f('gastei 50 no mercado', 'sim'); const p = s.a.painel('2026-12'); a.equal(p.pInicial, null); a.equal(p.pAtual, null); a.match(s.a.alertas()[0].texto, /negativo/); a.match(s.f('qual a porcentagem de gastos').fala, /Não dá/); });
t('saldo passa de um mês para o outro', () => {
  const s = novo(); s.f('gastei 100 no mercado em 10 de novembro', 'sim'); s.f('meu saldo é 900 reais', 'sim'); s.f('gastei 50 no uber', 'sim');
  a.equal(s.a.inicial('2026-11'), 100000); a.equal(s.a.painel('2026-11').atual, 90000); a.equal(s.a.inicial('2026-12'), 90000);
  const d = s.a.diario('2026-12'); a.equal(d.length, 23); a.equal(d[21].saldo, 90000); a.equal(d[22].saldo, 85000); a.equal(s.a.diario('2026-11').length, 30);
});
t('contas atrasadas, vencendo e previsão', () => {
  const s = novo(); s.f('meu saldo inicial é 100 reais', 'sim'); a.equal(s.a.previsao(), null); s.f('conta de luz de 180 reais vence dia 25', 'sim');
  a.equal(s.a.previsao(), -8000); a.deepEqual(s.a.alertas().map(x => x.chave), ['vence', 'previsao']);
  const dep = new Assistente(JSON.parse(JSON.stringify(s.a.d)), () => true, () => new Date(2026, 11, 28)); a.equal(dep.alertas()[0].chave, 'atrasada');
});
t('boas-vindas', () => {
  for (const [h, e] of [[4, 'Boa noite'], [5, 'Bom dia'], [12, 'Boa tarde'], [18, 'Boa noite']]) { const x = new Assistente(null, () => true, () => new Date(2026, 11, 23, h)); x.d.nome = 'Ana'; a.equal(x.boasVindas(), e + ', Ana, seja bem-vindo!'); }
});
