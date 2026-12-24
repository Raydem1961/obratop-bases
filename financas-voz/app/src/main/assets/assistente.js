/* Assistente: guarda os dados e conduz a conversa. Nada é gravado sem um "sim" falado. */
(function (raiz) {
  'use strict';
  const I = typeof module !== 'undefined' ? require('./interprete.js') : raiz.Interprete;
  const { norm, iso } = I;
  const brl = c => (c < 0 ? '-' : '') + 'R$ ' + (Math.abs(c) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pct = x => { const v = x * 100; return (v > 0 && v < 1 ? 'menos de 1' : v < 10 ? String(Math.round(v * 10) / 10).replace('.', ',') : Math.round(v)) + '%'; };
  const NOVO = () => ({ versao: 1, seq: 1, base: 0, lancamentos: [], fixas: [], limites: {}, nome: '' });

  function valido(d) {
    const data = x => typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x);
    const cat = x => typeof x.categoria === 'string' && typeof x.descricao === 'string' && (x.tipo === 'receita' || x.tipo === 'despesa') && Number.isInteger(x.valor) && x.valor > 0;
    return !!d && d.versao === 1 && (d.nome === undefined || typeof d.nome === 'string') && Number.isInteger(d.seq) && Number.isInteger(d.base) && Array.isArray(d.lancamentos) && Array.isArray(d.fixas) &&
      !!d.limites && typeof d.limites === 'object' && Object.values(d.limites).every(Number.isInteger) &&
      d.lancamentos.every(l => l && cat(l) && data(l.data) && typeof l.pago === 'boolean' && Number.isInteger(l.id)) &&
      d.fixas.every(f => f && cat(f) && Number.isInteger(f.dia) && /^\d{4}-\d\d(-\d\d)?$/.test(f.proximo) &&
        (f.u === undefined || f.u === 'd' || f.u === 'm') && (f.n === undefined || Number.isInteger(f.n) && f.n > 0) && (!f.ate || data(f.ate)));
  }

  const sinal = l => l.tipo === 'receita' ? l.valor : -l.valor;
  const seguinte = (f, data) => f.u === 'd' ? iso(I.somaDia(I.deIso(data), f.n || 1)) : I.somaMes(data, f.n || 1, f.dia);
  const DIAS = ['todo domingo', 'toda segunda-feira', 'toda terça-feira', 'toda quarta-feira', 'toda quinta-feira', 'toda sexta-feira', 'todo sábado'];
  // f: { u, n, dia, proximo|data }
  const repete = f => {
    const n = f.n || 1, d = f.proximo || f.data;
    if (f.u === 'd') return n === 1 ? 'todos os dias' : n === 7 ? DIAS[I.deIso(d).getDay()] : n % 7 === 0 ? 'a cada ' + n / 7 + ' semanas' : 'a cada ' + n + ' dias';
    if (n === 1) return 'todo dia ' + f.dia;
    if (n === 12) return 'todo ano, em ' + f.dia + ' de ' + I.MESES[I.deIso(d).getMonth()].replace('marco', 'março');
    return 'a cada ' + n + ' meses, no dia ' + f.dia;
  };

  class Assistente {
    /* gravar(dados) deve devolver true somente se os dados ficaram salvos no aparelho. */
    constructor(dados, gravar, agora) {
      this.d = dados || NOVO(); this.gravar = gravar; this.agora = agora || (() => new Date());
      this.pend = null; this.hist = [];
      this.gerarFixas();
    }
    get hoje() { const a = this.agora(); return new Date(a.getFullYear(), a.getMonth(), a.getDate()); }

    // Ao abrir: cria as próximas ocorrências das contas que se repetem e dá baixa nas automáticas que chegaram ao dia.
    gerarFixas() {
      const antes = JSON.stringify(this.d), h = iso(this.hoje);
      this._fixas();
      const autos = this.d.lancamentos.filter(l => l.auto && !l.pago && l.data <= h);
      autos.forEach(l => { l.pago = true; });
      if (JSON.stringify(this.d) === antes) return;
      if (!this.gravar(this.d)) { this.d = JSON.parse(antes); return; }
      if (autos.length) this.baixas = autos.map(l => l.id);
    }
    _fixas() {
      const h = this.hoje, lim = iso(new Date(h.getFullYear(), h.getMonth() + 2, 0));
      for (const f of this.d.fixas) {
        if (f.proximo.length === 7) { const [a, m] = f.proximo.split('-').map(Number); f.proximo = iso(I.diaNoMes(a, m - 1, f.dia)); } // formato da versão 1.1
        while (f.proximo <= lim && (!f.ate || f.proximo <= f.ate)) {
          this.d.lancamentos.push({ id: this.d.seq++, ...this.copiaFixa(f), data: f.proximo });
          f.proximo = seguinte(f, f.proximo);
        }
      }
      this.d.fixas = this.d.fixas.filter(f => !f.ate || f.proximo <= f.ate);
    }
    copiaFixa(f) { return { tipo: f.tipo, valor: f.valor, descricao: f.descricao, categoria: f.categoria, pagamento: f.pagamento, pago: false, fixa: f.id, ...(f.auto ? { auto: true } : {}) }; }

    // Tudo o que está agendado até uma data. "ef" é o dia em que pesa no saldo: o que está atrasado conta como hoje.
    planejados(ate) {
      const h = iso(this.hoje), L = this.d.lancamentos.filter(l => !l.pago).map(l => ({ ...l, ef: l.data < h ? h : l.data })).filter(l => l.ef <= ate);
      for (const f of this.d.fixas) for (let p = f.proximo; p <= ate && (!f.ate || p <= f.ate); p = seguinte(f, p)) L.push({ id: 0, ...this.copiaFixa(f), data: p, ef: p, virtual: true });
      return L.sort((a, b) => a.ef < b.ef ? -1 : a.ef > b.ef ? 1 : a.data < b.data ? -1 : 1);
    }
    saldoEm(ate) { return this.saldo() + this.planejados(ate).reduce((s, l) => s + sinal(l), 0); }

    // ---------- cálculos ----------
    saldo() { return this.d.base + this.d.lancamentos.reduce((s, l) => s + (l.pago ? (l.tipo === 'receita' ? l.valor : -l.valor) : 0), 0); }
    doPeriodo(de, ate) { return this.d.lancamentos.filter(l => l.data >= de && l.data <= ate); }
    soma(ls, tipo) { return ls.reduce((s, l) => s + (l.tipo === tipo ? l.valor : 0), 0); }
    abertas() { return this.d.lancamentos.filter(l => !l.pago).sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : a.id - b.id); }
    mes(ym) {
      const ls = this.d.lancamentos.filter(l => l.data.slice(0, 7) === ym), cat = {};
      ls.forEach(l => { if (l.tipo === 'despesa' && l.pago) cat[l.categoria] = (cat[l.categoria] || 0) + l.valor; });
      const p = ls.filter(l => l.pago);
      return { ls, entradas: this.soma(p, 'receita'), saidas: this.soma(p, 'despesa'), cat: Object.entries(cat).sort((a, b) => b[1] - a[1]) };
    }

    // Saldo com que o mês começou: tudo o que foi pago ou recebido antes do dia 1.
    inicial(ym) { return this.d.base + this.d.lancamentos.reduce((s, l) => s + (l.pago && l.data < ym + '-01' ? (l.tipo === 'receita' ? l.valor : -l.valor) : 0), 0); }
    /* Números do mês. com=true soma também o que está agendado. pInicial e pFinal são as despesas divididas
       pelo saldo inicial e pelo saldo final; null quando esse saldo não é positivo. */
    painel(ym, com) {
      const hm = iso(this.hoje).slice(0, 7), m = this.mes(ym), real = { entradas: m.entradas, saidas: m.saidas };
      let inicial = this.inicial(ym), plano = [];
      if (com && ym >= hm) {
        const [a, k] = ym.split('-').map(Number), L = this.planejados(iso(new Date(a, k, 0)));
        plano = L.filter(l => l.ef >= ym + '-01'); inicial += L.filter(l => l.ef < ym + '-01').reduce((s, l) => s + sinal(l), 0);
      }
      const aReceber = this.soma(plano, 'receita'), aPagar = this.soma(plano, 'despesa'), entradas = m.entradas + aReceber, saidas = m.saidas + aPagar;
      const cat = Object.fromEntries(m.cat); plano.forEach(l => { if (l.tipo === 'despesa') cat[l.categoria] = (cat[l.categoria] || 0) + l.valor; });
      const final = inicial + entradas - saidas, f = b => b > 0 ? saidas / b : null;
      return { ls: m.ls, plano, real, aReceber, aPagar, entradas, saidas, inicial, final, cat: Object.entries(cat).sort((x, y) => y[1] - x[1]), pInicial: f(inicial), pFinal: f(final) };
    }
    // Saldo no fim do mês corrente se tudo o que está em aberto até lá for pago e recebido.
    previsao() {
      const h = this.hoje, fim = iso(new Date(h.getFullYear(), h.getMonth() + 1, 0));
      return this.planejados(fim).length ? this.saldoEm(fim) : null;
    }
    // Primeiro dia, nos próximos 60, em que o saldo ficaria negativo com o que está agendado.
    diaNegativo() {
      let s = this.saldo(); if (s < 0) return null;
      const L = this.planejados(iso(I.somaDia(this.hoje, 60)));
      for (let i = 0; i < L.length; i++) { s += sinal(L[i]); if (s < 0 && (i + 1 === L.length || L[i + 1].ef !== L[i].ef)) return { data: L[i].ef, saldo: s }; }
      return null;
    }
    // Saldo dia a dia do mês. Com com=true vai até o fim do mês; "prev" é o saldo contando os agendados.
    diario(ym, com) {
      const h = iso(this.hoje), hm = h.slice(0, 7), [a, m] = ym.split('-').map(Number), fim = new Date(a, m, 0).getDate(), p = this.painel(ym, com), dias = [];
      const real = this.d.lancamentos.filter(l => l.pago && l.data.slice(0, 7) === ym);
      let s = p.inicial, q = p.inicial;
      for (let i = 1; i <= (ym === hm && !com ? this.hoje.getDate() : fim); i++) {
        const x = ym + '-' + String(i).padStart(2, '0'), r = real.filter(l => l.data === x), f = p.plano.filter(l => l.ef === x), futuro = x > h;
        const e = this.soma(r, 'receita'), g = this.soma(r, 'despesa'), fe = this.soma(f, 'receita'), fg = this.soma(f, 'despesa');
        s += e - g; q += e - g + fe - fg;
        dias.push({ dia: i, saldo: futuro ? q : s, prev: q, futuro, hoje: x === h, entrou: e, saiu: g, aEntrar: fe, aSair: fg });
      }
      return dias;
    }
    // Texto do lembrete de cada um dos próximos 45 dias, para o Android avisar mesmo com o app fechado.
    lembretes() {
      const L = this.planejados(iso(I.somaDia(this.hoje, 46))), r = {};
      const nomes = x => x.slice(0, 3).map(l => (l.tipo === 'receita' ? 'receber ' : '') + l.descricao + ' ' + brl(l.valor) + (l.auto ? ' (automático)' : '')).join(', ') + (x.length > 3 ? ' e mais ' + (x.length - 3) : '');
      for (let i = 0; i <= 45; i++) {
        const d = iso(I.somaDia(this.hoje, i)), am = iso(I.somaDia(this.hoje, i + 1)), a = L.filter(l => l.data === d), b = L.filter(l => l.data === am);
        const t = [a.length && 'Hoje: ' + nomes(a), b.length && 'Amanhã: ' + nomes(b)].filter(Boolean).join('. ');
        if (t) r[d] = t;
      }
      return r;
    }
    alertas() {
      const h = this.hoje, hj = iso(h), p = this.painel(hj.slice(0, 7)), pc2 = this.painel(hj.slice(0, 7), true), L = [], pc = x => Math.floor(x * 100) + '%';
      const add = (chave, grave, texto, ir) => L.push({ chave, grave, texto, ir });
      if (p.inicial > 0 && p.saidas > p.inicial) add('inicial!', true, 'Suas despesas passaram do saldo inicial em ' + brl(p.saidas - p.inicial), 'despesas');
      else if (p.pInicial >= 0.8) add('inicial', false, 'Suas despesas já usaram ' + pc(p.pInicial) + ' do saldo inicial', 'despesas');
      if (p.inicial > 0 && p.saidas <= p.inicial && pc2.saidas > p.inicial) add('inicialPrev', false, 'Com o que está agendado, as despesas do mês vão passar do saldo inicial em ' + brl(pc2.saidas - p.inicial), 'contas');
      if (this.saldo() < 0) add('negativo', true, 'Seu saldo está negativo em ' + brl(-this.saldo()), 'lancamentos');
      const g = Object.fromEntries(p.cat);
      for (const [c, lim] of Object.entries(this.d.limites)) {
        const v = g[c] || 0;
        if (v > lim) add('limite!' + c, true, c + ' passou do limite em ' + brl(v - lim), 'cat:' + c);
        else if (v >= lim * 0.8) add('limite' + c, false, c + ' já usou ' + pc(v / lim) + ' do limite', 'cat:' + c);
      }
      const ab = this.abertas().filter(l => l.tipo === 'despesa'), d3 = iso(new Date(h.getFullYear(), h.getMonth(), h.getDate() + 3));
      const at = ab.filter(l => l.data < hj), px = ab.filter(l => l.data >= hj && l.data <= d3), soma = x => brl(this.soma(x, 'despesa'));
      if (at.length) add('atrasada', true, (at.length === 1 ? at[0].descricao + ' está atrasada: ' : at.length + ' contas atrasadas, total de ') + soma(at), 'contas');
      if (px.length) add('vence', false, (px.length === 1 ? px[0].descricao + ' vence ' + this.dataFalada(px[0].data) + ': ' : px.length + ' contas vencem em até 3 dias, total de ') + soma(px), 'contas');
      const neg = this.diaNegativo();
      if (neg) add('previsao', false, 'Pelo que está agendado, seu saldo fica negativo ' + this.emData(neg.data) + ': ' + brl(neg.saldo), 'contas');
      const bx = (this.baixas || []).map(id => this.d.lancamentos.find(l => l.id === id)).filter(l => l && l.pago);
      if (bx.length) add('baixas', false, 'Baixa automática: ' + bx.map(l => l.descricao + ' ' + brl(l.valor)).join(', '), 'lancamentos');
      return L.sort((a, b) => b.grave - a.grave);
    }
    saudacao() {
      const h = this.agora().getHours();
      return h >= 5 && h < 12 ? 'Bom dia' : h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite';
    }
    boasVindas() {
      const n = this.alertas().length;
      return this.saudacao() + (this.d.nome ? ', ' + this.d.nome : '') + ', seja bem-vindo!' + (n ? ' Você tem ' + (n === 1 ? 'um alerta' : n + ' alertas') + '.' : '');
    }

    dataFalada(s) {
      const h = this.hoje, o = new Date(h.getFullYear(), h.getMonth(), h.getDate() - 1), a = new Date(h.getFullYear(), h.getMonth(), h.getDate() + 1);
      if (s === iso(h)) return 'hoje'; if (s === iso(o)) return 'ontem'; if (s === iso(a)) return 'amanhã';
      const d = I.deIso(s), mes = I.MESES[d.getMonth()].replace('marco', 'março');
      return (d.getDate() === 1 ? 'primeiro' : d.getDate()) + ' de ' + mes + (d.getFullYear() !== h.getFullYear() ? ' de ' + d.getFullYear() : '');
    }
    emData(s) { const f = this.dataFalada(s); return /^\d|^primeiro/.test(f) ? 'em ' + f : f; }
    descreve(l) {
      const p = [(l.tipo === 'receita' ? 'Receita' : 'Despesa') + ' de ' + brl(l.valor), l.descricao];
      if (norm(l.categoria) !== norm(l.descricao)) p.push('categoria ' + l.categoria);
      if (l.rec) p.push(repete({ ...l.rec, dia: l.fixa, data: l.data }) + ', a partir de ' + this.dataFalada(l.data) + (l.rec.vezes ? ', ' + l.rec.vezes + (l.rec.vezes > 1 ? ' vezes' : ' vez') : l.rec.ate ? ', até ' + this.dataFalada(l.rec.ate) : ''));
      else if (l.parcelas > 1) p.push('em ' + l.parcelas + ' vezes, primeira parcela ' + this.dataFalada(l.data));
      else p.push((l.pago ? '' : l.tipo === 'receita' ? 'a receber ' : 'a pagar ') + this.dataFalada(l.data));
      if (l.pagamento) p.push(l.pagamento);
      if (l.auto && !l.pago) p.push('com baixa automática no dia');
      return p.join(', ');
    }

    // ---------- conversa ----------
    r(fala, extra) { return Object.assign({ fala, ouvir: false }, extra); }
    propor(p) { this.pend = p; return this.r(p.resumo + '. Confirma?', { ouvir: true }); }
    proporLanc(l) {
      if (!l.descricao) l.descricao = l.categoria;
      if (!l.valor) { this.pend = { tipo: 'valor', l }; return this.r('Qual foi o valor de ' + l.descricao + '?', { ouvir: true }); }
      if (l.semData) { this.pend = { tipo: 'data', l }; return this.r('Para que dia?', { ouvir: true }); }
      const igual = !l.categoriaDita && this.d.lancamentos.filter(x => x.tipo === l.tipo && norm(x.descricao) === norm(l.descricao)).pop();
      if (igual) l.categoria = igual.categoria;
      return this.propor({ tipo: 'lancar', l, resumo: this.descreve(l), titulo: 'Novo lançamento', fazer: () => this.incluir(l), feito: l.pago ? 'Gravado.' : 'Agendado.' });
    }
    incluir(l) {
      const base = { tipo: l.tipo, descricao: l.descricao, categoria: l.categoria, pagamento: l.pagamento };
      if (l.auto && !l.pago) base.auto = true;
      if (l.rec) {
        const f = { id: this.d.seq++, ...base, valor: l.valor, dia: l.fixa, u: l.rec.u, n: l.rec.n, proximo: l.data };
        if (l.rec.vezes) { let p = l.data; for (let i = 1; i < l.rec.vezes; i++) p = seguinte(f, p); f.ate = p; } else if (l.rec.ate) f.ate = l.rec.ate;
        this.d.fixas.push(f); this._fixas();
        return;
      }
      const n = l.parcelas || 1, cada = Math.floor(l.valor / n), sobra = l.valor - cada * n, dia = I.deIso(l.data).getDate();
      for (let i = 0; i < n; i++) {
        const data = I.somaMes(l.data, i, dia);
        this.d.lancamentos.push({ id: this.d.seq++, ...base, valor: cada + (i < sobra ? 1 : 0), data, pago: n > 1 ? l.pago && data <= iso(this.hoje) : l.pago, ...(n > 1 ? { parcela: (i + 1) + '/' + n } : {}) });
      }
    }
    executar(p) {
      this.pend = null;
      const antes = JSON.stringify(this.d), havia = this.alertas().map(a => a.chave);
      p.fazer();
      if (!this.gravar(this.d)) { this.d = JSON.parse(antes); return this.r('Não consegui gravar no aparelho. Nada foi alterado.', { erro: true }); }
      if (p.desfaz) this.hist.pop(); else { this.hist.push(antes); if (this.hist.length > 20) this.hist.shift(); }
      // Avisa em voz alta só o que esta gravação acabou de provocar.
      const novos = p.desfaz || p.semAviso ? [] : this.alertas().filter(a => !havia.includes(a.chave) && a.chave !== 'vence');
      return this.r(p.feito + (novos.length ? ' Atenção: ' + novos.map(a => a.texto).join('. ') + '.' : ''), { gravou: true, alerta: novos.length > 0 });
    }
    proporNome(nome) {
      return this.propor({ tipo: 'nome', nome, titulo: 'Seu nome', resumo: 'Vou chamar você de ' + nome, feito: 'Prazer, ' + nome + '!', fazer: () => { this.d.nome = nome; } });
    }
    descartar() { this.pend = null; return this.r('Descartado. Nada foi gravado.'); }

    achar(alvo, lista) {
      const ls = lista || this.d.lancamentos;
      if (alvo.ultimo) return ls.reduce((a, b) => (!a || b.id > a.id ? b : a), null);
      const pal = (alvo.texto || '').split(' ').filter(w => w.length > 2 || /\d/.test(w));
      if (!pal.length && !alvo.valor) return null;
      const h = iso(this.hoje);
      const c = ls.filter(l => {
        const t = norm(l.descricao + ' ' + l.categoria);
        return (!alvo.valor || l.valor === alvo.valor) && pal.every(w => t.includes(w));
      });
      const dist = l => Math.abs(I.deIso(l.data) - I.deIso(h));
      return c.sort((a, b) => lista ? (a.data < b.data ? -1 : 1) : dist(a) - dist(b) || b.id - a.id)[0] || null;
    }

    ouvir(texto) {
      const fala = String(texto || '').trim();
      if (!fala) return this.r('Não ouvi nada.');
      return this.pend ? this.responder(fala) : this.comando(fala);
    }

    responder(texto) {
      const p = this.pend, t = I.numerizar(texto), n = norm(t).replace(/[.,!?]/g, ' ').replace(/\s+/g, ' ').trim();
      const NAO = /^(nao|negativo|cancelar?|cancela isso|descartar?|esquece|deixa(?: pra la)?|para|errado|isso nao|ta errado|esta errado)( (nao|obrigad[oa]|quero|cancelar?|grava|gravar|salva|salvar|esta|ta|certo|errado|por favor|confirmo))*$/;
      if (NAO.test(n)) return this.descartar();
      if (p.tipo === 'valor') {
        const v = I.acharValor(norm(t));
        if (!v) return this.r('Não entendi o valor. Diga, por exemplo, quarenta e cinco reais. Ou diga cancelar.', { ouvir: true });
        p.l.valor = v.valor; return this.proporLanc(p.l);
      }
      if (p.tipo === 'data') {
        const dt = I.acharData(/^(o )?\d{1,2}$/.test(n) ? 'dia ' + n.replace(/^o /, '') : norm(t), this.hoje, true);
        if (!dt) return this.r('Não entendi o dia. Diga, por exemplo, dia quinze, ou sexta-feira que vem. Ou diga cancelar.', { ouvir: true });
        p.l.data = dt.data; p.l.semData = false; return this.proporLanc(p.l);
      }
      const SIM = /^(sim|confirma|confirmo|confirmar|confirmado|isso|isso mesmo|pode|certo|ok|salva|salvar|grava|gravar|correto|exato|claro|positivo|perfeito|ta|esta|e isso)( (sim|confirma|confirmo|confirmar|confirmado|isso|mesmo|pode|certo|ok|salva|salvar|grava|gravar|correto|exato|claro|perfeito|ai|por favor|ser|obrigad[oa]))*$/;
      if (SIM.test(n)) {
        if (p.duplo) { p.duplo = false; return this.r('Isso apaga todos os dados. Tem certeza? Diga sim para apagar.', { ouvir: true }); }
        return this.executar(p);
      }
      if (p.tipo === 'nome') {
        const novo = I.lerNome(texto.replace(/^(não|nao)[, ]+/i, '').replace(/^(o )?(meu )?nome é\s+/i, '').replace(/^(é|foi|me chame de|me chamo)\s+/i, ''), p.nome);
        if (novo && novo !== p.nome) return this.proporNome(novo);
        return this.r(novo ? 'Ouvi ' + novo + ' de novo. Diga a letra que muda, por exemplo, com ípsilon. Ou soletre.' : 'Não entendi a grafia. Soletre letra por letra.', { ouvir: true });
      }
      if (p.tipo !== 'lancar') return this.r('Não entendi. Diga sim para confirmar ou não para cancelar.', { ouvir: true });
      if (/^(gastei|paguei|comprei|recebi|ganhei)\b/.test(n)) {
        const novo = I.interpretar(texto, this.hoje);
        if (novo.lanc && novo.lanc.valor && novo.lanc.descricao) return this.proporLanc(novo.lanc);
      }
      return this.ajustar(p.l, texto);
    }

    // "não, foi 50 reais", "categoria lazer", "foi ontem no pix"
    ajustar(l, texto) {
      const t = I.numerizar(texto), n = norm(t); let mudou = false, m, resto = n;
      const corta = x => { resto = resto.slice(0, x.ini) + ' '.repeat(x.fim - x.ini) + resto.slice(x.fim); mudou = true; };
      if ((m = n.match(/\b(?:descricao|nome)\s+(?:e |para |foi )?/))) { const s = I.limpar(t.slice(m.index + m[0].length)); if (s) { l.descricao = I.maiuscula(s); return this.reapresentar(l); } }
      if ((m = resto.match(/\bcategoria\s+(?:e |para |de |foi )?(.+)$/))) {
        const c = I.nomeCategoria(t.slice(t.length - m[1].length), l.tipo);
        if (c) { l.categoria = c; l.categoriaDita = true; corta({ ini: m.index, fim: n.length }); }
      }
      if ((m = resto.match(/\b(sem )?(?:baixa |debito )?automatic[oa]\b/)) && !l.pago) { l.auto = !m[1]; corta({ ini: m.index, fim: m.index + m[0].length }); }
      const pg = I.acharPagamento(resto); if (pg) { l.pagamento = pg.pagamento; corta(pg); }
      const dt = I.acharData(resto, this.hoje, !l.pago);
      if (dt) {
        l.data = dt.data; corta(dt);
        if (l.fixa) l.fixa = I.deIso(dt.data).getDate();
        l.semData = false;
        if (dt.data > iso(this.hoje)) l.pago = false;
      }
      if ((m = resto.match(/\b(\d{1,3})\s?(x|vezes|parcelas)\b/)) && !l.fixa) { l.parcelas = Math.max(1, Math.min(120, +m[1])); corta({ ini: m.index, fim: m.index + m[0].length }); }
      const v = I.acharValor(resto); if (v) { l.valor = v.valor; corta(v); }
      if (/\b(receita|entrada|recebi)\b/.test(resto)) { l.tipo = 'receita'; mudou = true; }
      else if (/\b(despesa|saida|gasto|gastei)\b/.test(resto)) { l.tipo = 'despesa'; mudou = true; }
      if (!mudou) { const c = I.acharCategoria(resto, l.tipo); if (c) { l.categoria = c; l.categoriaDita = true; mudou = true; } }
      if (!mudou) return this.r('Não entendi. Diga sim para gravar, não para descartar, ou o que mudar, como: valor cinquenta reais.', { ouvir: true });
      return this.reapresentar(l);
    }
    reapresentar(l) { const c = l.categoria; l.categoriaDita = true; l.categoria = c; const r = this.proporLanc(l); return Object.assign(r, { fala: 'Corrigi. ' + r.fala }); }

    comando(texto) {
      const c = I.interpretar(texto, this.hoje), d = this.d;
      switch (c.acao) {
        case 'nada': return this.r('Tudo bem.');
        case 'tela': return this.r(c.tela === 'ajuda' ? 'Veja alguns exemplos do que você pode falar.' : 'Pronto.', { tela: c.tela });
        case 'restaurar': return this.r('Escolha o arquivo da cópia de segurança.', { restaurar: true });
        case 'nome':
          if (c.apagar) return this.propor({ titulo: 'Apagar nome', resumo: 'Apagar o seu nome do aplicativo', feito: 'Nome apagado.', fazer: () => { d.nome = ''; } });
          { const nome = I.lerNome(c.falado, d.nome); return nome ? this.proporNome(nome) : this.r('Não entendi o nome. Diga, por exemplo: meu nome é Maria. Ou soletre.'); }
        case 'lancar': return this.proporLanc(c.lanc);
        case 'desfazer': {
          if (!this.hist.length) return this.r('Não há nada para desfazer desde que o aplicativo foi aberto.');
          return this.propor({ titulo: 'Desfazer', desfaz: true, resumo: 'Vou desfazer a última gravação', feito: 'Desfeito.', fazer: () => { this.d = JSON.parse(this.hist[this.hist.length - 1]); } });
        }
        case 'pagar': {
          const l = this.achar(c.alvo, this.abertas().filter(x => !c.lanc || x.tipo === c.lanc.tipo));
          if (!l) return c.lanc ? this.proporLanc(c.lanc) : this.r('Não achei essa conta em aberto.');
          const valor = c.lanc && c.lanc.valor || l.valor, data = c.lanc ? (c.lanc.data > iso(this.hoje) ? iso(this.hoje) : c.lanc.data) : iso(this.hoje);
          return this.propor({ titulo: 'Dar baixa', resumo: 'Marcar ' + l.descricao + ', de ' + brl(valor) + ', com vencimento ' + this.dataFalada(l.data) + ', como ' + (l.tipo === 'receita' ? 'recebida' : 'paga') + ' ' + this.dataFalada(data), feito: 'Baixa gravada.',
            fazer: () => { l.pago = true; l.valor = valor; l.data = data; if (c.lanc && c.lanc.pagamento) l.pagamento = c.lanc.pagamento; } });
        }
        case 'apagar': {
          const l = this.achar(c.alvo); if (!l) return this.r('Não achei esse lançamento.');
          return this.propor({ titulo: 'Apagar lançamento', resumo: 'Apagar ' + this.descreve(l), feito: 'Apagado.', fazer: () => { d.lancamentos = d.lancamentos.filter(x => x !== l); } });
        }
        case 'apagarFixa': {
          const f = this.achar(c.alvo, d.fixas.map(x => ({ ...x, data: x.proximo }))); if (!f) return this.r('Não achei essa conta fixa.');
          return this.propor({ titulo: 'Encerrar conta fixa', resumo: 'Encerrar a conta fixa ' + f.descricao + ', de ' + brl(f.valor) + ', e apagar as próximas em aberto', feito: 'Conta fixa encerrada.',
            fazer: () => { const h = iso(this.hoje); d.fixas = d.fixas.filter(x => x.id !== f.id); d.lancamentos = d.lancamentos.filter(x => !(x.fixa === f.id && !x.pago && x.data >= h)); } });
        }
        case 'apagarLimite':
          if (!(c.categoria in d.limites)) return this.r('Não achei esse limite.');
          return this.propor({ titulo: 'Apagar limite', resumo: 'Apagar o limite de ' + c.categoria, feito: 'Limite apagado.', fazer: () => { delete d.limites[c.categoria]; } });
        case 'apagarTudo': return this.propor({ titulo: 'Apagar tudo', duplo: true, resumo: 'Apagar todos os ' + d.lancamentos.length + ' lançamentos, limites e contas fixas', feito: 'Tudo apagado.', fazer: () => { this.d = Object.assign(NOVO(), { nome: d.nome || '' }); } });
        case 'limite':
          if (!c.valor || !c.categoria) return this.r('Diga o valor e a categoria, como: limite de oitocentos reais para mercado.');
          return this.propor({ titulo: 'Limite mensal', resumo: 'Limite de ' + brl(c.valor) + ' por mês para ' + c.categoria, feito: 'Limite gravado.', fazer: () => { d.limites[c.categoria] = c.valor; } });
        case 'saldo':
          if (c.inicial) { const ym = iso(this.hoje).slice(0, 7); return this.propor({ titulo: 'Saldo inicial', resumo: 'Definir o saldo inicial deste mês como ' + brl(c.valor), feito: 'Saldo inicial gravado.', fazer: () => { d.base += c.valor - this.inicial(ym); } }); }
          return this.propor({ titulo: 'Ajustar saldo', resumo: 'Ajustar o saldo atual para ' + brl(c.valor), feito: 'Saldo ajustado.', fazer: () => { d.base += c.valor - this.saldo(); } });
        case 'corrigirFixa': {
          const f = this.achar(c.alvo, d.fixas.map(x => ({ ...x, data: x.proximo }))), v = I.acharValor(norm(c.novo));
          if (!f) return this.r('Não achei essa conta fixa.');
          if (!v) return this.r('Na conta fixa dá para mudar o valor. Diga, por exemplo: mudar a conta fixa ' + f.descricao + ' para cem reais. Para mudar o dia, apague e crie de novo.');
          return this.propor({ titulo: 'Corrigir conta fixa', resumo: 'Mudar ' + f.descricao + ', ' + repete(f) + ', de ' + brl(f.valor) + ' para ' + brl(v.valor) + ', nas próximas em aberto', feito: 'Corrigido.',
            fazer: () => { d.fixas.find(x => x.id === f.id).valor = v.valor; const h = iso(this.hoje); d.lancamentos.forEach(x => { if (x.fixa === f.id && !x.pago && x.data >= h) x.valor = v.valor; }); } });
        }
        case 'corrigir': return this.corrigir(c);
        case 'consulta': return this.consulta(c);
        default: return this.r('Não entendi: "' + texto + '". Diga, por exemplo: gastei trinta reais na padaria.');
      }
    }

    corrigir(c) {
      const l = this.achar(c.alvo, c.aberta && !c.alvo.ultimo ? this.abertas() : undefined);
      if (!l) return this.r(c.aberta ? 'Não achei essa conta em aberto.' : 'Não achei esse lançamento.');
      if (!c.novo) return this.r('Diga o que mudar, como: corrigir o último para cinquenta reais.');
      const n = norm(c.novo), novo = {}, campo = c.campo;
      const dt = I.acharData(n, this.hoje, !l.pago), pg = I.acharPagamento(n), v = I.acharValor(n);
      if (campo === 'categoria') novo.categoria = I.nomeCategoria(c.novo, l.tipo);
      else if (campo === 'descricao') novo.descricao = I.maiuscula(c.novo);
      else if (campo === 'data') { if (dt) novo.data = dt.data; }
      else if (campo === 'pagamento') { if (pg) novo.pagamento = pg.pagamento; }
      else if (campo === 'valor') { if (v) novo.valor = v.valor; }
      else if (dt) novo.data = dt.data;
      else if (pg) novo.pagamento = pg.pagamento;
      else if (v) novo.valor = v.valor;
      else if (I.acharCategoria(n, l.tipo)) novo.categoria = I.acharCategoria(n, l.tipo);
      const k = Object.keys(novo)[0];
      if (!k || !novo[k]) return this.r('Não entendi a correção. Diga, por exemplo: mudar o valor do último para cinquenta reais.');
      const nome = { valor: 'o valor', data: 'a data', categoria: 'a categoria', descricao: 'o nome', pagamento: 'o pagamento' }[k];
      const m = x => k === 'valor' ? brl(x) : k === 'data' ? this.dataFalada(x) : x || 'não informado';
      return this.propor({ titulo: 'Corrigir lançamento', resumo: 'Em ' + l.descricao + ', de ' + brl(l.valor) + ', ' + this.dataFalada(l.data) + ', mudar ' + nome + ' de ' + m(l[k]) + ' para ' + m(novo[k]), feito: 'Corrigido.', fazer: () => { Object.assign(l, novo); if (l.data > iso(this.hoje)) l.pago = false; } });
    }

    consulta(c) {
      if (c.que === 'nome') return this.r(this.d.nome ? 'Seu nome é ' + this.d.nome + '.' : 'Ainda não sei seu nome. Diga: meu nome é, e o seu nome.');
      if (c.que === 'alertas') { const l = this.alertas(); return this.r(l.length ? l.map(a => a.texto).join('. ') + '.' : 'Nenhum alerta. Está tudo em dia.', { tela: 'inicio' }); }
      if (c.que === 'inicial') return this.r('O saldo inicial deste mês é ' + brl(this.inicial(iso(this.hoje).slice(0, 7))) + '.', { tela: 'inicio' });
      if (c.que === 'percentual') {
        const p = this.painel(iso(this.hoje).slice(0, 7)), t = [[p.pInicial, 'inicial'], [p.pFinal, 'atual']].filter(x => x[0] !== null).map(x => pct(x[0]) + ' do saldo ' + x[1]);
        return this.r(t.length ? 'Suas despesas do mês, de ' + brl(p.saidas) + ', equivalem a ' + t.join(' e ') + '.' : 'Não dá para calcular o percentual, porque o saldo está zerado ou negativo.', { tela: 'inicio' });
      }
      if (c.que === 'saldo') return this.r('Seu saldo é ' + brl(this.saldo()) + '.', { tela: 'inicio' });
      if (c.que === 'previsto') return this.r(c.ate < iso(this.hoje) ? 'Só consigo prever daqui para a frente.' : 'Contando tudo o que está agendado, seu saldo ' + this.emData(c.ate) + ' será de ' + brl(this.saldoEm(c.ate)) + '.', { tela: 'inicio' });
      if (c.que === 'aReceber') {
        const L = this.planejados(iso(I.somaDia(this.hoje, 30))).filter(l => l.tipo === 'receita');
        return this.r(L.length ? 'Nos próximos 30 dias você tem ' + brl(this.soma(L, 'receita')) + ' a receber. O próximo é ' + L[0].descricao + ', ' + brl(L[0].valor) + ', ' + this.dataFalada(L[0].data) + '.' : 'Nada a receber nos próximos 30 dias.', { tela: 'contas' });
      }
      if (c.que === 'contas') {
        const h = this.hoje, h30 = iso(new Date(h.getFullYear(), h.getMonth(), h.getDate() + 30));
        const a = this.planejados(h30).filter(l => l.tipo === 'despesa');
        if (!a.length) return this.r('Você não tem contas a pagar nos próximos 30 dias.', { tela: 'contas' });
        const at = a.filter(l => l.data < iso(h)).length;
        return this.r('Até 30 dias, ' + (a.length === 1 ? 'uma conta' : a.length + ' contas') + ', total de ' + brl(this.soma(a, 'despesa')) + (at ? ', ' + at + (at > 1 ? ' atrasadas' : ' atrasada') : '') + '. ' + (at ? 'A mais antiga é ' : 'A próxima é ') + a[0].descricao + ', ' + brl(a[0].valor) + ', ' + this.dataFalada(a[0].data) + '.', { tela: 'contas' });
      }
      if (c.que === 'limite') {
        const g = Object.fromEntries(this.mes(iso(this.hoje).slice(0, 7)).cat), ks = c.categoria ? [c.categoria] : Object.keys(this.d.limites);
        const fs = ks.filter(k => this.d.limites[k]).map(k => { const s = this.d.limites[k] - (g[k] || 0); return k + ': ' + (s >= 0 ? 'restam ' + brl(s) : 'passou ' + brl(-s)); });
        return this.r(fs.length ? fs.join('. ') + '.' : 'Nenhum limite definido' + (c.categoria ? ' para ' + c.categoria : '') + '.', { tela: 'inicio' });
      }
      const p = c.periodo, ls = this.doPeriodo(p.de, p.ate).filter(l => l.pago);
      if (c.que === 'receita') return this.r('Você recebeu ' + brl(this.soma(ls, 'receita')) + ' ' + p.nome + '.');
      if (c.que === 'despesa') {
        if (!c.termo) return this.r('Você gastou ' + brl(this.soma(ls, 'despesa')) + ' ' + p.nome + '.');
        const porNome = ls.filter(l => norm(l.categoria).includes(c.termo) || norm(l.descricao).includes(c.termo));
        return this.r('Você gastou ' + brl(this.soma(porNome, 'despesa')) + ' com ' + c.termo + ' ' + p.nome + '.');
      }
      const e = this.soma(ls, 'receita'), s = this.soma(ls, 'despesa');
      return this.r(I.maiuscula(p.nome) + ', entrou ' + brl(e) + ' e saiu ' + brl(s) + '. ' + (e >= s ? 'Sobrou ' : 'Faltou ') + brl(Math.abs(e - s)) + '.', { tela: 'inicio' });
    }

    proporRestauracao(texto) {
      let d; try { d = JSON.parse(texto); } catch (e) { d = null; }
      if (!valido(d)) return this.r('Esse arquivo não é uma cópia de segurança válida. Nada foi alterado.');
      return this.propor({ titulo: 'Restaurar cópia', semAviso: true, resumo: 'Substituir os dados atuais pela cópia, com ' + d.lancamentos.length + ' lançamentos', feito: 'Cópia restaurada.', fazer: () => { this.d = d; } });
    }
    csv() {
      const q = s => { s = String(s == null ? '' : s); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
      return '\ufeff' + ['Data;Tipo;Descrição;Categoria;Valor;Pagamento;Situação;Parcela'].concat(this.d.lancamentos.slice().sort((a, b) => a.data < b.data ? -1 : 1).map(l =>
        [l.data.split('-').reverse().join('/'), l.tipo, q(l.descricao), q(l.categoria), (l.valor / 100).toFixed(2).replace('.', ','), q(l.pagamento), l.pago ? 'ok' : 'em aberto', q(l.parcela)].join(';'))).join('\r\n');
    }
  }
  const API = { Assistente, brl, pct, NOVO, valido, repete };
  if (typeof module !== 'undefined') module.exports = API; else raiz.Motor = API;
})(this);
