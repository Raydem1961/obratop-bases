/* Tela. Os lançamentos entram por voz; o toque navega, abre o microfone, exporta e responde Sim ou Não à confirmação. */
(function () {
  'use strict';
  const I = Interprete, { Assistente, brl, pct, valido, repete, entra } = Motor, G = Graficos, $ = s => document.querySelector(s);
  const N = window.Android || null;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

  let dados = null, aviso = '';
  const bruto = N ? N.carregar() : localStorage.getItem('financas');
  if (bruto === '!ERRO') aviso = 'leitura';
  else if (bruto) {
    try { dados = JSON.parse(bruto); } catch (e) { dados = null; }
    if (!valido(dados)) { dados = null; aviso = 'dados'; }
  }
  // Se os dados existem mas não puderam ser lidos, nunca grava por cima sem antes guardar o arquivo original.
  let bloqueado = false;
  if (aviso === 'leitura') bloqueado = true;
  if (aviso === 'dados') { if (N) bloqueado = !N.separarDanificado(); else localStorage.setItem('financas-danificado', bruto); }
  const gravar = d => {
    if (bloqueado) return false;
    const s = JSON.stringify(d);
    if (N) { const ok = N.gravar(s); if (ok) setTimeout(avisarNativo, 0); return ok; }
    try { localStorage.setItem('financas', s); return true; } catch (e) { return false; }
  };
  // Entrega ao Android os textos dos lembretes; a permissão de notificação só é pedida quando há algo agendado.
  const avisarNativo = () => { if (N && N.lembretes) { const l = A.lembretes(); N.lembretes(JSON.stringify(l), A.pediuAgenda === true); A.pediuAgenda = false; } };
  const A = new Assistente(dados, gravar);
  A.copiaEm = localStorage.getItem('copiaEm') || null;

  let tela = 'inicio', ym = I.iso(new Date()).slice(0, 7), ouvindo = false, falando = false, depois = false, tentativas = 0;
  let filtro = { tipo: null, cat: null }, baseComp = 'inicial', seg = null, verAlertas = false, com = localStorage.getItem('realizado') !== '1', diaSel = null;
  let mesVisto = ym; // o mês em que estávamos na última vez que a tela foi usada
  const hojeYm = () => I.iso(new Date()).slice(0, 7);
  let mudo = localStorage.getItem('mudo') === '1';
  const jaOuvir = () => localStorage.getItem('ouvirAoAbrir') === '1';
  const nomeMes = s => { const [a, m] = s.split('-'); return I.maiuscula(I.MESES[m - 1].replace('marco', 'março')) + ' de ' + a; };
  const dataCurta = s => s.split('-').reverse().join('/');

  // ---------- telas ----------
  // O nome é o único dado que também pode ser digitado, porque a voz nem sempre acerta a escrita.
  const formNome = () => `<form class="form-nome" autocomplete="off"><input name="nome" type="text" maxlength="40" aria-label="Seu nome" placeholder="Digite seu nome" value="${esc(A.d.nome)}" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="done"><button type="submit">Salvar</button></form>`;
  const barraMes = () => `<div class="mes"><button type="button" data-mes="-1" aria-label="Mês anterior">‹</button><strong>${nomeMes(ym)}</strong><button type="button" data-mes="1" aria-label="Próximo mês">›</button></div>`;
  const sinal = l => entra(l) ? '+' : '−';
  const item = l => {
    const h = I.iso(new Date()), at = !l.pago && !l.soCartao && l.data < h, ajuste = l.tipo === 'guardar' || l.tipo === 'resgatar';
    const det = [l.categoria !== l.descricao && !l.fatura && l.categoria, l.fatura && l.n + (l.n > 1 ? ' compras' : ' compra'), l.parcela && 'parcela ' + l.parcela, !l.soCartao && l.pagamento, !l.pago && l.auto && 'baixa automática'].filter(Boolean).map(esc).join(' · ');
    const quando = l.tipo === 'receita' ? (at ? 'Atrasado, era para' : 'A receber') : ajuste ? 'Para' : at ? 'Atrasada, venceu' : 'Vence';
    const sit = l.soCartao ? `No cartão, fatura ${l.quitada ? 'paga ' + (/^\d|^primeiro/.test(A.dataFalada(l.vence)) ? 'em ' : '') : 'de '}${esc(A.dataFalada(l.vence))}` : l.pago ? '' : `<span class="${at ? 'passou' : ''}">${quando} ${esc(A.dataFalada(l.data))}</span>`;
    const mt = l.meta && A.meta(l.meta), nome = ajuste ? (l.tipo === 'guardar' ? (l.pago ? 'Guardado ' : 'Guardar ') + (mt ? 'para ' + mt.nome : 'na poupança') : (l.pago ? 'Resgatado ' : 'Resgatar ') + (mt ? 'de ' + mt.nome : 'da poupança')) : l.fatura && l.pago ? 'Fatura do cartão paga' : l.descricao;
    return `<div class="item ${l.soCartao ? 'no-cartao' : ''}"><div>${esc(nome)}<div class="suave">${[sit, det].filter(Boolean).join(' · ')}</div></div><b class="num ${entra(l) ? 'entrou' : ''}">${l.soCartao && !entra(l) ? '' : sinal(l) + ' '}${brl(l.valor)}</b></div>`;
  };
  // Janela de 6 meses que não anda quando a pessoa toca em um mês dela.
  function ultimos() {
    const mais = (y, k) => I.somaMes(y + '-01', k).slice(0, 7), h = mais(hojeYm(), com ? -2 : -5), ini = ym < h ? ym : ym > mais(h, 5) ? mais(ym, -5) : h;
    return [0, 1, 2, 3, 4, 5].map(k => { const y = I.somaMes(ini + '-01', k).slice(0, 7); return Object.assign(A.painel(y, com), { ym: y, nome: nomeMes(y), curto: nomeMes(y).slice(0, 3) }); });
  }
  const T = {
    inicio() {
      const hm = hojeYm(), corrente = ym === hm, futuro = ym > hm, temPlano = corrente && A.painel(ym, true).plano.length > 0, C = futuro || com;
      const p = A.painel(ym, C), lim = A.d.limites, g = A.gastoPorCategoria(ym), prev = C && p.plano.length > 0 || futuro, nFinal = prev ? 'previsto' : corrente ? 'atual' : 'final';
      const nome = A.d.nome ? `, ${esc(A.d.nome)}` : '', al = corrente ? A.alertas() : [];
      const topo = `<h1>${A.saudacao()}${nome}, <span class="junto">seja bem-vindo!</span></h1>` + (A.d.nome ? '' : '<p class="convite">Como você se chama? Toque no microfone e diga “meu nome é”, seguido do seu nome. Se preferir, digite:</p>' + formNome());
      const alerta = x => `<button type="button" class="alerta ${x.grave ? 'grave' : ''}" data-ir="${esc(x.ir)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2.8 20h18.4zM12 10v4.5M12 17.3v.2"/></svg><span><b>${x.grave ? 'Alerta' : 'Atenção'}</b>${esc(x.texto)}</span></button>`;
      const alertas = al.length ? `<section class="alertas" aria-label="Alertas">${(verAlertas ? al : al.slice(0, 2)).map(alerta).join('')}${al.length > 2 ? `<button type="button" class="mais" data-acao="alertas">${verAlertas ? 'Mostrar menos' : 'Ver mais ' + (al.length - 2)}</button>` : ''}</section>` : '';
      const medidor = (f, n, v) => f === null ? `<div class="medida"><span>Saldo ${n} ${v < 0 ? 'negativo' : 'zerado'}: sem percentual</span></div>` : `<div class="medida"><span>${pct(f)} do saldo ${n}</span><div class="trilho claro"><i style="width:${Math.min(100, f * 100)}%"></i></div></div>`;
      const partes = (feito, vF, falta, vP) => vP ? `<small>${feito} ${brl(vF)}<br>${falta} ${brl(vP)}</small>` : '';
      const modo = temPlano ? `<div class="troca" role="group" aria-label="O que somar">${[[true, 'Com agendados'], [false, 'Só realizado']].map(([v, t]) => `<button type="button" data-com="${v ? 1 : 0}" aria-pressed="${v === com}">${t}</button>`).join('')}</div>` : '';
      const pode = corrente ? A.podeGastar() : null, F = A.d.cartao ? A.faturas() : [], prox = F.find(f => f.total > 0), poupado = A.guardado(), temPoup = poupado !== 0 || A.d.lancamentos.some(l => l.tipo === 'guardar');
      const extras = corrente ? [A.d.cartao && `<button type="button" class="caixa do-cartao" data-ir="contas"><span>${prox && prox.fechada ? 'Fatura fechada' : 'Fatura do cartão'}</span><b class="num">${brl(prox ? prox.total : 0)}</b><small>${prox ? 'Vence ' + esc(A.dataFalada(prox.vence)) : 'Nenhuma compra'}</small></button>`,
        temPoup && `<button type="button" class="caixa poupanca" data-ir="lancamentos"><span>Poupança</span><b class="num">${brl(poupado)}</b><small>Fora do saldo</small></button>`].filter(Boolean) : [];
      const caixas = modo + `<div class="caixas">
        <button type="button" class="caixa atual" data-ir="lancamentos"><span>${corrente ? 'Saldo atual' : futuro ? 'Saldo previsto no fim do mês' : 'Saldo no fim do mês'}</span><b class="saldo num">${brl(corrente ? A.saldo() : p.final)}</b>${corrente && prev ? `<span class="previsto-linha">Previsto no fim do mês <b class="num">${brl(p.final)}</b></span>` : ''}${corrente && pode && (pode.porDia || A.saldo() > 0) ? `<span class="previsto-linha">${pode.porDia ? `Pode gastar por dia <b class="num">${brl(pode.porDia)}</b>` : 'Não sobra para gastar este mês'}</span>` : ''}</button>
        <button type="button" class="caixa inicial" data-acao="inicial"><span>Saldo inicial${futuro ? ' previsto' : ''}</span><b class="num">${brl(p.inicial)}</b></button>
        <button type="button" class="caixa receitas" data-ir="receitas"><span>Receitas</span><b class="num">${brl(p.entradas)}</b>${partes('Recebido', p.real.entradas, 'A receber', p.aReceber)}</button>
        <button type="button" class="caixa despesas" data-ir="despesas"><span>Despesas</span><b class="num">${brl(p.saidas)}</b>${partes('Pago', p.real.saidas, 'A pagar', p.aPagar)}${p.saidas ? `<div class="medidas">${medidor(p.pInicial, 'inicial', p.inicial)}${medidor(p.pFinal, nFinal, p.final)}</div>` : ''}</button>${extras.length === 1 ? extras[0].replace('class="caixa', 'class="caixa larga') : extras.join('')}</div>`;
      const px = corrente ? A.agenda(I.iso(I.somaDia(new Date(), 30))) : [];
      const proximos = px.length ? `<section class="cartao"><h2>Próximos agendados</h2>${px.slice(0, 4).map(item).join('')}<button type="button" class="mais" data-ir="contas">Abrir agenda${px.length > 4 ? ', mais ' + (px.length - 4) + ' em 30 dias' : ''}</button></section>` : '';

      const mts = corrente ? A.metas() : [], metas = mts.length ? `<section class="cartao"><h2>Metas</h2>${mts.map(m => `<div class="cat"><div class="topo"><span>${esc(m.nome)}</span><b class="num">${pct(m.parte)}</b></div><div class="trilho"><i class="${m.falta ? m.tem > 0 ? 'meta' : 'nada' : 'cheia'}" style="width:${Math.min(100, m.parte * 100)}%"></i></div><span class="suave"><span class="junto">${brl(m.tem)}</span> de <span class="junto">${brl(m.alvo)}</span>${A.dica(m) ? '. ' + esc(A.dica(m)) : ''}</span></div>`).join('')}</section>` : '';

      const rs = corrente ? A.resumoNovo() : null, linha = (n, v) => `<div class="item"><div>${n}</div><b class="num">${v}</b></div>`;
      const resumo = rs ? `<section class="cartao resumo"><h2>Resumo de ${A.nomeMes(rs.ym)}</h2>${linha('Entrou', brl(rs.entrou))}${linha('Saiu', brl(rs.saiu))}${linha(rs.sobrou >= 0 ? 'Sobrou' : 'Faltou', brl(Math.abs(rs.sobrou)))}${rs.topo ? linha('Maior peso: ' + esc(rs.topo[0]), brl(rs.topo[1])) : ''}${rs.guardou ? linha(rs.guardou > 0 ? 'Guardou' : 'Tirou da poupança', brl(Math.abs(rs.guardou))) : ''}${A.contraAntes(rs) ? `<p class="suave">${A.contraAntes(rs)}.</p>` : ''}<div class="dupla"><button type="button" data-acao="ouvir-resumo">Ouvir resumo</button><button type="button" data-ym="${rs.ym}">Abrir o mês</button></div></section>` : '';

      let comp = '';
      if (p.cat.length) {
        const base = baseComp === 'inicial' ? p.inicial : p.final, esc100 = base > 0, c = G.composicao(p.cat, esc100 ? base : p.saidas, seg), s = c.seg.find(x => x.n === seg);
        const livre = seg === '-' && base > p.saidas, v = s ? s.v : livre ? base - p.saidas : p.saidas;
        const leitura = `<p class="leitura"><b class="num">${esc100 ? pct(v / base) : brl(v)}</b> <span>${esc(s ? s.n : livre ? 'Livre' : 'Total de despesas')}${esc100 ? ', ' + brl(v) : ''}</span></p>`;
        const lin = ([n, x]) => {
          const f = [p.inicial > 0 && pct(x / p.inicial) + ' do inicial', p.final > 0 && pct(x / p.final) + ' do ' + nFinal].filter(Boolean).map(x => `<span class="junto">${x}</span>`);
          return `<details><summary><i class="chave" style="background:${G.cor(n)}"></i><span class="nome">${esc(n)}<small>${f.length ? f.join(' · ') : pct(x / p.saidas) + ' das despesas'}</small></span><b class="num">${brl(x)}</b></summary>${p.ls.filter(l => l.pago).concat(p.plano).filter(l => l.tipo === 'despesa' && l.categoria === n).sort((a, b) => (a.compra || a.data) < (b.compra || b.data) ? 1 : -1).map(l => `<div class="sub"><span>${dataCurta(l.compra || l.data).slice(0, 5)} ${esc(l.descricao)}${l.compra ? ' (cartão)' : l.pago ? '' : ' (agendado)'}</span><span class="num">${brl(l.valor)}</span></div>`).join('')}</details>`;
        };
        comp = `<section class="cartao"><h2>Peso das despesas no saldo</h2><div class="troca" role="group" aria-label="Comparar com">${['inicial', 'atual'].map(b => `<button type="button" data-base="${b}" aria-pressed="${b === baseComp}">Saldo ${b === 'atual' ? nFinal : b}</button>`).join('')}</div>
          ${esc100 ? '' : `<p class="suave">O saldo ${baseComp === 'inicial' ? 'inicial' : nFinal} está ${base < 0 ? 'negativo' : 'zerado'}. A barra mostra só a divisão das despesas.</p>`}${leitura}${c.html}<div class="linhas">${p.cat.map(lin).join('')}</div></section>`;
      }
      const evol = p.ls.some(l => l.pago) || p.plano.length ? `<section class="cartao"><h2>Saldo dia a dia</h2><p class="leitura" id="leitura-linha"></p>${G.linha(A.diario(ym, C), p.inicial)}<p class="suave legenda"><span><i class="tracejado"></i>Saldo inicial</span>${prev ? '<span><i class="tracejado azul"></i>Previsto</span>' : ''}</p></section>` : '';
      const ks = Object.keys(lim), limites = ks.length ? `<section class="cartao"><h2>Limites do mês</h2>${ks.map(c => { const v = g[c] || 0, M = lim[c]; return `<div class="cat"><div class="topo"><span>${esc(c)}</span><b class="num">${pct(v / M)}</b></div><div class="trilho"><i class="${v > M ? 'estouro' : v ? '' : 'nada'}" style="width:${Math.min(100, v / M * 100)}%"></i></div>${v > M ? `<span class="passou">Passou ${brl(v - M)} do limite de ${brl(M)}</span>` : `<span class="suave">Restam ${brl(M - v)} de ${brl(M)}</span>`}</div>`; }).join('')}</section>` : '';
      const seis = ultimos(), hist = seis.some(m => m.entradas || m.saidas) ? `<section class="cartao"><h2>${com ? 'Meses passados e próximos' : 'Últimos 6 meses'}</h2><p class="suave">Toque em um mês para abrir.</p>${G.meses(seis, ym)}<p class="suave legenda"><span><i class="rec"></i>Receitas</span><span><i class="des"></i>Despesas</span>${seis.some(m => m.aReceber || m.aPagar) ? '<span><i class="listra cinza"></i>Agendado</span>' : ''}</p></section>` : '';
      return topo + alertas + barraMes() + caixas + (p.ls.length || p.plano.length || Object.keys(g).length ? '' : '<p class="vazio">Nada lançado neste mês. Toque no microfone e diga: “gastei trinta reais na padaria”.</p>') + resumo + metas + proximos + evol + comp + limites + hist;
    },
    lancamentos() {
      const f = filtro, fimMes = I.iso(new Date(+ym.slice(0, 4), +ym.slice(5), 0));
      // Com filtro de categoria mostra cada compra no mês em que pesa no saldo, igual ao gráfico.
      const base = f.cat ? A.doPeriodo(ym + '-01', fimMes).concat(A.planejados(fimMes).filter(l => l.virtual && l.data.slice(0, 7) === ym)) : A.extrato(ym);
      const ls = base.filter(l => (!f.tipo || l.tipo === f.tipo) && (!f.cat || l.categoria === f.cat)).sort((a, b) => a.data < b.data ? 1 : a.data > b.data ? -1 : b.id - a.id), dias = {};
      ls.forEach(l => (dias[l.data] = dias[l.data] || []).push(l));
      const chip = (t, n) => `<button type="button" data-tipo="${t || ''}" aria-pressed="${f.tipo === t && !f.cat}">${n}</button>`;
      const cc = ls.filter(l => l.soCartao), pagos = ls.filter(l => l.pago && !l.soCartao), ag = ls.filter(l => !l.pago && !l.soCartao), v = (n, L, t) => { const x = A.soma(L, t); return x ? n + ' ' + brl(x) : ''; };
      const tot = [v('Entrou', pagos, 'receita'), v('Saiu', pagos, 'despesa'), v('A receber', ag, 'receita'), v('A pagar', ag, 'despesa'), v('Compras no cartão', cc, 'despesa'), v('Guardado', pagos, 'guardar'), v('Resgatado', pagos, 'resgatar')].filter(Boolean).map(x => `<span class="junto">${x}</span>`).join(' · ');
      return `<h1>Extrato</h1>${barraMes()}<div class="chips">${chip(null, 'Tudo')}${chip('receita', 'Receitas')}${chip('despesa', 'Despesas')}${f.cat ? `<button type="button" data-tipo="" aria-pressed="true" aria-label="Tirar filtro ${esc(f.cat)}">${esc(f.cat)} ×</button>` : ''}</div>` +
        (ls.length ? `<p class="suave">${tot}</p>` + Object.keys(dias).map(d => `<h2>${esc(I.maiuscula(A.dataFalada(d)))}</h2><div class="lista">${dias[d].map(item).join('')}</div>`).join('') : '<p class="vazio">Nada para mostrar neste mês.</p>');
    },
    contas() {
      const h = I.iso(new Date()), em = k => I.iso(I.somaDia(new Date(), k)), L = A.agenda(em(365)), fx = A.d.fixas, d30 = L.filter(l => l.ef <= em(30));
      const porDia = {}, fimMes = I.iso(new Date(+ym.slice(0, 4), +ym.slice(5), 0));
      A.agenda(fimMes > h ? fimMes : h).forEach(l => (porDia[l.data] = porDia[l.data] || []).push(l));
      const doDia = diaSel && diaSel.slice(0, 7) === ym ? (porDia[diaSel] || []) : null;
      const grupo = (t, ls) => ls.length ? `<h2>${t}</h2><div class="lista">${ls.map(item).join('')}</div>` : '';
      const depois = L.filter(l => l.ef > em(30));
      const cx = A.d.cartao, F = cx ? A.faturas() : [], P = A.parcelas();
      const fatura = f => `<details><summary><span class="nome">${f.fechada ? 'Fechada' : f.fecha > h ? 'Fecha ' + esc(A.dataFalada(f.fecha)) : ''}<small>Vence ${esc(A.dataFalada(f.vence))} · ${f.itens.length} ${f.itens.length > 1 ? 'compras' : 'compra'}</small></span><b class="num">${brl(f.total)}</b></summary>${f.itens.slice().reverse().map(l => `<div class="sub"><span>${dataCurta(l.compra).slice(0, 5)} ${esc(l.descricao)}${l.parcela ? ' ' + esc(l.parcela) : ''}</span><span class="num">${entra(l) ? '− ' : ''}${brl(l.valor)}</span></div>`).join('')}</details>`;
      const cartao = cx ? `<section class="cartao"><h2>Cartão de crédito</h2><p class="suave">Fecha no dia ${cx.fecha} e vence no dia ${cx.vence}</p>${F.length ? `<div class="linhas faturas">${F.slice(0, 3).map(fatura).join('')}</div>` : '<p class="suave">Nenhuma compra em aberto.</p>'}${F.length > 3 ? `<p class="suave">Mais ${F.length - 3} ${F.length > 4 ? 'faturas' : 'fatura'} com parcelas, total de ${brl(F.slice(3).reduce((t, f) => t + f.total, 0))}</p>` : ''}${P.length ? `<h3>Parcelas que faltam</h3>${P.map(x => `<div class="sub"><span>${esc(x.descricao)}, ${x.n}${x.n > 1 ? ' parcelas' : ' parcela'} até ${dataCurta(x.ate).slice(3)}</span><span class="num">${brl(x.valor)}</span></div>`).join('')}` : ''}</section>` : '';
      return `<h1>Agenda</h1><div class="caixas"><div class="caixa receitas"><span>A receber em 30 dias</span><b class="num">${brl(A.soma(d30, 'receita'))}</b></div><div class="caixa a-pagar"><span>A pagar em 30 dias</span><b class="num">${brl(A.soma(d30, 'despesa'))}</b></div></div>
        <section class="cartao">${barraMes()}${G.calendario(ym, porDia, h, diaSel)}${doDia ? `<div class="do-dia"><h3>${esc(I.maiuscula(A.dataFalada(diaSel)))}</h3>${doDia.map(item).join('') || '<p class="suave">Nada agendado neste dia.</p>'}${diaSel >= h ? `<p class="suave">Saldo previsto nesse dia: <b class="num">${brl(A.saldoEm(diaSel))}</b></p>` : ''}</div>` : '<p class="suave">Toque em um dia para ver o que está agendado.</p>'}</section>` + cartao +
        (L.length ? '' : '<p class="vazio">Nada agendado. Toque no microfone e diga: “agendar pagamento de cem reais do dentista para dia quinze”.</p>') +
        grupo('Em atraso', L.filter(l => l.data < h)) + grupo('Próximos 7 dias', L.filter(l => l.data >= h && l.data <= em(7))) + grupo('Até 30 dias', L.filter(l => l.data > em(7) && l.data <= em(30))) +
        (depois.length ? `<details class="depois"><summary><span class="nome">Depois<small>${depois.length} nos próximos 12 meses</small></span></summary><div class="lista">${depois.slice(0, 60).map(item).join('')}</div></details>` : '') +
        (fx.length ? `<h2>Que se repetem</h2><div class="lista">${fx.map(f => `<div class="item"><div>${esc(f.meta && A.meta(f.meta) ? 'Guardar para ' + A.meta(f.meta).nome : f.descricao)}<div class="suave">${esc(I.maiuscula(repete(f)))}${f.pagamento === 'Crédito' && cx ? ' · no cartão' : ''}${f.ate ? ', até ' + dataCurta(f.ate) : ''}${f.auto ? ' · baixa automática' : ''}</div></div><b class="num ${entra(f) ? 'entrou' : ''}">${sinal(f)} ${brl(f.valor)}</b></div>`).join('')}</div>` : '');
    },
    ajuda() {
      const grupos = [['Lançar', ['Gastei 45 reais e 90 no mercado no Pix ontem', 'Recebi 3 mil de salário', 'Comprei uma TV de 2.400 em 10 vezes no cartão', 'Gastei 45 no mercado e 30 na farmácia', 'Estorno de 50 reais do mercado']],
        ['Cartão de crédito', ['Meu cartão fecha dia 25 e vence dia 5', 'Gastei 80 reais no posto no crédito', 'Quanto está a fatura do cartão?', 'Paguei a fatura do cartão', 'Paguei 500 reais da fatura', 'Quantas parcelas faltam?']],
        ['Comparar e resumir', ['Qual foi meu maior gasto do mês?', 'Com o que mais gastei?', 'Gastei mais que no mês passado?', 'Quanto gastei no Pix esta semana?', 'Quanto gastei nos últimos 15 dias?', 'Resumo do mês passado', 'Salvar cópia de segurança']],
        ['Metas', ['Quero juntar 5 mil reais para a viagem até julho', 'Guardei 200 reais para a viagem', 'Guardar 300 reais para a viagem todo dia 5', 'Já tenho 1.000 reais na meta viagem', 'Quanto falta para a viagem?', 'Mudar a meta viagem para 6 mil', 'Apagar meta viagem']],
        ['Poupança', ['Guardei 200 reais na poupança', 'Tirei 100 reais da poupança', 'Tenho 3 mil na poupança', 'Quanto tenho na poupança?']],
        ['Agendar', ['Agendar pagamento de 300 reais do dentista para dia 15', 'Programar recebimento de mil reais do cliente para 20 de janeiro', 'Conta de luz de 180 reais vence dia 10', 'Paguei a conta de luz', 'Paguei 100 reais da conta de luz', 'Adiar a luz para dia 20']],
        ['Repetir', ['Aluguel de 1.500 todo dia 5', 'Faxina de 150 reais toda sexta-feira', 'Curso de 200 reais todo dia 10 por 6 meses', 'Internet de 120 reais todo dia 8 no débito automático', 'Mudar a conta fixa aluguel para 1.600', 'Apagar conta fixa aluguel']],
        ['Corrigir', ['Mudar o valor do último para 50 reais', 'Mudar a voz', 'Mudar a categoria do Uber para lazer', 'Apagar o último', 'Desfazer']],
        ['Seu nome', ['Meu nome é Maria', 'Mudar meu nome para Ana', 'Meu nome é com ípsilon', 'Meu nome é com eme no final', 'Meu nome é soletrando T H A Y S']],
        ['Planejar', ['Meu saldo inicial é 5 mil reais', 'Meu saldo é 2 mil reais', 'Limite de 800 reais para mercado']],
        ['Perguntar', ['Quando vence a conta de luz?', 'Quanto vou pagar em janeiro?', 'Quanto posso gastar por dia?', 'Quanto gastei este mês?', 'Quanto gastei com mercado?', 'O que tenho para pagar?', 'Qual meu saldo?', 'Qual a porcentagem de gastos?', 'Quais são os alertas?', 'Qual o saldo previsto para janeiro?', 'Quanto tenho a receber?', 'O que está agendado?']]];
      const atalho = N && N.fixarAtalho ? `<section class="cartao atalho"><h2>Microfone na tela inicial</h2><p class="suave">Um botão que abre o aplicativo já ouvindo, depois da digital.</p><button type="button" data-acao="atalho">Colocar na tela inicial</button></section>` : '';
      return `<h1>O que você pode falar</h1><p class="suave">Depois do resumo, toque em <b>Sim</b> para gravar ou em <b>Não</b> para descartar. Para corrigir, toque no microfone e fale a mudança, como “valor cinquenta reais”.</p><section class="cartao" style="margin-bottom:12px"><h2>Seu nome</h2>${formNome()}</section>` + atalho +
        grupos.map(([t, f]) => `<h2>${t}</h2><div class="lista">${f.map(x => `<span class="frase">“${x}”</span>`).join('')}</div>`).join('') +
        cartaoVoz() + `<h2>Ajustes</h2><div class="acoes"><button type="button" data-acao="ja-ouvir">Abrir o app já ouvindo: ${jaOuvir() ? 'ligado' : 'desligado'}</button><button type="button" data-acao="mudo">Respostas em voz alta: ${mudo ? 'desligadas' : 'ligadas'}</button><button type="button" data-acao="csv">Exportar para planilha</button><button type="button" data-acao="copia">Salvar cópia de segurança</button></div><p class="suave" style="margin-top:12px">${A.copiaEm ? 'Última cópia em ' + dataCurta(A.copiaEm) + '. ' : ''}Para recuperar uma cópia, diga “restaurar backup”.</p>
        <section class="cartao" id="privacidade"><h2>Privacidade</h2>
        <p>O aplicativo não tem cadastro, anúncios nem acesso à internet. Quem desenvolve não recebe nenhum dado seu.</p>
        <details><summary><span class="nome">Onde ficam seus dados</span></summary><p class="suave">Em um arquivo privado neste celular, aberto só depois da sua digital ou senha. Se o backup do Android estiver ligado, o celular também guarda esse arquivo na sua conta Google.</p></details>
        <details><summary><span class="nome">O que acontece com a sua voz</span></summary><p class="suave">O microfone só abre quando você toca nele, quando o aplicativo pergunta algo ou se você ligou o ajuste de abrir ouvindo. Quem transforma a fala em texto é o reconhecimento de voz do celular, do Google ou da Samsung, que pode enviar o áudio aos servidores dele. O aplicativo não guarda o áudio.</p></details>
        <details><summary><span class="nome">Como apagar tudo</span></summary><p class="suave">Diga “apagar tudo” e confirme duas vezes: fica só o seu nome. Para apagar também o nome, desinstale o aplicativo. As cópias que você salvou em outros lugares precisam ser apagadas lá.</p></details></section>`;
    }
  };
  // Vozes em português instaladas no celular. Tocar em uma já troca e fala um exemplo.
  function cartaoVoz() {
    if (!N || !N.vozes) return '';
    let v = null; try { v = JSON.parse(N.vozes()); } catch (e) { v = null; }
    const b = (k, x, t, on) => `<button type="button" data-${k}="${esc(x)}" aria-pressed="${on}">${t}</button>`, grupo = (t, c) => `<h3>${t}</h3><div class="chips" role="group" aria-label="${t}">${c}</div>`;
    const op = (k, L, a) => L.map(([x, t]) => b(k, x, t, Math.abs(x - a) < 0.01)).join('');
    const corpo = !v || !v.pronta ? '<p class="suave">' + (v && v.falhou ? 'O celular não tem voz em português instalada. Toque abaixo para instalar.' : 'Procurando as vozes do celular…') + '</p>'
      : '<p class="suave">Toque em uma voz para usar e ouvir um exemplo.</p>' + grupo('Voz', b('voz', '', 'Padrão do celular', !v.lista.includes(v.atual)) + v.lista.map((x, i) => b('voz', x, 'Voz ' + (i + 1), x === v.atual)).join('')) +
        grupo('Velocidade', op('ritmo', [[0.8, 'Devagar'], [1, 'Normal'], [1.25, 'Rápida']], v.ritmo)) + grupo('Tom', op('tom', [[0.8, 'Mais grave'], [1, 'Normal'], [1.2, 'Mais agudo']], v.tom));
    return `<section class="cartao" id="voz-do-app"><h2>Voz do aplicativo</h2>${corpo}<button type="button" class="mais" data-acao="mais-vozes">Instalar mais vozes no celular</button></section>`;
  }
  function trocarVoz(m) {
    let v; try { v = JSON.parse(N.vozes()); } catch (e) { return; }
    v = Object.assign(v, m); descartarEscuta(); calar();
    N.usarVoz(v.atual, v.ritmo, v.tom); desenhar();
    if (!A.pend) fechar();
    N.falar('Olá! Esta é a voz do aplicativo. Eu falo os valores assim: cento e vinte reais e cinquenta centavos.'); // exemplo, mesmo com as respostas em voz alta desligadas
  }
  function desenhar(topo) {
    const m = $('#tela'), y = m.scrollTop; m.innerHTML = T[tela]();
    if (tela === 'inicio' && $('#linha')) G.ligarLinha($('#linha'), A.diario(ym, com || ym > hojeYm()), A.painel(ym, com || ym > hojeYm()).inicial, d => {
      const x = [d.entrou && 'entrou ' + brl(d.entrou), d.saiu && 'saiu ' + brl(d.saiu), d.aEntrar && 'a receber ' + brl(d.aEntrar), d.aSair && 'a pagar ' + brl(d.aSair), d.guardou > 0 && 'para a poupança ' + brl(d.guardou), d.guardou < 0 && 'da poupança ' + brl(-d.guardou)].filter(Boolean);
      $('#leitura-linha').innerHTML = `<b class="num">${brl(d.saldo)}</b> <span>${d.futuro ? 'previsto para o dia ' + d.dia : 'dia ' + d.dia}${x.length ? ', ' + x.join(', ') : ''}</span>`;
    });
    m.scrollTop = topo ? 0 : y;
    document.querySelectorAll('nav [data-tela]').forEach(b => b.dataset.tela === tela ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  }
  const ir = t => { tela = t; desenhar(true); };

  // ---------- conversa ----------
  let prontoEm = 0;
  const confirma = () => !!A.pend && typeof A.pend.fazer === 'function', TOQUE = 'Toque em Sim ou Não, ou no microfone para falar.';
  function mostrar(ouvido, fala) {
    $('#conversa').hidden = false;
    if (ouvido != null) $('#ouvido').textContent = ouvido;
    if (fala != null) $('#fala').textContent = fala;
    const p = A.pend, c = $('#cartao'), conf = confirma();
    // Sim e Não só aparecem quando a pergunta é essa; se falta um valor ou uma data, fica o Descartar.
    if (conf && $('#simnao').hidden) prontoEm = performance.now();
    $('#simnao').hidden = !conf; $('#descartar').hidden = !p || conf; $('#sim').textContent = p && p.duplo === false ? 'Sim, apagar' : 'Sim';
    if (p && p.tipo === 'lancar') {
      const l = p.l, L = [['O quê', l.descricao], ['Categoria', l.categoria], [l.pago || A.ehCartao(l) && !l.rec || entra(l) && l.tipo !== 'receita' || l.tipo === 'guardar' ? 'Data' : l.rec ? 'Primeira vez' : l.tipo === 'receita' ? 'A receber em' : 'A pagar em', dataCurta(l.data)]];
      if (l.tipo === 'guardar' || l.tipo === 'resgatar') { L[0][1] = l.tipo === 'guardar' ? 'Guardar na poupança' : 'Tirar da poupança'; L.splice(1, 1); if (l.meta) L.splice(1, 0, ['Meta', A.meta(l.meta).nome]); }
      if (l.pagamento) L.push(['Pagamento', l.pagamento]);
      if (A.ehCartao(l)) L.push([l.parcelas > 1 || l.rec ? 'Primeira fatura' : 'Fatura', dataCurta(A.faturaDe(l.data))]);
      if (l.parcelas > 1) L.push(['Parcelas', l.parcelas + ' vezes']);
      if (l.rec) L.push(['Repete', repete({ ...l.rec, dia: l.fixa, data: l.data })]);
      if (l.rec && (l.rec.vezes || l.rec.ate)) L.push(['Termina', l.rec.vezes ? 'depois de ' + l.rec.vezes + (l.rec.vezes > 1 ? ' vezes' : ' vez') : dataCurta(l.rec.ate)]);
      if (l.auto && !l.pago) L.push(['Baixa', 'automática no dia']);
      c.innerHTML = `<p class="grande num">${sinal(l)} ${brl(l.valor)}</p><dl>${L.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('')}</dl>`;
      if (p.aviso) c.innerHTML += `<p class="passou">${esc(p.aviso)}</p>`;
      if (fala != null) $('#fala').textContent = 'Confirma? Para corrigir, toque no microfone e fale.';
    } else if (p && p.tipo === 'nome') {
      const g = I.grafias(p.nome);
      c.innerHTML = `<p class="grande">${esc(p.nome)}</p>` + (g.length ? `<p class="suave">Ou toque na escrita certa:</p><div class="grafias">${g.map(x => `<button type="button" data-grafia="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : '') + '<button type="button" class="mais" data-acao="digitar">Digitar meu nome</button>';
      if (fala != null) $('#fala').textContent = 'Confirma? Para corrigir, toque no microfone e diga a letra, como “com ípsilon” ou “eme de Maria”.';
    } else if (p && p.tipo === 'meta') {
      c.innerHTML = `<p class="grande num">${brl(p.c.valor)}</p><dl><dt>Meta</dt><dd>${esc(p.c.nome)}</dd>${p.c.prazo ? `<dt>Até</dt><dd>${dataCurta(p.c.prazo)}</dd>` : ''}</dl>`;
      if (fala != null) $('#fala').textContent = 'Confirma? Para corrigir, toque no microfone e fale o nome, o valor ou o prazo.';
    } else if (p && p.tipo === 'varios') {
      c.innerHTML = p.ops.map(o => `<div class="item"><div>${esc(o.tipo === 'guardar' ? 'Guardar na poupança' : o.tipo === 'resgatar' ? 'Tirar da poupança' : o.descricao)}<div class="suave">${esc(o.conta ? 'Baixa de conta em aberto' : o.categoria)}</div></div><b class="num ${entra(o) ? 'entrou' : ''}">${sinal(o)} ${brl(o.valor)}</b></div>`).join('');
      if (fala != null) $('#fala').textContent = `Confirma os ${p.ops.length}?`;
    } else c.innerHTML = '';
  }
  const pedeResposta = () => confirma() ? TOQUE : 'Toque no microfone para responder.';
  const fechar = () => { $('#conversa').hidden = true; };

  function falar(t, ouvirDepois) {
    depois = !!ouvirDepois;
    if (mudo) { if (depois) escutar(); return; }
    falando = true;
    if (N) { N.falar(t); return; }
    if (window.speechSynthesis) {
      const u = new SpeechSynthesisUtterance(t); u.lang = 'pt-BR'; u.onend = u.onerror = () => Voz.falou(); speechSynthesis.cancel(); speechSynthesis.speak(u);
    } else Voz.falou();
  }
  function calar() { falando = false; depois = false; if (N) N.calar(); else if (window.speechSynthesis) speechSynthesis.cancel(); }
  function responder(r, ouvido) {
    if (r.gravou && /^(Agendado|Cartão gravado|Gravad)/.test(r.fala) && A.planejados(I.iso(I.somaDia(new Date(), 45))).length) A.pediuAgenda = true; // avisarNativo roda logo depois, no setTimeout da gravação
    if (r.tela) { tela = r.tela; filtro = { tipo: null, cat: null }; if (tela === 'inicio') ym = r.ym || hojeYm(); }
    desenhar(!!r.tela); mostrar(ouvido, r.fala); $('#conversa').classList.toggle('com-alerta', !!r.alerta); falar(r.fala, r.ouvir && !confirma()); // Sim ou Não é no toque: o microfone só abre sozinho quando falta uma informação
    if (r.voz) { const s = $('#voz-do-app'); if (s) s.scrollIntoView(); else mostrar(null, 'Este aparelho não permite escolher a voz por aqui.'); }
    if (r.atalho) { if (N && N.fixarAtalho) N.fixarAtalho(); else mostrar('', 'Este aparelho não permite criar o atalho por aqui.'); }
    if (r.copia) salvarCopia();
    if (r.restaurar) {
      if (N) N.abrirCopia();
      else { const i = document.createElement('input'); i.type = 'file'; i.onchange = () => i.files[0].text().then(Voz.copiaLida); i.click(); }
    }
  }

  let web = null;
  function escutar() {
    if (ouvindo) return;
    ouvindo = true; $('#mic').classList.add('ouvindo'); $('#mic').setAttribute('aria-label', 'Parar de ouvir');
    mostrar('Ouvindo…', A.pend ? null : '');
    if (N) return N.escutar();
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!R) return Voz.erro('indisponivel');
    web = new R(); web.lang = 'pt-BR'; web.interimResults = true; let ok = false;
    web.onresult = e => { const x = e.results[e.results.length - 1]; if (x.isFinal) { ok = true; Voz.resultado(x[0].transcript); } else Voz.parcial(x[0].transcript); };
    web.onerror = e => { if (!ok) { ok = true; Voz.erro(e.error === 'not-allowed' ? 'permissao' : e.error === 'network' ? 'rede' : 'silencio'); } };
    web.onend = () => { if (!ok) Voz.erro('silencio'); };
    web.start();
  }
  function parar() { ouvindo = false; const m = $('#mic'); m.classList.remove('ouvindo'); m.style.removeProperty('--nivel'); m.setAttribute('aria-label', 'Falar'); }

  // Chamado pelo lado Android (e pelos testes).
  const Voz = window.Voz = {
    parcial(t) { if (ouvindo && t) $('#ouvido').textContent = '“' + t + '”'; },
    nivel(x) { if (ouvindo) $('#mic').style.setProperty('--nivel', Math.max(0, Math.min(1, x))); },
    resultado(t) { if (!ouvindo) return; parar(); tentativas = 0; responder(A.ouvir(t), '“' + t + '”'); },
    erro(c) {
      if (!ouvindo) return; parar();
      const m = { silencio: 'Não ouvi nada.', permissao: 'O microfone não está liberado. Abra Configurações, Aplicativos, Finanças por Voz, Permissões, e permita o microfone.', rede: 'O reconhecimento de voz precisa de internet agora. Confira a conexão ou baixe o português para uso sem internet nas configurações de voz do Google.', idioma: 'O português ainda não está instalado no reconhecimento de voz do celular.', indisponivel: 'Este aparelho está sem reconhecimento de voz. Instale ou ative o aplicativo Google.', ocupado: 'O microfone está ocupado. Tente de novo.' }[c] || 'Não consegui ouvir. Tente de novo.';
      if (A.pend) {
        mostrar(m + ' Ainda não gravei.', pedeResposta());
        if (c === 'silencio' && !confirma() && tentativas++ < 1) falar('Não ouvi. Pode repetir?', true);
      } else mostrar('', m);
    },
    falou() { if (!falando) return; falando = false; if (depois) { depois = false; escutar(); } },
    copiaLida(t) { calar(); if (!t) return mostrar('', 'Nenhum arquivo foi lido. Nada foi alterado.'); responder(A.proporRestauracao(t), ''); },
    aviso(t) { mostrar('', t); },
    // O arquivo ficou mesmo salvo. Se era a cópia de segurança, o próximo lembrete fica para daqui a um mês.
    salvou() {
      if (exportando !== 'copia') return mostrar('', 'Arquivo salvo.');
      A.copiaEm = I.iso(new Date()); localStorage.setItem('copiaEm', A.copiaEm); A.pediuAgenda = true; avisarNativo(); desenhar();
      mostrar('', 'Cópia salva. Vou lembrar de novo daqui a um mês. Se ela ficou só no celular, salve outra no Google Drive.');
    },
    // O app saiu da tela: para de ouvir, sem gravar nada.
    pausa() { mesVisto = hojeYm(); calar(); if (ouvindo) { parar(); mostrar(A.pend ? 'Ainda não gravei.' : '', A.pend ? pedeResposta() : 'Toque no microfone para falar.'); } },
    // O app acabou de ser desbloqueado. A saudação é só escrita; pelo atalho, ou se a pessoa ligou esse ajuste, já começa ouvindo.
    abriu(ouvir) { if ((ouvir || jaOuvir() && !A.pend) && !ouvindo) { calar(); tentativas = 0; escutar(); } },
    volta() {
      if (ym === mesVisto) ym = hojeYm(); // virou o mês com o aplicativo aberto: quem estava no mês atual continua no atual
      mesVisto = hojeYm(); A.gerarFixas(); if (!bloqueado) avisarNativo(); desenhar();
    },
    // As vozes do celular acabaram de carregar.
    vozes() { if (tela === 'ajuda' && !(document.activeElement && document.activeElement.matches('input'))) desenhar(); },
    // true = tratou o botão voltar; false = pode fechar o app
    voltar() {
      if (A.pend) { descartar(); return true; }
      if (!$('#conversa').hidden) { calar(); if (ouvindo) { if (N) N.pararEscuta(); parar(); } fechar(); return true; }
      if (tela !== 'inicio') { ir('inicio'); return true; }
      return false;
    }
  };
  function descartarEscuta() { if (ouvindo) { if (N) N.pararEscuta(); else if (web) web.abort(); parar(); } }
  function descartar() { calar(); descartarEscuta(); const r = A.descartar(); mostrar('', r.fala); }

  $('#mic').onclick = () => {
    if (ouvindo) { if (N) N.pararEscuta(); else if (web) web.abort(); parar(); if (A.pend) mostrar('Ainda não gravei.', pedeResposta()); else fechar(); return; }
    calar(); tentativas = 0; escutar();
  };
  $('#descartar').onclick = $('#nao').onclick = descartar;
  $('#sim').onclick = () => {
    // Um toque duplo não pode responder também à pergunta seguinte, como a de apagar tudo.
    if (!confirma() || performance.now() - prontoEm < 700) return;
    calar(); descartarEscuta();
    tentativas = 0; prontoEm = performance.now(); responder(A.ouvir('sim'), '');
  };
  let exportando = '';
  const salvarCopia = () => salvar('financas-copia-' + I.iso(new Date()) + '.json', 'application/json', JSON.stringify(A.d), 'copia');
  function salvar(nome, tipo, texto, que) {
    if (bloqueado) return mostrar('', 'Não consegui ler seus dados, então não há o que salvar agora. Feche e abra o aplicativo.');
    exportando = que || '';
    if (N) return N.exportar(nome, tipo, texto);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texto], { type: tipo })); a.download = nome; a.click(); Voz.salvou();
  }
  document.addEventListener('submit', e => {
    e.preventDefault(); if (!e.target.matches('.form-nome')) return;
    const i = e.target.elements.nome, r = A.digitarNome(i.value); if (!r.gravou && !r.erro) { i.focus(); return mostrar('', r.fala); }
    i.blur(); calar(); descartarEscuta();
    if (r.gravou) ir('inicio');
    responder(r, '');
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tela === 'inicio' && tela === 'inicio') { ym = hojeYm(); seg = null; } // já está no Início: volta para o mês atual
    if (b.dataset.tela) { filtro = { tipo: null, cat: null }; if (!A.pend && !ouvindo) { calar(); fechar(); } ir(b.dataset.tela); }
    if (b.dataset.ir === 'copia') return salvarCopia();
    if (b.dataset.ir) {
      const d = b.dataset.ir;
      filtro = { tipo: d === 'receitas' ? 'receita' : d === 'despesas' ? 'despesa' : null, cat: d.startsWith('cat:') ? d.slice(4) : null };
      ir(d === 'contas' ? 'contas' : 'lancamentos');
    }
    if ('tipo' in b.dataset) { filtro = { tipo: b.dataset.tipo || null, cat: null }; desenhar(); }
    if ('com' in b.dataset) { com = b.dataset.com === '1'; localStorage.setItem('realizado', com ? '0' : '1'); seg = null; desenhar(); }
    // Só escolhe a escrita; quem grava continua sendo a confirmação.
    if (b.dataset.grafia && A.pend && A.pend.tipo === 'nome') { calar(); descartarEscuta(); tentativas = 0; responder(A.proporNome(b.dataset.grafia), ''); }
    if (b.dataset.dia) { diaSel = diaSel === b.dataset.dia ? null : b.dataset.dia; desenhar(); }
    if (b.dataset.base) { baseComp = b.dataset.base; seg = null; desenhar(); }
    if (b.dataset.seg) { seg = seg === b.dataset.seg ? null : b.dataset.seg; desenhar(); }
    if (b.dataset.ym) { ym = b.dataset.ym; seg = null; desenhar(!!b.closest('.resumo')); }
    if (b.dataset.acao === 'alertas') { verAlertas = !verAlertas; desenhar(); }
    if (b.dataset.acao === 'inicial' && !A.pend && !ouvindo) mostrar('Saldo inicial é quanto você tinha no começo do mês.', 'Para mudar, toque no microfone e diga: “meu saldo inicial é cinco mil reais”.');
    if (b.dataset.mes) { seg = null; diaSel = null; ym = I.somaMes(ym + '-01', +b.dataset.mes).slice(0, 7); desenhar(); }
    const dia = I.iso(new Date());
    if (b.dataset.acao === 'digitar') { descartar(); fechar(); ir('ajuda'); const i = $('.form-nome input'); i.focus(); i.select(); }
    if ('voz' in b.dataset) trocarVoz({ atual: b.dataset.voz });
    if (b.dataset.ritmo) trocarVoz({ ritmo: +b.dataset.ritmo });
    if (b.dataset.tom) trocarVoz({ tom: +b.dataset.tom });
    if (b.dataset.acao === 'mais-vozes') N.maisVozes();
    if (b.dataset.acao === 'atalho') N.fixarAtalho();
    if (b.dataset.acao === 'ja-ouvir') { localStorage.setItem('ouvirAoAbrir', jaOuvir() ? '0' : '1'); desenhar(); }
    if (b.dataset.acao === 'mudo') { mudo = !mudo; localStorage.setItem('mudo', mudo ? '1' : '0'); if (mudo) calar(); desenhar(); }
    if (b.dataset.acao === 'csv') salvar('financas-' + dia + '.csv', 'text/csv', A.csv());
    if (b.dataset.acao === 'copia') salvarCopia();
    if (b.dataset.acao === 'ouvir-resumo') { const r = A.resumoNovo(); if (r && !ouvindo && !A.pend) { calar(); responder(A.r(A.falaResumo(r, 'em ' + A.nomeMes(r.ym))), ''); } }
  });

  desenhar(true);
  if (!bloqueado) avisarNativo();
  if (N && N.pronta) N.pronta();
  if (aviso) mostrar('', bloqueado ? 'Não consegui ler seus dados. Para protegê-los, a gravação está desligada. Feche e abra o aplicativo.' : 'Os dados salvos estavam danificados. Guardei o arquivo original à parte e comecei um novo.');
})();
