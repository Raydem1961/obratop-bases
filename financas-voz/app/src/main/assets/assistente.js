/* Assistente: guarda os dados e conduz a conversa. Nada é gravado sem um "sim", falado ou tocado. */
(function (raiz) {
  'use strict';
  const I = typeof module !== 'undefined' ? require('./interprete.js') : raiz.Interprete;
  const { norm, iso } = I;
  const brl = c => (c < 0 ? '-' : '') + 'R$ ' + (Math.abs(c) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pct = x => { const v = x * 100; return (v > 0 && v < 1 ? 'menos de 1' : v < 10 ? String(Math.round(v * 10) / 10).replace('.', ',') : Math.round(v)) + '%'; };
  const NOVO = () => ({ versao: 1, seq: 1, base: 0, lancamentos: [], fixas: [], limites: {}, nome: '' });

  // guardar: do saldo para a poupança; resgatar: da poupança para o saldo.
  const TIPOS = ['receita', 'despesa', 'guardar', 'resgatar'];
  function valido(d) {
    const data = x => typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x);
    const cat = x => typeof x.categoria === 'string' && typeof x.descricao === 'string' && TIPOS.includes(x.tipo) && Number.isInteger(x.valor) && x.valor > 0;
    return !!d && d.versao === 1 && (d.nome === undefined || typeof d.nome === 'string') && Number.isInteger(d.seq) && Number.isInteger(d.base) && Array.isArray(d.lancamentos) && Array.isArray(d.fixas) &&
      (d.guardado === undefined || Number.isInteger(d.guardado)) && (!d.cartao || [d.cartao.fecha, d.cartao.vence].every(x => Number.isInteger(x) && x >= 1 && x <= 31)) &&
      (d.metas === undefined || Array.isArray(d.metas) && d.metas.every(m => m && Number.isInteger(m.id) && typeof m.nome === 'string' && !!m.nome && Number.isInteger(m.alvo) && m.alvo > 0 && Number.isInteger(m.base) && (!m.prazo || data(m.prazo)))) &&
      !!d.limites && typeof d.limites === 'object' && Object.values(d.limites).every(Number.isInteger) &&
      d.lancamentos.every(l => l && cat(l) && data(l.data) && (l.compra === undefined || data(l.compra)) && typeof l.pago === 'boolean' && Number.isInteger(l.id)) &&
      d.fixas.every(f => f && cat(f) && Number.isInteger(f.dia) && /^\d{4}-\d\d(-\d\d)?$/.test(f.proximo) &&
        (f.u === undefined || f.u === 'd' || f.u === 'm') && (f.n === undefined || Number.isInteger(f.n) && f.n > 0) && (!f.ate || data(f.ate)));
  }

  /* Uma cópia vem de fora do aplicativo, então passa por uma conferência mais dura que a dos dados do próprio aparelho:
     datas que existem, valores possíveis, números de identificação sem repetição. */
  function validaCopia(d) {
    if (!valido(d)) return false;
    const data = s => s >= '2000-01-01' && s <= '2199-12-31' && iso(I.deIso(s)) === s, MAX = 1e13, val = x => Math.abs(x) <= MAX;
    const ids = d.lancamentos.concat(d.fixas, d.metas || []).map(x => x.id);
    if (ids.some(x => !Number.isSafeInteger(x) || x < 1) || new Set(ids).size !== ids.length || !Number.isSafeInteger(d.seq)) return false;
    if (![d.base, d.guardado || 0].concat(Object.values(d.limites)).every(val)) return false;
    const txt = (x, k) => x == null || typeof x === 'string' && x.length <= k;
    if (!txt(d.nome, 200) || !d.lancamentos.concat(d.fixas).every(x => val(x.valor) && txt(x.descricao, 2000) && txt(x.categoria, 2000) && txt(x.pagamento, 40))) return false;
    if (!(d.metas || []).every(m => val(m.alvo) && val(m.base) && txt(m.nome, 200) && (!m.prazo || data(m.prazo)))) return false;
    if (!d.lancamentos.every(l => data(l.data) && (!l.compra || data(l.compra)) && (l.parcela === undefined || /^\d{1,3}\/\d{1,3}$/.test(l.parcela)))) return false;
    return d.fixas.every(f => f.dia >= 1 && f.dia <= 31 && data(f.proximo.length === 7 ? f.proximo + '-01' : f.proximo) && (!f.ate || data(f.ate)));
  }
  const tem = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  // Palavra inteira, com ou sem plural: "gás" não pode achar "gasolina", nem "luz" achar "Luzia".
  const temPalavra = (t, w) => { const b = w.length > 4 ? w.replace(/(es|s)$/, '') : w.replace(/s$/, '').length > 2 && w.length > 3 ? w.replace(/s$/, '') : w; return new RegExp('(?:^|[^a-z0-9])(?:' + [w, b].map(x => x.replace(/[^a-z0-9]/g, '\\$&')).join('|') + ')(?:s|es)?(?![a-z0-9])').test(t); };

  const entra = l => l.tipo === 'receita' || l.tipo === 'resgatar', sinal = l => entra(l) ? l.valor : -l.valor, total = L => L.reduce((s, l) => s + sinal(l), 0);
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
      const antes = JSON.stringify(this.d), autos = this.emDia();
      if (JSON.stringify(this.d) === antes) return;
      if (!this.gravar(this.d)) { this.d = JSON.parse(antes); return; }
      if (autos.length) this.baixas = autos.map(l => l.id);
    }
    // Traz os dados para o dia de hoje. Roda ao abrir e depois de toda gravação, para que reabrir o aplicativo nunca mude um número.
    emDia() {
      const h = iso(this.hoje); this._fixas(); this.creditoFatura();
      const autos = this.d.lancamentos.filter(l => l.auto && !l.pago && !l.compra && l.data <= h);
      autos.forEach(l => { l.pago = true; });
      return autos;
    }
    // Fatura vencida em que os estornos passaram das compras: não há o que pagar, e o crédito segue para a próxima.
    creditoFatura() {
      const h = iso(this.hoje); if (!this.d.cartao) return;
      for (const f of this.faturas()) {
        if (f.vence >= h || f.total > 0) continue;
        let v = f.vence; while (v < h) v = I.somaMes(v, 1, this.d.cartao.vence);
        f.itens.forEach(l => { if (f.total) l.data = v; else l.pago = true; });
      }
    }
    _fixas() {
      const h = this.hoje, lim = iso(new Date(h.getFullYear(), h.getMonth() + 2, 0));
      for (const f of this.d.fixas) {
        if (f.proximo.length === 7) { const [a, m] = f.proximo.split('-').map(Number); f.proximo = iso(I.diaNoMes(a, m - 1, f.dia)); } // formato da versão 1.1
        while (f.proximo <= lim && (!f.ate || f.proximo <= f.ate)) {
          this.d.lancamentos.push(this.noCartao({ id: this.d.seq++, ...this.copiaFixa(f), data: f.proximo }));
          f.proximo = seguinte(f, f.proximo);
        }
      }
      this.d.fixas = this.d.fixas.filter(f => !f.ate || f.proximo <= f.ate);
    }
    copiaFixa(f) { return { tipo: f.tipo, valor: f.valor, descricao: f.descricao, categoria: f.categoria, pagamento: f.pagamento, pago: false, fixa: f.id, ...(f.meta ? { meta: f.meta } : {}), ...(f.auto ? { auto: true } : {}) }; }

    // Tudo o que está agendado até uma data. "ef" é o dia em que pesa no saldo: o que está atrasado conta como hoje.
    planejados(ate) {
      const h = iso(this.hoje), L = this.d.lancamentos.filter(l => !l.pago).map(l => ({ ...l, ef: l.data < h ? h : l.data })).filter(l => l.ef <= ate);
      for (const f of this.d.fixas) for (let p = f.proximo; p <= ate && (!f.ate || p <= f.ate); p = seguinte(f, p)) {
        const l = this.noCartao({ id: 0, ...this.copiaFixa(f), data: p, virtual: true }); l.ef = l.data < h ? h : l.data; if (!l.pago && l.ef <= ate) L.push(l);
      }
      return L.sort((a, b) => a.ef < b.ef ? -1 : a.ef > b.ef ? 1 : a.data < b.data ? -1 : 1);
    }
    // A agenda mostra cada fatura como um item só.
    agenda(ate) { return this.agrupar(this.planejados(ate)); }
    agrupar(L) {
      const g = {}, r = [];
      for (const l of L) {
        if (!l.compra) { r.push(l); continue; }
        const k = l.data + l.pago;
        if (!g[k]) r.push(g[k] = { id: 0, descricao: 'Fatura do cartão', categoria: 'Cartão', pagamento: null, data: l.data, ef: l.ef, pago: l.pago, fatura: true, n: 0, v: 0 });
        g[k].n++; g[k].v += sinal(l);
      }
      return r.filter(x => !x.fatura || x.v).map(x => { if (x.fatura) { x.tipo = x.v > 0 ? 'receita' : 'despesa'; x.valor = Math.abs(x.v); } return x; });
    }

    /* Extrato do mês: a compra no cartão aparece no dia em que foi feita (sem somar no que saiu) e a fatura, no dia do pagamento. */
    extrato(ym) {
      const h = iso(this.hoje), em = x => x.slice(0, 7) === ym, [a, m] = ym.split('-').map(Number), D = this.d.lancamentos;
      const L = D.filter(l => em(l.data)).concat(this.planejados(iso(new Date(a, m, 0))).filter(l => l.virtual && em(l.data)));
      return this.agrupar(L).concat(D.filter(l => l.compra && em(l.compra) && l.compra <= h).map(l => ({ ...l, fatura: undefined, soCartao: true, vence: l.data, quitada: l.pago, data: l.compra })));
    }

    // ---------- cartão de crédito ----------
    /* Uma compra no crédito guarda o dia da compra em "compra" e o vencimento da fatura em "data". Ela fica em aberto
       e só sai do saldo quando a fatura é paga. Compra feita no dia do fechamento já entra na fatura seguinte. */
    ehCartao(l) { return l.pagamento === 'Crédito' && !!this.d.cartao && !l.semFatura && (l.tipo === 'despesa' || l.tipo === 'receita'); }
    faturaDe(compra) {
      const { fecha, vence } = this.d.cartao, c = I.deIso(compra);
      let f = I.diaNoMes(c.getFullYear(), c.getMonth(), fecha); if (c >= f) f = I.diaNoMes(c.getFullYear(), c.getMonth() + 1, fecha);
      let v = I.diaNoMes(f.getFullYear(), f.getMonth(), vence); if (v <= f) v = I.diaNoMes(f.getFullYear(), f.getMonth() + 1, vence);
      return iso(v);
    }
    fechaDe(venc) { const v = I.deIso(venc), f = I.diaNoMes(v.getFullYear(), v.getMonth(), this.d.cartao.fecha); return iso(f < v ? f : I.diaNoMes(v.getFullYear(), v.getMonth() - 1, this.d.cartao.fecha)); }
    // Coloca a compra na fatura certa. Se essa fatura já venceu, conta como paga no vencimento.
    noCartao(l, venc) {
      if (!this.ehCartao(l)) return l;
      const compra = l.compra || l.data, data = venc || this.faturaDe(compra); delete l.auto;
      return Object.assign(l, { compra, data, pago: data < iso(this.hoje) });
    }
    // Faturas em aberto, da mais antiga para a mais nova.
    faturas() {
      const h = iso(this.hoje), g = {};
      this.d.lancamentos.forEach(l => { if (l.compra && !l.pago) (g[l.data] = g[l.data] || []).push(l); });
      return Object.keys(g).sort().map(v => ({ vence: v, fecha: this.d.cartao ? this.fechaDe(v) : v, itens: g[v].sort((a, b) => a.compra < b.compra ? -1 : a.compra > b.compra ? 1 : a.id - b.id), total: -total(g[v]) }))
        .map(f => ({ ...f, fechada: f.fecha <= h }));
    }
    parcelas() {
      const g = {}; this.d.lancamentos.forEach(l => { if (l.parcela && !l.pago) { const k = (l.g || '') + l.descricao; (g[k] = g[k] || { descricao: l.descricao, n: 0, valor: 0, ate: '' }); g[k].n++; g[k].valor += l.valor; if (l.data > g[k].ate) g[k].ate = l.data; } });
      return Object.values(g);
    }
    // O que foi gasto no período, com as compras no cartão contadas no dia da compra.
    consumo(de, ate) {
      const h = iso(this.hoje);
      return this.d.lancamentos.filter(l => l.tipo === 'despesa' && (l.compra ? l.compra >= de && l.compra <= ate && l.compra <= h : l.pago && l.data >= de && l.data <= ate));
    }
    gastoPorCategoria(ym) { const g = {}; this.consumo(ym + '-01', ym + '-31').forEach(l => { g[l.categoria] = (g[l.categoria] || 0) + l.valor; }); return g; }
    guardado() { return (this.d.guardado || 0) + this.d.lancamentos.reduce((s, l) => s + (l.pago ? l.tipo === 'guardar' ? l.valor : l.tipo === 'resgatar' ? -l.valor : 0 : 0), 0); }

    // ---------- metas ----------
    /* Uma meta é uma parte da poupança com nome, valor e talvez um prazo. O que já foi guardado para ela vem dos
       lançamentos com "meta" igual ao id, mais "base", que é o que a pessoa disse já ter. */
    meta(id) { return (this.d.metas || []).find(m => m.id === id) || null; }
    naMeta(id) { const m = this.meta(id); return m ? m.base + this.d.lancamentos.reduce((s, l) => s + (l.pago && l.meta === id ? -sinal(l) : 0), 0) : 0; }
    // Meta citada na frase: vale a que tiver mais palavras do nome.
    acharMeta(n) {
      let r = null, melhor = 0;
      for (const m of this.d.metas || []) { const ws = norm(m.nome).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !/^(meta|para|das|dos|poupanca)$/.test(w)), k = ws.filter(w => new RegExp('\\b' + w + '\\b').test(n)).length / (ws.length || 1); if (k > melhor) { melhor = k; r = m; } }
      return r;
    }
    andamento(m) {
      const h = this.hoje, tem = this.naMeta(m.id), falta = Math.max(0, m.alvo - tem), r = { ...m, tem, falta, parte: Math.max(0, tem / m.alvo) };
      if (!falta) return r;
      if (m.prazo) {
        const p = I.deIso(m.prazo); r.venceu = m.prazo < iso(h);
        if (!r.venceu) { r.meses = Math.max(1, (p.getFullYear() - h.getFullYear()) * 12 + p.getMonth() - h.getMonth()); r.porMes = Math.ceil(falta / r.meses); }
      }
      // No ritmo do que já está programado para essa meta, quando ela fica completa?
      if (this.d.fixas.some(f => f.meta === m.id)) { let s = tem; for (const l of this.planejados(I.somaMes(iso(h), 240))) if (l.meta === m.id && (s -= sinal(l)) >= m.alvo) { r.chega = l.ef; break; } }
      return r;
    }
    metas() { return (this.d.metas || []).map(m => this.andamento(m)); }
    mesAno(s) { const d = I.deIso(s); return I.MESES[d.getMonth()].replace('marco', 'março') + ' de ' + d.getFullYear(); }
    dica(x) {
      if (!x.falta) return 'Meta alcançada';
      if (x.venceu) return 'O prazo terminou em ' + this.mesAno(x.prazo);
      return [x.porMes && 'guarde ' + brl(x.porMes) + ' por mês para chegar até ' + this.mesAno(x.prazo), x.chega && 'no ritmo programado, chega em ' + this.mesAno(x.chega)].filter(Boolean).map((t, i) => i ? t : I.maiuscula(t)).join('; ');
    }
    contaMeta(m) { const x = this.andamento(m), d = this.dica(x); return x.falta ? m.nome + ': ' + brl(x.tem) + ' de ' + brl(m.alvo) + ', ' + pct(x.parte) + '. Faltam ' + brl(x.falta) + '.' + (d ? ' ' + d + '.' : '') : m.nome + ': meta alcançada, com ' + brl(x.tem) + ' guardados.'; }
    // Liga o dinheiro guardado ou resgatado à meta citada na frase.
    ligarMeta(l, texto) {
      if (l.tipo !== 'guardar' && l.tipo !== 'resgatar') return l;
      const m = this.acharMeta(norm(texto)); if (m) l.meta = m.id;
      return l;
    }
    // "coloquei 200 na viagem", quando Viagem é uma meta, quer dizer "na meta viagem".
    comMeta(texto) {
      const n = norm(texto), m = !I.POUP.test(n) && /^(ja )?(coloquei|depositei|transferi|juntei|separei|mandei|passei|botei|tirei|retirei|peguei|resgatei)\b/.test(n) && this.acharMeta(n);
      return m ? texto + ' na meta' : texto;
    }
    proporMeta(c) {
      if (!c.valor) { this.pend = { tipo: 'metaValor', c }; return this.r('Quanto você quer juntar' + (c.nome ? ' para ' + c.nome : '') + '?', { ouvir: true }); }
      if (!c.nome) { this.pend = { tipo: 'metaNome', c }; return this.r('Para que é essa meta? Diga, por exemplo: viagem.', { ouvir: true }); }
      const ja = (this.d.metas || []).find(m => norm(m.nome) === norm(c.nome));
      if (ja) return this.r('Você já tem a meta ' + ja.nome + ', de ' + brl(ja.alvo) + '. Para mudar, diga: mudar a meta ' + ja.nome + ' para ' + brl(c.valor) + '.');
      const h = iso(this.hoje); if (c.prazo && c.prazo < h) c.prazo = null;
      const m = { id: 0, nome: c.nome, alvo: c.valor, base: 0, ...(c.prazo ? { prazo: c.prazo } : {}) };
      const falta = c.prazo ? Math.max(1, (+c.prazo.slice(0, 4) - this.hoje.getFullYear()) * 12 + +c.prazo.slice(5, 7) - 1 - this.hoje.getMonth()) : 0;
      return this.propor({ tipo: 'meta', c, titulo: 'Nova meta', resumo: 'Meta ' + m.nome + ', juntar ' + brl(m.alvo) + (falta ? ' até ' + this.mesAno(m.prazo) + '. Dá ' + brl(Math.ceil(m.alvo / falta)) + ' por mês' : ''),
        feito: 'Meta gravada. Para guardar, diga: guardei cem reais para ' + m.nome + '.', fazer: () => { m.id = this.d.seq++; (this.d.metas = this.d.metas || []).push(m); } });
    }
    // "guardei 300" quando já havia esse depósito programado: dá baixa nele em vez de contar duas vezes.
    programado(l) {
      if ((l.tipo !== 'guardar' && l.tipo !== 'resgatar') || !l.pago || l.rec) return null;
      const lim = iso(I.somaDia(this.hoje, 10)), x = this.abertas().find(a => a.tipo === l.tipo && (a.meta || 0) === (l.meta || 0) && a.data <= lim);
      return x && { conta: x, valor: l.valor, resumo: this.descreve(l) + ', que estava programado para ' + this.dataFalada(x.data), fazer: () => { x.pago = true; x.valor = l.valor; x.data = l.data; delete x.auto; x.g = this.d.seq++; } };
    }
    feitoGuardar(l) {
      if (!l.meta || !l.pago) return l.pago ? 'Gravado.' : 'Agendado.';
      const x = this.andamento(this.meta(l.meta)); return 'Gravado. ' + (x.falta ? x.nome + ' está em ' + pct(x.parte) + ' da meta, faltam ' + brl(x.falta) + '.' : 'Parabéns! Você alcançou a meta ' + x.nome + '.');
    }

    /* Quanto dá para gastar por dia até o fim do mês sem o saldo ficar negativo em nenhum dia, contando o agendado
       e já separando o que vence nos 10 primeiros dias do mês seguinte.
       Recebimento atrasado não entra, porque ainda não é certo. */
    podeGastar() {
      const h = this.hoje, hj = iso(h), fim = new Date(h.getFullYear(), h.getMonth() + 1, 0), dias = fim.getDate() - h.getDate() + 1;
      const L = this.planejados(iso(I.somaDia(fim, 10))).filter(l => !(entra(l) && l.data < hj)), fm = iso(fim);
      const em = x => this.saldo() + total(L.filter(l => l.ef <= x)); let porDia = Infinity, depois = 0;
      for (let k = 1; k <= dias + 10; k++) { const s = em(iso(I.somaDia(h, k - 1))); porDia = Math.min(porDia, s / Math.min(k, dias)); if (k > dias) depois = Math.max(depois, em(fm) - s); }
      return { fim: fm, dias, porDia: Math.max(0, Math.floor(porDia)), depois, ateDepois: iso(I.somaDia(fim, 10)) };
    }
    saldoEm(ate) { return this.saldo() + this.planejados(ate).reduce((s, l) => s + sinal(l), 0); }

    // ---------- cálculos ----------
    saldo() { return this.d.base + this.d.lancamentos.reduce((s, l) => s + (l.pago ? sinal(l) : 0), 0); }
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
    inicial(ym) { return this.d.base + this.d.lancamentos.reduce((s, l) => s + (l.pago && l.data < ym + '-01' ? sinal(l) : 0), 0); }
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
      const final = inicial + total(m.ls.filter(l => l.pago)) + total(plano), f = b => b > 0 ? saidas / b : null;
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
        const tr = total(r), tf = total(f); s += tr; q += tr + tf;
        dias.push({ dia: i, saldo: futuro ? q : s, prev: q, futuro, hoje: x === h, entrou: e, saiu: g, aEntrar: fe, aSair: fg, guardou: -(tr + tf - e + g - fe + fg) });
      }
      return dias;
    }
    // ---------- cópia de segurança ----------
    // copiaEm é o dia da última cópia salva; quem cuida dele é a tela. Com poucos lançamentos ainda não vale incomodar.
    copiaVence() { return this.d.lancamentos.length < 10 ? null : this.copiaEm ? I.somaMes(this.copiaEm, 1) : iso(this.hoje); }

    // ---------- resumo e comparações ----------
    nomeMes(ym) { return I.MESES[+ym.slice(5) - 1].replace('marco', 'março'); }
    mesAntes(ym, k) { return I.somaMes(ym + '-01', -(k || 1)).slice(0, 7); }
    /* Números de um mês, os mesmos da tela inicial. antes é o que saiu no mês anterior, ou null se não havia nada anotado. */
    resumoMes(ym) {
      const p = this.painel(ym), a = this.painel(this.mesAntes(ym)), feitos = p.ls.filter(l => l.pago);
      return { ym, vazio: !feitos.length, entrou: p.entradas, saiu: p.saidas, sobrou: p.entradas - p.saidas, topo: p.cat[0] || null, guardou: this.soma(feitos, 'guardar') - this.soma(feitos, 'resgatar'), antes: a.saidas || null };
    }
    contraAntes(r) {
      if (!r.antes || r.ym >= iso(this.hoje).slice(0, 7)) return '';
      const d = r.saiu - r.antes, m = this.nomeMes(this.mesAntes(r.ym));
      return d ? 'Saiu ' + brl(Math.abs(d)) + ' a ' + (d > 0 ? 'mais' : 'menos') + ' que em ' + m : 'Saiu o mesmo que em ' + m;
    }
    falaResumo(r, nome) {
      if (r.vazio) return 'Nada anotado ' + nome + '.';
      return [I.maiuscula(nome) + ', entrou ' + brl(r.entrou) + ' e saiu ' + brl(r.saiu), (r.sobrou >= 0 ? 'Sobrou ' : 'Faltou ') + brl(Math.abs(r.sobrou)), r.topo && 'O maior peso foi ' + r.topo[0] + ', com ' + brl(r.topo[1]),
        r.guardou && (r.guardou > 0 ? 'Você guardou ' : 'Você tirou da poupança ') + brl(Math.abs(r.guardou)), this.contraAntes(r)].filter(Boolean).join('. ') + '.';
    }
    // Nos primeiros dias do mês, o resumo do mês que terminou.
    resumoNovo() {
      const h = iso(this.hoje); if (+h.slice(8) > 7) return null;
      const r = this.resumoMes(this.mesAntes(h.slice(0, 7))); return r.vazio ? null : r;
    }
    comparar(c) {
      const h = iso(this.hoje), a = c.periodo, u = a.u, dia = +h.slice(8), com = c.termo ? ' com ' + (c.termoDito || c.termo) : '';
      const de = u === 'semana' ? iso(I.somaDia(this.hoje, -((this.hoje.getDay() + 6) % 7))) : h.slice(0, u === 'ano' ? 4 : 7) + (u === 'ano' ? '-01-01' : '-01');
      // Compara trechos iguais: do dia 1 ao dia 10 contra do dia 1 ao dia 10.
      let ate = u === 'semana' ? iso(I.somaDia(I.deIso(a.de), (this.hoje.getDay() + 6) % 7)) : u === 'ano' ? a.de.slice(0, 4) + h.slice(4) : a.de.slice(0, 8) + h.slice(8); if (ate > a.ate) ate = a.ate;
      const f = (x, y) => this.soma(this.consumo(x, y).filter(l => !c.termo || this.temTermo(l, c.termo)), 'despesa'), ja = f(de, h), parte = f(a.de, ate), tudo = f(a.de, a.ate), d = ja - parte;
      if (!tudo) return this.r('Não tenho gastos anotados' + com + ' ' + a.nome + ' para comparar. ' + I.maiuscula({ semana: 'nesta semana', ano: 'neste ano' }[u] || 'neste mês') + ', você gastou ' + brl(ja) + com + '.');
      return this.r('Até hoje, você gastou ' + brl(ja) + com + ' ' + ({ semana: 'nesta semana', ano: 'neste ano' }[u] || 'neste mês') + '. ' + I.maiuscula(a.nome) + ', até ' + (u === 'semana' ? 'o mesmo dia da semana' : u === 'ano' ? 'esta mesma data' : 'o dia ' + (+ate.slice(8))) + ', eram ' + brl(parte) + '. ' +
        (d ? 'São ' + brl(Math.abs(d)) + ' a ' + (d > 0 ? 'mais' : 'menos') + (parte ? ', ou ' + pct(Math.abs(d) / parte) : '') : 'Está igual') + '.' + (ate < a.ate ? ' O total ' + a.nome + ' foi ' + brl(tudo) + '.' : ''));
    }
    temTermo(l, t) { return temPalavra(norm(l.categoria), t) || temPalavra(norm(l.descricao), t); }
    /* Filtra pelo que a pessoa disse. Se nada tem esse nome, mas ele é de uma categoria conhecida ("comida" é de
       Alimentação), responde pela categoria e diz isso. */
    porTermo(L, c, tipo) {
      const nome = c.termoDito || c.termo; if (!c.termo) return { L, com: '' };
      const x = L.filter(l => this.temTermo(l, c.termo)), cat = !x.length && I.acharCategoria(c.termo, tipo || 'despesa');
      const y = cat ? L.filter(l => l.categoria === cat) : []; return y.length ? { L: y, com: ' com ' + cat } : { L: x, com: ' com ' + nome };
    }
    /* Quanto costuma sair por mês em cada categoria: média dos últimos 3 meses completos. O mês em que a pessoa começou
       a usar só entra se ela começou logo no início. Precisa de 2 meses, e de gasto na categoria em pelo menos 2 deles. */
    costume() {
      const D = this.d.lancamentos, hm = iso(this.hoje).slice(0, 7), prim = D.reduce((x, l) => { const d = l.compra || l.data; return !x || d < x ? d : x; }, ''), g = {};
      if (!prim) return g;
      const ini = +prim.slice(8) > 5 ? this.mesAntes(prim.slice(0, 7), -1) : prim.slice(0, 7), ms = [1, 2, 3].map(k => this.mesAntes(hm, k)).filter(m => m >= ini);
      if (ms.length < 2) return g;
      ms.forEach(m => Object.entries(this.gastoPorCategoria(m)).forEach(([c, v]) => { if (v > 0) (g[c] = g[c] || []).push(v); }));
      return Object.fromEntries(Object.entries(g).filter(x => x[1].length > 1).map(([c, v]) => [c, Math.round(v.reduce((a, b) => a + b) / ms.length)]));
    }

    // Texto do lembrete de cada um dos próximos 45 dias, para o Android avisar mesmo com o app fechado.
    lembretes() {
      const L = this.agenda(iso(I.somaDia(this.hoje, 46))), r = {};
      const nomes = x => x.slice(0, 3).map(l => (l.tipo === 'receita' ? 'receber ' : l.tipo === 'guardar' ? 'guardar na ' : l.tipo === 'resgatar' ? 'resgatar da ' : '') + l.descricao + ' ' + brl(l.valor) + (l.auto ? ' (automático)' : '')).join(', ') + (x.length > 3 ? ' e mais ' + (x.length - 3) : '');
      for (let i = 0; i <= 45; i++) {
        const d = iso(I.somaDia(this.hoje, i)), am = iso(I.somaDia(this.hoje, i + 1)), a = L.filter(l => l.data === d), b = L.filter(l => l.data === am);
        const mp = d.slice(8) === '01' && this.mesAntes(d.slice(0, 7)), resumo = mp && this.d.lancamentos.some(l => l.data.slice(0, 7) === mp && l.pago) && 'O resumo de ' + this.nomeMes(mp) + ' está pronto no aplicativo';
        // Um aviso por mês: no dia em que a cópia completa um mês ou, se nunca houve cópia, no dia 1.
        const cv = this.copiaVence(), dc = cv && (this.copiaEm ? +this.copiaEm.slice(8) : 1), [aa, mm] = d.split('-').map(Number), copia = cv && d >= cv && d === iso(I.diaNoMes(aa, mm - 1, dc)) && 'Hora de salvar uma cópia de segurança dos seus dados';
        const t = [a.length && 'Hoje: ' + nomes(a), b.length && 'Amanhã: ' + nomes(b), resumo, copia].filter(Boolean).join('. ');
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
      const g = this.gastoPorCategoria(hj.slice(0, 7));
      for (const [c, lim] of Object.entries(this.d.limites)) {
        const v = g[c] || 0;
        if (v > lim) add('limite!' + c, true, c + ' passou do limite em ' + brl(v - lim), 'cat:' + c);
        else if (v >= lim * 0.8) add('limite' + c, false, c + ' já usou ' + pc(v / lim) + ' do limite', 'cat:' + c);
      }
      for (const [c, m] of Object.entries(this.costume())) if (!tem(this.d.limites, c) && g[c] > m * 1.2 && g[c] - m >= 5000)
        add('fora' + c, false, c + ' já soma ' + brl(g[c]) + ' neste mês, acima do que você costuma gastar no mês inteiro, ' + brl(m), 'cat:' + c);
      const ab = this.agrupar(this.abertas()).filter(l => l.tipo === 'despesa'), d3 = iso(new Date(h.getFullYear(), h.getMonth(), h.getDate() + 3));
      const at = ab.filter(l => l.data < hj), px = ab.filter(l => l.data >= hj && l.data <= d3), soma = x => brl(this.soma(x, 'despesa'));
      if (at.length) add('atrasada', true, (at.length === 1 ? at[0].descricao + ' está atrasada: ' : at.length + ' contas atrasadas, total de ') + soma(at), 'contas');
      if (px.length) add('vence', false, (px.length === 1 ? px[0].descricao + ' vence ' + this.dataFalada(px[0].data) + ': ' : px.length + ' contas vencem em até 3 dias, total de ') + soma(px), 'contas');
      const neg = this.diaNegativo();
      if (neg) add('previsao', false, 'Pelo que está agendado, seu saldo fica negativo ' + this.emData(neg.data) + ': ' + brl(neg.saldo), 'contas');
      const bx = (this.baixas || []).map(id => this.d.lancamentos.find(l => l.id === id)).filter(l => l && l.pago);
      if (bx.length) add('baixas', false, 'Baixa automática: ' + bx.map(l => l.descricao + ' ' + brl(l.valor)).join(', '), 'lancamentos');
      const cv = this.copiaVence();
      if (cv && cv <= hj) add('copia', false, (this.copiaEm ? 'Sua última cópia de segurança tem mais de um mês' : 'Você ainda não salvou uma cópia de segurança') + '. Toque aqui para salvar e escolha o Google Drive', 'copia');
      return L.sort((a, b) => b.grave - a.grave);
    }
    saudacao() {
      const h = this.agora().getHours();
      return h >= 5 && h < 12 ? 'Bom dia' : h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite';
    }

    dataFalada(s) {
      const h = this.hoje, o = new Date(h.getFullYear(), h.getMonth(), h.getDate() - 1), a = new Date(h.getFullYear(), h.getMonth(), h.getDate() + 1);
      if (s === iso(h)) return 'hoje'; if (s === iso(o)) return 'ontem'; if (s === iso(a)) return 'amanhã';
      const d = I.deIso(s), mes = I.MESES[d.getMonth()].replace('marco', 'março');
      return (d.getDate() === 1 ? 'primeiro' : d.getDate()) + ' de ' + mes + (d.getFullYear() !== h.getFullYear() ? ' de ' + d.getFullYear() : '');
    }
    emData(s) { const f = this.dataFalada(s); return /^\d|^primeiro/.test(f) ? 'em ' + f : f; }
    descreve(l) {
      const venc = l.compra ? l.data : !l.id && this.ehCartao(l) ? this.faturaDe(l.data) : null, dia = l.compra || l.data;
      const p = [{ receita: 'Receita', despesa: 'Despesa', guardar: 'Guardar', resgatar: 'Resgatar' }[l.tipo] + (l.tipo === 'receita' || l.tipo === 'despesa' ? ' de ' : ' ') + brl(l.valor), { guardar: l.meta ? 'para a meta ' + (this.meta(l.meta) || {}).nome : 'na poupança' + ((this.d.metas || []).length ? ', sem meta' : ''), resgatar: l.meta ? 'da meta ' + (this.meta(l.meta) || {}).nome : 'da poupança' }[l.tipo] || l.descricao];
      if (norm(l.categoria) !== norm(l.descricao) && !['guardar', 'resgatar'].includes(l.tipo)) p.push('categoria ' + l.categoria);
      if (l.rec) p.push(repete({ ...l.rec, dia: l.fixa, data: l.data }) + ', a partir de ' + this.dataFalada(l.data) + (l.rec.vezes ? ', ' + l.rec.vezes + (l.rec.vezes > 1 ? ' vezes' : ' vez') : l.rec.ate ? ', até ' + this.dataFalada(l.rec.ate) : ''));
      else if (l.parcelas > 1) p.push('em ' + l.parcelas + ' vezes, primeira parcela ' + this.dataFalada(l.data));
      else p.push((l.pago || venc || l.tipo === 'guardar' || l.tipo === 'resgatar' ? '' : l.tipo === 'receita' ? 'a receber ' : 'a pagar ') + this.dataFalada(dia));
      if (venc) p.push(l.rec ? 'no cartão' : 'no cartão, ' + (l.parcelas > 1 ? 'começando na fatura de ' : 'fatura de ') + this.dataFalada(venc) + (venc < iso(this.hoje) ? ', que já venceu e conta como paga' : ''));
      else if (l.pagamento) p.push(l.pagamento);
      if (l.auto && !l.pago) p.push('com baixa automática no dia');
      return p.join(', ');
    }

    // ---------- conversa ----------
    r(fala, extra) { return Object.assign({ fala, ouvir: false }, extra); }
    propor(p) { this.pend = p; return this.r(p.resumo + '. Confirma?', { ouvir: true }); }
    proporLanc(l) {
      if (!l.descricao) l.descricao = l.categoria;
      if (!l.valor) { this.pend = { tipo: 'valor', l }; return this.r(l.moeda ? 'Quanto deu em reais?' : 'Qual foi o valor de ' + l.descricao + '?', { ouvir: true }); }
      if (l.semData) { this.pend = { tipo: 'data', l }; return this.r('Para que dia?', { ouvir: true }); }
      if (this.faltaCartao(l)) return this.perguntarCartao(() => this.proporLanc(l), () => { l.semFatura = true; });
      this.lembrarCategoria(l);
      if (l.tipo === 'guardar' || l.tipo === 'resgatar') {
        const x = this.programado(l), tem = l.meta ? this.naMeta(l.meta) : this.guardado(), aviso = l.tipo === 'resgatar' && l.pago && l.valor > tem ? '. Atenção: só há ' + brl(tem) + ' guardados aí' : '';
        return this.propor({ tipo: 'lancar', l, resumo: (x ? x.resumo : this.descreve(l)) + aviso, aviso: x ? 'Já estava programado para ' + this.dataFalada(x.conta.data) + ', e vai dar baixa nele.' : aviso.replace(/^\. /, '') + (aviso ? '.' : ''), titulo: 'Poupança', fazer: x ? x.fazer : () => this.incluir(l), feito: () => this.feitoGuardar(l) });
      }
      return this.propor({ tipo: 'lancar', l, resumo: this.descreve(l), titulo: 'Novo lançamento', fazer: () => this.incluir(l), feito: l.pago || this.ehCartao(l) ? 'Gravado.' : 'Agendado.' });
    }
    lembrarCategoria(l) {
      const igual = !l.categoriaDita && this.d.lancamentos.filter(x => x.tipo === l.tipo && norm(x.descricao) === norm(l.descricao)).pop();
      if (igual) l.categoria = igual.categoria;
    }
    faltaCartao(l) { return l.pagamento === 'Crédito' && !this.d.cartao && !l.semFatura && !this.semCartao && (l.tipo === 'despesa' || l.tipo === 'receita'); }
    perguntarCartao(seguir, pular) {
      this.pend = { tipo: 'cartao', seguir, pular };
      return this.r('Que dia a fatura do cartão fecha e que dia vence? Diga, por exemplo: fecha dia 25 e vence dia 5. Ou diga pular, para descontar do saldo agora.', { ouvir: true });
    }
    proporCartao(fecha, vence, seguir) {
      const est = !fecha; if (!fecha) fecha = (vence + 22) % 30 + 1; // costuma fechar uns 7 dias antes
      return this.propor({ tipo: 'cartaoDias', seguir, titulo: 'Cartão de crédito', resumo: 'Cartão com fatura que fecha no dia ' + fecha + (est ? ', estimado,' : '') + ' e vence no dia ' + vence, feito: 'Cartão gravado.',
        fazer: () => {
          this.d.cartao = { fecha, vence }; const h = iso(this.hoje);
          // As compras em aberto e as parcelas que ainda vão vencer passam para as faturas; o que já saiu do saldo fica como está.
          this.d.lancamentos.forEach(l => { if (!l.pago && l.pagamento === 'Crédito' && (l.compra || l.data > h)) { delete l.semFatura; this.noCartao(l); } });
        } });
    }
    semMeta() { const L = this.d.metas || []; return this.r(L.length ? 'Não achei essa meta. Você tem: ' + L.map(m => m.nome).join(', ') + '.' : 'Você ainda não tem metas. Diga, por exemplo: quero juntar cinco mil reais para a viagem até julho.'); }
    // Vários lançamentos em uma frase só, confirmados juntos.
    proporVarios(fs, texto) {
      const cs = fs.map(f => I.interpretar(f, this.hoje)), ops = [];
      if (!cs.every(c => (c.acao === 'lancar' || c.acao === 'pagar') && c.lanc)) return null;
      for (const [i, c] of cs.entries()) {
        const l = this.ligarMeta(c.lanc, fs[i]); if (!l.descricao) l.descricao = l.categoria;
        if (!l.valor || l.semData) return this.r('Não entendi ' + (l.valor ? 'o dia' : 'o valor') + ' de ' + l.descricao + '. Fale um lançamento por vez.');
        if (this.faltaCartao(l)) return this.perguntarCartao(() => this.comando(texto), () => { this.semCartao = true; });
        const b = c.acao === 'pagar' ? this.baixa(c) : this.programado(l);
        if (b && ops.some(o => o.conta === b.conta)) return this.r('As duas partes parecem ser da mesma conta. Fale um pagamento por vez.');
        if (b) { ops.push({ resumo: b.resumo, tipo: b.conta.tipo, descricao: b.conta.descricao, valor: b.valor, conta: b.conta, fazer: b.fazer }); continue; }
        this.lembrarCategoria(l); ops.push({ resumo: this.descreve(l), tipo: l.tipo, descricao: l.descricao, valor: l.valor, categoria: l.categoria, fazer: () => this.incluir(l), agenda: !l.pago && !this.ehCartao(l) });
      }
      return this.propor({ tipo: 'varios', ops, titulo: 'Vários lançamentos', resumo: ops.length + ' lançamentos. ' + ops.map(o => o.resumo).join('. '), feito: ops.some(o => o.agenda) ? 'Agendado.' : 'Gravados ' + ops.length + ' lançamentos.', fazer: () => ops.forEach(o => o.fazer()) });
    }

    // Baixa de uma conta em aberto, inteira ou em parte. null se a conta não existir.
    baixa(c, inteira) {
      const h = iso(this.hoje), ab = this.abertas().filter(x => !x.compra && (!c.lanc || x.tipo === c.lanc.tipo)), l = this.achar(c.alvo, ab);
      if (!l) return null;
      const dito = c.lanc && c.lanc.valor, valor = c.metade && !dito && !inteira ? Math.round(l.valor / 2) : dito || l.valor, data = c.lanc && c.lanc.data <= h ? c.lanc.data : h, pg = c.lanc && c.lanc.pagamento, rec = l.tipo === 'receita';
      if (c.parte && !inteira && valor < l.valor) return { conta: l, valor, parte: true,
        resumo: (rec ? 'Receber ' : 'Pagar ') + brl(valor) + ' de ' + l.descricao + ' ' + this.dataFalada(data) + ' e deixar ' + brl(l.valor - valor) + ' em aberto para ' + this.dataFalada(l.data),
        fazer: () => this.pagarParte(l, valor, data, pg) };
      const venc = l.data;
      return { conta: l, valor, resumo: 'Marcar ' + l.descricao + ', de ' + brl(valor) + ', com vencimento ' + this.dataFalada(venc) + ', como ' + (rec ? 'recebida' : 'paga') + ' ' + this.dataFalada(data),
        fazer: () => { l.pago = true; l.valor = valor; l.data = data; delete l.auto; if (pg) { l.pagamento = pg; if (pg === 'Crédito') this.noCartao(l); } } };
    }
    pagarParte(l, valor, data, pg) {
      l.valor -= valor;
      const x = { ...l, id: this.d.seq++, valor, data, pago: true, ...(pg ? { pagamento: pg } : {}) }; delete x.auto; x.g = x.id;
      this.d.lancamentos.push(pg === 'Crédito' && !l.compra ? this.noCartao(x) : x);
    }
    proporBaixa(c, inteira) {
      const b = this.baixa(c, inteira); if (!b) return null;
      if (c.lanc && this.faltaCartao(c.lanc)) return this.perguntarCartao(() => this.proporBaixa(c, inteira), () => { this.semCartao = true; });
      const r = this.propor({ tipo: 'baixa', parte: b.parte && c, titulo: 'Dar baixa', resumo: b.resumo, feito: 'Baixa gravada.', fazer: b.fazer });
      if (b.parte) r.fala += ' Se foi a conta inteira, diga: foi tudo.';
      return r;
    }
    pagarFatura(c) {
      const h = iso(this.hoje), novo = (valor, descricao) => ({ tipo: 'despesa', valor, data: c.data, descricao, categoria: 'Outros', categoriaDita: true, pagamento: null, parcelas: 1, fixa: null, rec: null, pago: true });
      const f = this.faturas()[0], itens = f ? f.itens.filter(l => f.fechada || l.compra <= h) : [], T = -total(itens);
      if (T <= 0) {
        if (!c.valor) return this.r('Não há compras lançadas para pagar na fatura. Se quiser registrar mesmo assim, diga: paguei a fatura de quinhentos reais.');
        const de = iso(I.somaDia(this.hoje, -45)), ja = this.soma(this.d.lancamentos.filter(l => l.pagamento === 'Crédito' && l.pago && !l.compra && l.data >= de && l.data <= h), 'despesa');
        return this.propor({ tipo: 'fatura', titulo: 'Pagar fatura', resumo: 'Despesa de ' + brl(c.valor) + ', Fatura do cartão, ' + this.dataFalada(c.data) + (ja ? '. Atenção: ' + brl(ja) + ' em compras no crédito já saíram do saldo, e isso pode contar duas vezes' : ''), feito: 'Gravado.', fazer: () => this.incluir(novo(c.valor, 'Fatura do cartão')) });
      }
      const v = c.valor || (c.metade ? Math.round(T / 2) : T), resto = T - v;
      return this.propor({ tipo: 'fatura', titulo: 'Pagar fatura', feito: 'Fatura gravada.',
        resumo: 'Pagar ' + brl(v) + ' da fatura do cartão que vence ' + this.dataFalada(f.vence) + (f.fechada ? '' : ', que ainda não fechou') + ', ' + this.dataFalada(c.data) + (resto > 0 ? ', e deixar ' + brl(resto) + ' em aberto' : resto < 0 ? '. São ' + brl(-resto) + ' a mais que as compras lançadas, que entram como outros gastos do cartão' : ''),
        fazer: () => {
          let falta = Math.min(v, T); const paga = l => { l.pago = true; l.data = c.data; };
          itens.filter(l => l.tipo === 'receita').forEach(l => { falta += l.valor; paga(l); });
          for (const l of itens) { if (l.tipo === 'receita' || falta <= 0) continue; if (l.valor <= falta) { falta -= l.valor; paga(l); } else { this.pagarParte(l, falta, c.data); falta = 0; } }
          if (resto < 0) this.incluir(novo(-resto, 'Outros gastos do cartão'));
        } });
    }
    // "g" junta o que nasceu da mesma fala; o maior g é o último lançamento falado.
    incluir(l) { const g = this.d.seq; this._incluir(l); this.d.lancamentos.forEach(x => { if (x.id >= g) x.g = g; }); }
    _incluir(l) {
      const base = { tipo: l.tipo, descricao: l.descricao, categoria: l.categoria, pagamento: l.pagamento, ...(l.meta ? { meta: l.meta } : {}) };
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
        this.d.lancamentos.push(this.noCartao({ ...(l.semFatura ? { semFatura: true } : {}), id: this.d.seq++, ...base, valor: cada + (i < sobra ? 1 : 0), data, pago: n > 1 ? l.pago && data <= iso(this.hoje) : l.pago, ...(n > 1 ? { parcela: (i + 1) + '/' + n } : {}) }, this.ehCartao(l) ? I.somaMes(this.faturaDe(l.data), i, this.d.cartao.vence) : null));
      }
    }
    executar(p) {
      this.pend = null;
      const antes = JSON.stringify(this.d), havia = this.alertas().map(a => a.chave);
      let feito, ok = false;
      try { p.fazer(); this.emDia(); feito = typeof p.feito === 'function' ? p.feito() : p.feito; ok = this.gravar(this.d); } catch (e) { ok = false; }
      if (!ok) { this.d = JSON.parse(antes); return this.r('Não consegui gravar no aparelho. Nada foi alterado.', { erro: true }); }
      if (p.desfaz) this.hist.pop(); else { this.hist.push(antes); if (this.hist.length > 20) this.hist.shift(); }
      // Avisa em voz alta só o que esta gravação acabou de provocar.
      const novos = p.desfaz || p.semAviso ? [] : this.alertas().filter(a => !havia.includes(a.chave) && a.chave !== 'vence' && a.chave !== 'copia');
      const seq = p.seguir && p.seguir();
      if (seq) return { ...seq, fala: feito + ' ' + seq.fala, gravou: true };
      return this.r(feito + (novos.length ? ' Atenção: ' + novos.map(a => a.texto).join('. ') + '.' : ''), { gravou: true, alerta: novos.length > 0 });
    }
    proporNome(nome) {
      return this.propor({ tipo: 'nome', nome, titulo: 'Seu nome', resumo: 'Vou chamar você de ' + nome, feito: 'Prazer, ' + nome + '!', fazer: () => { this.d.nome = nome; } });
    }
    // Nome digitado: o toque em Salvar já é a confirmação. A escrita fica exatamente como a pessoa digitou.
    digitarNome(texto) {
      const nome = I.maiuscula(String(texto || '').replace(/\s+/g, ' ').trim().slice(0, 40).trim());
      if (!nome) return this.r('Digite o seu nome antes de salvar.');
      const outro = this.pend && this.pend.tipo !== 'nome' ? this.pend : null;
      this.proporNome(nome); const r = this.executar(this.pend); this.pend = r.erro ? null : outro; // depois de uma falha, a proposta apontaria para dados que já foram trocados
      return r;
    }
    descartar() { this.pend = null; return this.r('Descartado. Nada foi gravado.'); }

    achar(alvo, lista) {
      const ls = lista || this.d.lancamentos;
      const vez = l => l.g || (l.fixa ? 0 : l.id);
      if (alvo.ultimo) return ls.reduce((a, b) => (!a || vez(b) > vez(a) ? b : a), null);
      const pal = (alvo.texto || '').split(' ').filter(w => w.length > 1 && !/^(d[aeo]s?|n[ao]s?|em|um|ao?|os?|as)$/.test(w) || /\d/.test(w));
      if (!pal.length && !alvo.valor) return null;
      const h = iso(this.hoje);
      const c = ls.filter(l => {
        const t = norm(l.descricao + ' ' + l.categoria + (l.meta && this.meta(l.meta) ? ' ' + this.meta(l.meta).nome : ''));
        return (!alvo.valor || l.valor === alvo.valor) && pal.every(w => temPalavra(t, w));
      });
      const dist = l => Math.abs(I.deIso(l.compra || l.data) - I.deIso(h));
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
        const v = /\b(dolar|dolares|euros?|pesos)\b/.test(n) ? null : I.acharValor(norm(t));
        if (!v) return this.r('Não entendi o valor. Diga, por exemplo, quarenta e cinco reais. Ou diga cancelar.', { ouvir: true });
        p.l.valor = v.valor; return this.proporLanc(p.l);
      }
      if (p.tipo === 'data') {
        const dt = I.acharData(/^(o )?\d{1,2}$/.test(n) ? 'dia ' + n.replace(/^o /, '') : norm(t), this.hoje, true);
        if (!dt) return this.r('Não entendi o dia. Diga, por exemplo, dia quinze, ou sexta-feira que vem. Ou diga cancelar.', { ouvir: true });
        p.l.data = dt.data; p.l.semData = false; return this.proporLanc(p.l);
      }
      if (p.tipo === 'metaValor') {
        const v = I.acharValor(norm(t)); if (!v) return this.r('Não entendi o valor. Diga, por exemplo, cinco mil reais. Ou diga cancelar.', { ouvir: true });
        p.c.valor = v.valor; return this.proporMeta(p.c);
      }
      if (p.tipo === 'metaNome') {
        const x = I.lerMeta(texto.replace(/^é\s+/i, ''), this.hoje); if (!x.nome) return this.r('Não entendi. Diga só o nome da meta, por exemplo: viagem.', { ouvir: true });
        p.c.nome = x.nome; p.c.prazo = p.c.prazo || x.prazo; return this.proporMeta(p.c);
      }
      if (p.tipo === 'cartao') {
        if (/^(pular?|pula|depois|nao sei|agora nao|sem fatura)\b/.test(n)) { p.pular(); return p.seguir(); }
        const x = I.diasCartao(texto), vence = x.vence || (p.fecha && x.so) || (!x.fecha && x.so), fecha = x.fecha || p.fecha;
        if (vence) return this.proporCartao(fecha, vence, p.seguir);
        if (fecha) { p.fecha = fecha; return this.r('Fecha no dia ' + fecha + '. E que dia vence?', { ouvir: true }); }
        return this.r('Não entendi. Diga, por exemplo: fecha dia 25 e vence dia 5. Ou diga pular.', { ouvir: true });
      }
      if (p.parte && /\b(tudo|inteir[ao]|total|quitei|completa)\b/.test(n)) return this.proporBaixa(p.parte, true);
      if (p.tipo === 'cartaoDias') { const x = I.diasCartao(texto); if (x.vence && (x.fecha || /\bvenc/.test(n))) return this.proporCartao(x.fecha, x.vence, p.seguir); }
      const SIM = /^(sim|confirma|confirmo|confirmar|confirmado|isso|isso mesmo|pode|certo|ok|salva|salvar|grava|gravar|correto|exato|claro|positivo|perfeito|ta|esta|e isso)( (sim|confirma|confirmo|confirmar|confirmado|isso|mesmo|pode|certo|ok|salva|salvar|grava|gravar|correto|exato|claro|perfeito|ai|por favor|ser|obrigad[oa]))*$/;
      if (SIM.test(n)) {
        if (p.duplo) { p.duplo = false; return this.r('Isso apaga todos os dados. Tem certeza?', { ouvir: true }); }
        return this.executar(p);
      }
      if (p.tipo === 'nome') {
        const novo = I.lerNome(texto.replace(/^(não|nao)[, ]+/i, '').replace(/^(o )?(meu )?nome é\s+/i, '').replace(/^(é|foi|me chame de|me chamo)\s+/i, ''), p.nome);
        if (novo && novo !== p.nome) return this.proporNome(novo);
        return this.r(novo ? 'Ouvi ' + novo + ' de novo. Diga a letra que muda, por exemplo, com ípsilon. Ou soletre.' : 'Não entendi a grafia. Soletre letra por letra.', { ouvir: true });
      }
      if (p.tipo === 'meta') {
        const x = I.lerMeta(texto.replace(/^(não|nao)[, ]+/i, '').replace(/^(o )?nome (é )?/i, ''), this.hoje), so = !x.valor && !x.prazo && x.nome;
        if (x.valor || x.prazo || so) return this.proporMeta({ nome: so ? x.nome : p.c.nome, valor: x.valor || p.c.valor, prazo: x.prazo || p.c.prazo });
      }
      if (p.tipo === 'lancar' && (p.l.tipo === 'guardar' || p.l.tipo === 'resgatar')) {
        const m = this.acharMeta(n); if (m) { p.l.meta = m.id; return this.reapresentar(p.l); }
        if (/\bsem meta\b/.test(n)) { delete p.l.meta; return this.reapresentar(p.l); }
      }
      if (p.tipo === 'varios') return this.r('Toque em Sim para gravar todos, ou em Não para descartar e falar um por vez.', { ouvir: true });
      if (p.tipo !== 'lancar') return this.r('Não entendi. Toque em Sim para confirmar ou em Não para cancelar.', { ouvir: true });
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
      if (!mudou) return this.r('Não entendi. Toque em Sim ou Não. Para corrigir, diga, por exemplo: valor cinquenta reais.', { ouvir: true });
      return this.reapresentar(l);
    }
    reapresentar(l) { const c = l.categoria; l.categoriaDita = true; l.categoria = c; const r = this.proporLanc(l); return Object.assign(r, { fala: 'Corrigi. ' + r.fala }); }

    comando(texto) {
      texto = this.comMeta(texto); const nt = norm(texto), qm = this.acharMeta(nt);
      if (qm && /^(quanto|como|qual|quando|em quanto tempo)\b/.test(nt) && /\b(saldo|falta\w*|juntei|guardei|guardad[oa]|tenho|metas?|esta|vai|anda|cheg\w*|alcanc\w*|complet\w*)\b/.test(nt) && !/\b(gast|pag|fatura|parcela|saldo(?! d[aeo]))/.test(nt)) return this.r(this.contaMeta(qm), { tela: 'inicio' });
      const v0 = I.acharValor(norm(I.numerizar(texto)));
      if (/^(passei|transferi|mandei|coloquei)\b.*\bd[ao] .*\b(para|pra) /.test(nt)) {
        const i = nt.search(/ (para|pra) (?!.* (para|pra) )/), de = this.acharMeta(nt.slice(0, i)), pa = this.acharMeta(nt.slice(i));
        if (de && pa && de !== pa && v0) { const q = brl(v0.valor); return this.proporVarios(['resgatei ' + q + ' da meta ' + de.nome, 'guardei ' + q + ' na meta ' + pa.nome], texto); }
      }
      // Gastar o dinheiro da meta: sai da meta e vira despesa; o saldo da conta fica igual.
      if (qm && v0 && /^(ja )?(gastei|paguei|comprei)\b.*\b(d[ao]|com a) meta\b/.test(nt)) return this.proporVarios(['resgatei ' + brl(v0.valor) + ' da meta ' + qm.nome, texto.replace(/\bmeta\s+/i, '')], texto);
      const fs = !/^(corrig|corrij|mud|alter|troc|edit|apag|exclu|remov|quant|qual|quais|adi|cancel)/.test(norm(texto)) && I.separar(texto, this.hoje);
      const vs = fs && this.proporVarios(fs, texto); if (vs) return vs;
      if (/^(ja )?(gastei|paguei|comprei|recebi|ganhei|guardei)\b.* e (depois |tambem )?(gastei|paguei|comprei|recebi|ganhei|guardei)\b/.test(nt)) return this.r('Ouvi mais de um lançamento e não entendi todos os valores. Fale um por vez.');
      const c = I.interpretar(texto, this.hoje), d = this.d;
      switch (c.acao) {
        case 'nada': return this.r('Tudo bem.');
        case 'negou': return this.r('Tudo bem, não gravei nada.');
        case 'voz': return this.r('Escolha a voz tocando em uma delas.', { tela: 'ajuda', voz: true });
        case 'tela': return this.r(c.tela === 'ajuda' ? 'Veja alguns exemplos do que você pode falar.' : 'Pronto.', { tela: c.tela });
        case 'copia': return this.r('Escolha onde salvar a cópia. O melhor lugar é o Google Drive.', { copia: true });
        case 'restaurar': return this.r('Escolha o arquivo da cópia de segurança.', { restaurar: true });
        case 'nome':
          if (c.apagar) return this.propor({ titulo: 'Apagar nome', resumo: 'Apagar o seu nome do aplicativo', feito: 'Nome apagado.', fazer: () => { d.nome = ''; } });
          { const nome = I.lerNome(c.falado, d.nome); return nome ? this.proporNome(nome) : this.r('Não entendi o nome. Diga, por exemplo: meu nome é Maria. Ou soletre.'); }
        case 'lancar': return this.proporLanc(this.ligarMeta(c.lanc, texto));
        case 'desfazer': {
          if (!this.hist.length) return this.r('Não há nada para desfazer desde que o aplicativo foi aberto.');
          return this.propor({ titulo: 'Desfazer', desfaz: true, resumo: 'Vou desfazer a última gravação', feito: 'Desfeito.', fazer: () => { this.d = JSON.parse(this.hist[this.hist.length - 1]); } });
        }
        case 'pagar': {
          const b = this.proporBaixa(c); if (b) return b;
          if (c.metade && c.lanc && !c.lanc.valor) return this.r('Não achei essa conta em aberto.');
          return c.lanc ? this.proporLanc(c.lanc) : this.r('Não achei essa conta em aberto.');
        }
        case 'pagarFatura': return this.pagarFatura(c);
        case 'cartao': {
          const at = d.cartao || {}, vence = c.vence || at.vence;
          if (!vence) { const x = this.perguntarCartao(() => this.r('Pronto.'), () => {}); this.pend.fecha = c.fecha; x.fala = 'Fecha no dia ' + c.fecha + '. E que dia vence?'; return x; }
          return this.proporCartao(c.fecha || at.fecha, vence);
        }
        case 'guardado': {
          const m = this.acharMeta(nt); if (/\bmeta\b/.test(nt) && !m) return this.semMeta();
          if (m) return this.propor({ titulo: 'Meta', resumo: 'Anotar que você já tem ' + brl(c.valor) + ' na meta ' + m.nome + ', sem mexer no saldo da conta', feito: () => 'Gravado. ' + this.contaMeta(this.meta(m.id)),
            fazer: () => { const x = c.valor - this.naMeta(m.id); m.base += x; d.guardado = (d.guardado || 0) + x; } });
          return this.propor({ titulo: 'Poupança', resumo: 'Anotar que você tem ' + brl(c.valor) + ' na poupança, sem mexer no saldo da conta', feito: 'Poupança gravada.', fazer: () => { d.guardado = (d.guardado || 0) + c.valor - this.guardado(); } });
        }
        case 'meta': return this.proporMeta(c);
        case 'metaDia': return this.r('Em que dia do mês? Diga a frase com o dia, por exemplo: guardar quinhentos reais todo dia cinco. Se for uma meta, diga: quero juntar cinco mil reais para a viagem.');
        case 'corrigirMeta': {
          const m = this.acharMeta(norm(c.alvo)) || (d.metas || []).length === 1 && d.metas[0]; if (!m) return this.semMeta();
          if (!c.valor && !c.prazo && !c.nome) return this.r('Diga o novo valor ou prazo, como: mudar a meta ' + m.nome + ' para seis mil reais.');
          return this.propor({ titulo: 'Mudar meta', resumo: 'Mudar a meta ' + m.nome + (c.nome ? ', que passa a se chamar ' + c.nome : '') + (c.valor ? ' de ' + brl(m.alvo) + ' para ' + brl(c.valor) : '') + (c.prazo ? ', com prazo até ' + this.mesAno(c.prazo) : ''), feito: () => 'Gravado. ' + this.contaMeta(this.meta(m.id)), fazer: () => { if (c.nome) m.nome = c.nome; if (c.valor) m.alvo = c.valor; if (c.prazo) m.prazo = c.prazo; } });
        }
        case 'apagarMeta': {
          const m = this.acharMeta(norm(c.alvo)); if (!m) { if (tem(d.limites, c.categoria)) return this.comando('apagar limite ' + c.categoria); return this.semMeta(); }
          const v = this.naMeta(m.id), h = iso(this.hoje), fx = d.fixas.some(f => f.meta === m.id);
          return this.propor({ titulo: 'Apagar meta', resumo: 'Apagar a meta ' + m.nome + (v > 0 ? '. Os ' + brl(v) + ' continuam na poupança' : '') + (fx ? '. Os próximos depósitos programados para ela também saem' : ''), feito: 'Meta apagada.',
            fazer: () => { d.metas = d.metas.filter(x => x.id !== m.id); d.fixas = d.fixas.filter(f => f.meta !== m.id); d.lancamentos = d.lancamentos.filter(l => !(l.meta === m.id && !l.pago)); d.lancamentos.forEach(l => { if (l.meta === m.id) delete l.meta; }); } });
        }
        case 'atalho': return this.r('Vou pedir ao celular para colocar o microfone na tela inicial. Confirme na janela que abrir.', { atalho: true });
        case 'saque': return this.r('Saque não muda seu saldo, porque o aplicativo soma a conta e o dinheiro da carteira. Nada foi gravado. Quando gastar, diga, por exemplo: gastei vinte reais no lanche em dinheiro.');
        case 'apagar': {
          const l = this.achar(c.alvo); if (!l) return this.r('Não achei esse lançamento.');
          const G = this.grupo(l), resumo = G.length > 1 ? 'Apagar as ' + G.length + ' parcelas de ' + l.descricao + ', total de ' + brl(G.reduce((s, x) => s + x.valor, 0)) : 'Apagar ' + this.descreve(l);
          return this.propor({ titulo: 'Apagar lançamento', resumo, feito: 'Apagado.', fazer: () => { d.lancamentos = d.lancamentos.filter(x => !G.includes(x)); } });
        }
        case 'apagarFixa': {
          const f = this.acharFixa(c.alvo); if (!f) return this.r('Não achei essa conta fixa.');
          return this.propor({ titulo: 'Encerrar conta fixa', resumo: 'Encerrar a conta fixa ' + f.descricao + ', de ' + brl(f.valor) + ', e apagar as próximas em aberto', feito: 'Conta fixa encerrada.',
            fazer: () => { d.fixas = d.fixas.filter(x => x.id !== f.id); d.lancamentos = d.lancamentos.filter(x => !(x.fixa === f.id && this.porVir(x))); } });
        }
        case 'apagarLimite':
          if (!tem(d.limites, c.categoria)) return this.r('Não achei esse limite.');
          return this.propor({ titulo: 'Apagar limite', resumo: 'Apagar o limite de ' + c.categoria, feito: 'Limite apagado.', fazer: () => { delete d.limites[c.categoria]; } });
        case 'apagarTudo': return this.propor({ titulo: 'Apagar tudo', duplo: true, resumo: 'Apagar todos os ' + d.lancamentos.length + ' lançamentos, limites, metas e contas fixas', feito: 'Tudo apagado.', fazer: () => { this.d = Object.assign(NOVO(), { nome: d.nome || '' }); } });
        case 'limite':
          if (!c.valor || !c.categoria) return this.r('Diga o valor e a categoria, como: limite de oitocentos reais para mercado.');
          return this.propor({ titulo: 'Limite mensal', resumo: 'Limite de ' + brl(c.valor) + ' por mês para ' + c.categoria, feito: 'Limite gravado.', fazer: () => { d.limites[c.categoria] = c.valor; } });
        case 'saldo':
          if (c.inicial) { const ym = iso(this.hoje).slice(0, 7); return this.propor({ titulo: 'Saldo inicial', resumo: 'Definir o saldo inicial deste mês como ' + brl(c.valor), feito: 'Saldo inicial gravado.', fazer: () => { d.base += c.valor - this.inicial(ym); } }); }
          return this.propor({ titulo: 'Ajustar saldo', resumo: 'Ajustar o saldo atual para ' + brl(c.valor), feito: 'Saldo ajustado.', fazer: () => { d.base += c.valor - this.saldo(); } });
        case 'corrigirFixa': {
          const f = this.acharFixa(c.alvo), v = I.acharValor(norm(c.novo));
          if (!f) return this.r('Não achei essa conta fixa.');
          if (!v) return this.r('Na conta fixa dá para mudar o valor. Diga, por exemplo: mudar a conta fixa ' + f.descricao + ' para cem reais. Para mudar o dia, apague e crie de novo.');
          return this.propor({ titulo: 'Corrigir conta fixa', resumo: 'Mudar ' + f.descricao + (f.orfa ? '' : ', ' + repete(f)) + ', de ' + brl(f.valor) + ' para ' + brl(v.valor) + ', nas próximas em aberto', feito: 'Corrigido.',
            fazer: () => { d.fixas.forEach(x => { if (x.id === f.id) x.valor = v.valor; }); d.lancamentos.forEach(x => { if (x.fixa === f.id && this.porVir(x)) x.valor = v.valor; }); } });
        }
        case 'corrigir': return this.corrigir(c);
        case 'consulta': return this.consulta(c);
        default: return this.r('Não entendi: "' + texto + '". Diga, por exemplo: gastei trinta reais na padaria.');
      }
    }

    // Ainda não aconteceu. A compra no cartão já feita fica, mesmo que a fatura dela só vença depois.
    porVir(l) { const h = iso(this.hoje); return !l.pago && (l.compra ? l.compra > h : l.data >= h); }
    // As que têm fim já podem estar todas na agenda; aí a regra não existe mais, só os lançamentos dela.
    acharFixa(alvo) {
      const d = this.d, vivas = new Set(d.fixas.map(f => f.id)), orfas = {};
      this.abertas().forEach(l => { if (l.fixa && !vivas.has(l.fixa) && !orfas[l.fixa] && this.porVir(l)) orfas[l.fixa] = { ...l, id: l.fixa, fixa: undefined, g: undefined, orfa: true }; });
      return this.achar(alvo, d.fixas.map(x => ({ ...x, data: x.proximo })).concat(Object.values(orfas)));
    }
    // As parcelas da mesma compra andam juntas.
    grupo(l) { return l.parcela && l.g ? this.d.lancamentos.filter(x => x.g === l.g && x.parcela) : [l]; }
    corrigir(c) {
      const l = this.achar(c.alvo, c.aberta && !c.alvo.ultimo ? this.abertas().filter(x => !x.compra) : undefined);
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
      // Adiar é sempre para depois: "para dia 20" de uma conta que vence dia 28 é o dia 20 do mês seguinte.
      if (c.adiar && novo.data && novo.data <= l.data && /\bdia \d{1,2}$/.test(n)) for (const dia = +n.match(/\d+$/)[0]; novo.data <= l.data;) novo.data = I.somaMes(novo.data, 1, dia);
      const k = Object.keys(novo)[0];
      if (!k || !novo[k]) return this.r('Não entendi a correção. Diga, por exemplo: mudar o valor do último para cinquenta reais.');
      const nome = { valor: 'o valor', data: 'a data', categoria: 'a categoria', descricao: 'o nome', pagamento: 'o pagamento' }[k];
      const m = x => k === 'valor' ? brl(x) : k === 'data' ? this.dataFalada(x) : x || 'não informado';
      if (k === 'pagamento' && this.faltaCartao({ tipo: l.tipo, pagamento: novo.pagamento })) return this.perguntarCartao(() => this.corrigir(c), () => { this.semCartao = true; });
      const G = k === 'data' ? [l] : this.grupo(l), soma = G.reduce((s, x) => s + x.valor, 0);
      if (k === 'valor' && G.length > 1 && G.some(x => x.pago)) return this.r('Essa compra já tem parcela paga. Para mudar o valor, apague e lance de novo.');
      const antes = k === 'valor' ? soma : k === 'data' ? l.compra || l.data : l[k];
      return this.propor({ titulo: 'Corrigir lançamento', resumo: 'Em ' + l.descricao + ', de ' + brl(soma) + (G.length > 1 ? ' em ' + G.length + ' parcelas' : '') + ', ' + this.dataFalada(l.compra || l.data) + ', mudar ' + nome + ' de ' + m(antes) + ' para ' + m(novo[k]), feito: 'Corrigido.', fazer: () => {
        const cada = Math.floor(novo.valor / G.length), sobra = novo.valor - cada * G.length, h = iso(this.hoje);
        G.forEach((x, i) => {
          if (k === 'valor') { x.valor = cada + (i < sobra ? 1 : 0); return; }
          if (k === 'data' && x.compra) { x.compra = novo.data; if (!x.pago) this.noCartao(x); return; }
          Object.assign(x, novo);
          if (k === 'pagamento' && x.compra && x.pagamento !== 'Crédito') { x.data = x.compra; delete x.compra; x.pago = x.data <= h; }
          else if (k === 'pagamento' && !x.compra) this.noCartao(x);
          else if (k === 'data' && x.data > h) x.pago = false;
        });
      } });
    }

    consulta(c) {
      if (c.que === 'nome') return this.r(this.d.nome ? 'Seu nome é ' + this.d.nome + '.' : 'Ainda não sei seu nome. Diga: meu nome é, e o seu nome.');
      if (c.que === 'alertas') { const l = this.alertas(); return this.r(l.length ? l.map(a => a.texto).join('. ') + '.' : 'Nenhum alerta. Está tudo em dia.', { tela: 'inicio' }); }
      if (c.que === 'copia') return this.r(this.copiaEm ? 'Sua última cópia de segurança foi ' + this.emData(this.copiaEm) + '.' : 'Você ainda não salvou nenhuma cópia. Diga: salvar cópia de segurança.');
      if (c.que === 'comparar') return this.comparar(c);
      if (c.que === 'maior') {
        const p = c.periodo, g = this.consumo(p.de, p.ate).filter(l => (!c.pagamento || l.pagamento === c.pagamento) && (!c.termo || this.temTermo(l, c.termo))).sort((a, b) => b.valor - a.valor), k = {};
        if (!g.length) return this.r('Não achei gastos ' + (c.termo ? 'com ' + (c.termoDito || c.termo) + ' ' : '') + p.nome + '.');
        g.forEach(l => { k[l.categoria] = (k[l.categoria] || 0) + l.valor; });
        const cs = Object.entries(k).sort((a, b) => b[1] - a[1]), lista = L => L.length > 1 ? L.slice(0, -1).join('; ') + '; e ' + L[L.length - 1] : L[0], um = l => l.descricao + ', ' + brl(l.valor) + ', ' + this.dataFalada(l.compra || l.data);
        const nomeCat = ([n, v]) => n + ', com ' + brl(v);
        if (c.cat) return this.r(I.maiuscula(p.nome) + ', você gastou mais com ' + lista(cs.slice(0, 3).map(nomeCat)) + '.');
        return this.r((c.varios && g.length > 1 ? 'Seus maiores gastos ' + p.nome + ' foram: ' + lista(g.slice(0, 3).map(um)) : 'Seu maior gasto ' + p.nome + ' foi ' + um(g[0])) + '.' + (cs.length > 1 && cs[0][1] !== g[0].valor ? ' A categoria que mais pesou foi ' + nomeCat(cs[0]) + '.' : ''));
      }
      if (c.que === 'podeGastar') {
        const x = this.podeGastar(), depois = x.depois ? ' Já separei ' + brl(x.depois) + ' para as contas até ' + this.dataFalada(x.ateDepois) + '.' : '';
        return this.r((x.porDia ? 'Você pode gastar até ' + brl(x.porDia) + ' por dia até ' + this.dataFalada(x.fim) + ', já contando o que está agendado.' : 'Pelo que está agendado, não sobra para gastar até ' + this.dataFalada(x.fim) + '.') + depois, { tela: 'inicio' });
      }
      if (c.que === 'metas') { const L = d => (d || []).map(m => this.contaMeta(m)); return (this.d.metas || []).length ? this.r(L(this.d.metas).join(' '), { tela: 'inicio' }) : this.semMeta(); }
      if (c.que === 'guardado') return this.r('Você tem ' + brl(this.guardado()) + ' na poupança' + (this.metas().length ? ', sendo ' + this.metas().map(m => brl(m.tem) + ' para ' + m.nome).join(' e ') : '') + '.', { tela: 'inicio' });
      if (c.que === 'parcelas') { const L = this.parcelas(); return this.r(L.length ? L.map(x => x.descricao + ': ' + (x.n > 1 ? 'faltam ' + x.n + ' parcelas' : 'falta uma parcela') + ', ' + brl(x.valor)).join('. ') + '.' : 'Nenhuma parcela em aberto.', { tela: 'contas' }); }
      if (c.que === 'fatura') {
        if (!this.d.cartao) return this.r('Ainda não sei os dias do seu cartão. Diga, por exemplo: meu cartão fecha dia 25 e vence dia 5.');
        const at = this.faturaDe(iso(this.hoje)), F = this.faturas(), fs = F.filter(f => f.fechada).map(f => 'A fatura que ' + (f.vence < iso(this.hoje) ? 'venceu ' : 'vence ') + this.dataFalada(f.vence) + ' está fechada em ' + brl(f.total)), a = F.find(f => f.vence === at);
        fs.push('A fatura aberta está em ' + brl(a ? a.total : 0) + ', fecha ' + this.dataFalada(this.fechaDe(at)) + ' e vence ' + this.dataFalada(at));
        return this.r(fs.join('. ') + '.', { tela: 'contas' });
      }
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
        if (c.periodo) {
          const q = c.periodo, L = this.agenda(q.ate).filter(l => l.tipo === 'despesa' && l.ef >= q.de), nm = I.maiuscula(q.nome);
          if (!L.length) return this.r(nm + ', você não tem contas a pagar.', { tela: 'contas' });
          return this.r(nm + ', ' + (L.length === 1 ? 'uma conta' : L.length + ' contas') + ', total de ' + brl(this.soma(L, 'despesa')) + '. ' + L.slice(0, 3).map(l => l.descricao + ', ' + brl(l.valor) + ', ' + this.dataFalada(l.data)).join('; ') + (L.length > 3 ? '; e mais ' + (L.length - 3) : '') + '.', { tela: 'contas' });
        }
        const a = this.agenda(h30).filter(l => l.tipo === 'despesa');
        if (!a.length) return this.r('Você não tem contas a pagar nos próximos 30 dias.', { tela: 'contas' });
        const at = a.filter(l => l.data < iso(h)).length;
        return this.r('Até 30 dias, ' + (a.length === 1 ? 'uma conta' : a.length + ' contas') + ', total de ' + brl(this.soma(a, 'despesa')) + (at ? ', ' + at + (at > 1 ? ' atrasadas' : ' atrasada') : '') + '. ' + (at ? 'A mais antiga é ' : 'A próxima é ') + a[0].descricao + ', ' + brl(a[0].valor) + ', ' + this.dataFalada(a[0].data) + '.', { tela: 'contas' });
      }
      if (c.que === 'vouGastar') {
        const x = this.painel(iso(this.hoje).slice(0, 7), true);
        return this.r('Neste mês já saiu ' + brl(x.real.saidas) + (x.aPagar ? ' e ainda há ' + brl(x.aPagar) + ' agendados. No total, ' + brl(x.saidas) : ', e não há mais nada agendado') + '.', { tela: 'inicio' });
      }
      // "quando vence a luz?", "quanto é o aluguel?"
      if (c.que === 'conta') {
        const lim = iso(I.somaDia(this.hoje, 400)), x = this.achar(c.alvo, this.planejados(lim).filter(l => !l.compra)) || this.achar(c.alvo, this.planejados(lim));
        if (x) return this.r(x.descricao + ': ' + brl(x.valor) + ', ' + (x.tipo === 'receita' ? 'a receber ' : x.data < iso(this.hoje) ? 'venceu ' : 'vence ') + this.dataFalada(x.data) + '.', { tela: 'contas' });
        const u = this.achar(c.alvo); return this.r(u ? 'Não há nada em aberto. O último foi ' + u.descricao + ', ' + brl(u.valor) + ', ' + this.dataFalada(u.compra || u.data) + '.' : 'Não achei nada com esse nome.');
      }
      if (c.que === 'limite') {
        const g = this.gastoPorCategoria(iso(this.hoje).slice(0, 7)), ks = c.categoria ? [c.categoria] : Object.keys(this.d.limites);
        const fs = ks.filter(k => this.d.limites[k]).map(k => { const s = this.d.limites[k] - (g[k] || 0); return k + ': ' + (s >= 0 ? 'restam ' + brl(s) : 'passou ' + brl(-s)); });
        return this.r(fs.length ? fs.join('. ') + '.' : 'Nenhum limite definido' + (c.categoria ? ' para ' + c.categoria : '') + '.', { tela: 'inicio' });
      }
      const p = c.periodo, ls = this.doPeriodo(p.de, p.ate).filter(l => l.pago);
      if (c.que === 'receita') {
        const x = this.porTermo(ls.filter(l => l.tipo === 'receita' && (!c.pagamento || l.pagamento === c.pagamento)), c, 'receita');
        return this.r('Você recebeu ' + brl(this.soma(x.L, 'receita')) + x.com.replace(' com ', ' de ') + this.via(c.pagamento) + ' ' + p.nome + '.');
      }
      if (c.que === 'despesa') {
        const g = this.consumo(p.de, p.ate).filter(l => !c.pagamento || l.pagamento === c.pagamento), via = this.via(c.pagamento), cc = this.soma(g.filter(l => l.compra), 'despesa');
        if (!c.termo) return this.r('Você gastou ' + brl(this.soma(g, 'despesa')) + via + ' ' + p.nome + (cc && !via ? ', sendo ' + brl(cc) + ' no cartão' : '') + '.');
        const x = this.porTermo(g, c);
        return this.r('Você gastou ' + brl(this.soma(x.L, 'despesa')) + x.com + via + ' ' + p.nome + '.');
      }
      if (p.u === 'mes') { const ym = p.de.slice(0, 7); return this.r(this.falaResumo(this.resumoMes(ym), p.nome), { tela: 'inicio', ym }); }
      const e = this.soma(ls, 'receita'), s = this.soma(ls, 'despesa');
      return this.r(I.maiuscula(p.nome) + ', entrou ' + brl(e) + ' e saiu ' + brl(s) + '. ' + (e >= s ? 'Sobrou ' : 'Faltou ') + brl(Math.abs(e - s)) + '.', { tela: 'inicio' });
    }

    via(pg) { return pg ? { Pix: ' no Pix', Boleto: ' no boleto', Vale: ' no vale', Dinheiro: ' em dinheiro', 'Transferência': ' por transferência', 'Crédito': ' no cartão de crédito', 'Débito': ' no débito' }[pg] || '' : ''; }
    proporRestauracao(texto) {
      let d; try { d = JSON.parse(texto); } catch (e) { d = null; }
      if (!validaCopia(d)) return this.r('Esse arquivo não é uma cópia de segurança válida. Nada foi alterado.');
      return this.propor({ titulo: 'Restaurar cópia', semAviso: true, resumo: 'Substituir os dados atuais pela cópia, com ' + d.lancamentos.length + ' lançamentos', feito: 'Cópia restaurada.', fazer: () => { d.seq = d.lancamentos.concat(d.fixas, d.metas || []).reduce((m, x) => Math.max(m, x.id + 1, (x.g || 0) + 1), d.seq); this.d = d; } });
    }
    csv() {
      const q = s => { s = String(s == null ? '' : s); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
      return '\ufeff' + ['Data;Tipo;Descrição;Categoria;Valor;Pagamento;Situação;Parcela;Data da compra'].concat(this.d.lancamentos.slice().sort((a, b) => a.data < b.data ? -1 : 1).map(l =>
        [l.data.split('-').reverse().join('/'), l.tipo, q(l.descricao), q(l.categoria), (l.valor / 100).toFixed(2).replace('.', ','), q(l.pagamento), l.pago ? 'ok' : 'em aberto', q(l.parcela), l.compra ? l.compra.split('-').reverse().join('/') : ''].join(';'))).join('\r\n');
    }
  }
  const API = { Assistente, brl, pct, NOVO, valido, validaCopia, repete, entra };
  if (typeof module !== 'undefined') module.exports = API; else raiz.Motor = API;
})(this);
