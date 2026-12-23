/* Tela. Toques só navegam, abrem o microfone, descartam ou exportam; gravar exige confirmação falada. */
(function () {
  'use strict';
  const I = Interprete, { Assistente, brl, pct, valido } = Motor, G = Graficos, $ = s => document.querySelector(s);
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
    if (N) return N.gravar(s);
    try { localStorage.setItem('financas', s); return true; } catch (e) { return false; }
  };
  const A = new Assistente(dados, gravar);

  let tela = 'inicio', ym = I.iso(new Date()).slice(0, 7), ouvindo = false, falando = false, depois = false, tentativas = 0;
  let filtro = { tipo: null, cat: null }, baseComp = 'inicial', seg = null, verAlertas = false;
  const hojeYm = () => I.iso(new Date()).slice(0, 7);
  let mudo = localStorage.getItem('mudo') === '1';
  const nomeMes = s => { const [a, m] = s.split('-'); return I.maiuscula(I.MESES[m - 1].replace('marco', 'março')) + ' de ' + a; };
  const dataCurta = s => s.split('-').reverse().join('/');

  // ---------- telas ----------
  const barraMes = () => `<div class="mes"><button type="button" data-mes="-1" aria-label="Mês anterior">‹</button><strong>${nomeMes(ym)}</strong><button type="button" data-mes="1" aria-label="Próximo mês">›</button></div>`;
  const item = l => {
    const h = I.iso(new Date()), at = !l.pago && l.data < h;
    const det = [l.categoria !== l.descricao && l.categoria, l.parcela && 'parcela ' + l.parcela, l.pagamento].filter(Boolean).map(esc).join(' · ');
    const sit = l.pago ? '' : `<span class="${at ? 'passou' : ''}">${at ? 'Atrasada, venceu' : l.tipo === 'receita' ? 'A receber' : 'Vence'} ${esc(A.dataFalada(l.data))}</span>`;
    return `<div class="item"><div>${esc(l.descricao)}<div class="suave">${[sit, det].filter(Boolean).join(' · ')}</div></div><b class="num ${l.tipo === 'receita' ? 'entrou' : ''}">${l.tipo === 'receita' ? '+' : '−'} ${brl(l.valor)}</b></div>`;
  };
  // Janela de 6 meses que não anda quando a pessoa toca em um mês dela.
  function ultimos() {
    const h = hojeYm(), fim = ym > h || ym < I.somaMes(h + '-01', -5).slice(0, 7) ? ym : h;
    return [-5, -4, -3, -2, -1, 0].map(k => { const y = I.somaMes(fim + '-01', k).slice(0, 7), m = A.mes(y); return { ym: y, nome: nomeMes(y), curto: nomeMes(y).slice(0, 3), entradas: m.entradas, saidas: m.saidas }; });
  }
  const T = {
    inicio() {
      const p = A.painel(ym), corrente = ym === hojeYm(), lim = A.d.limites, g = Object.fromEntries(p.cat);
      const nome = A.d.nome ? `, ${esc(A.d.nome)}` : '', al = corrente ? A.alertas() : [];
      const topo = `<h1>${A.saudacao()}${nome}, <span class="junto">seja bem-vindo!</span></h1>` + (A.d.nome ? '' : '<p class="convite">Como você se chama? Toque no microfone e diga “meu nome é”, seguido do seu nome.</p>');
      const alerta = x => `<button type="button" class="alerta ${x.grave ? 'grave' : ''}" data-ir="${esc(x.ir)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2.8 20h18.4zM12 10v4.5M12 17.3v.2"/></svg><span><b>${x.grave ? 'Alerta' : 'Atenção'}</b>${esc(x.texto)}</span></button>`;
      const alertas = al.length ? `<section class="alertas" aria-label="Alertas">${(verAlertas ? al : al.slice(0, 2)).map(alerta).join('')}${al.length > 2 ? `<button type="button" class="mais" data-acao="alertas">${verAlertas ? 'Mostrar menos' : 'Ver mais ' + (al.length - 2)}</button>` : ''}</section>` : '';
      const pv = corrente ? A.previsao() : null;
      const medidor = (f, n) => f === null ? `<div class="medida"><span>Saldo ${n} ${(n === 'inicial' ? p.inicial : p.atual) < 0 ? 'negativo' : 'zerado'}: sem percentual</span></div>` : `<div class="medida"><span>${pct(f)} do saldo ${n}</span><div class="trilho claro"><i style="width:${Math.min(100, f * 100)}%"></i></div></div>`;
      const caixas = `<div class="caixas">
        <button type="button" class="caixa atual" data-ir="lancamentos"><span>${corrente ? 'Saldo atual' : 'Saldo no fim do mês'}</span><b class="saldo num">${brl(p.atual)}</b>${pv === null ? '' : `<small>Previsão para o fim do mês, com as contas em aberto: ${brl(pv)}</small>`}</button>
        <button type="button" class="caixa inicial" data-acao="inicial"><span>Saldo inicial</span><b class="num">${brl(p.inicial)}</b></button>
        <button type="button" class="caixa receitas" data-ir="receitas"><span>Receitas</span><b class="num">${brl(p.entradas)}</b></button>
        <button type="button" class="caixa despesas" data-ir="despesas"><span>Despesas</span><b class="num">${brl(p.saidas)}</b>${p.saidas ? `<div class="medidas">${medidor(p.pInicial, 'inicial')}${medidor(p.pAtual, 'atual')}</div>` : ''}</button></div>`;

      let comp = '';
      if (p.cat.length) {
        const base = p[baseComp], esc100 = base > 0, c = G.composicao(p.cat, esc100 ? base : p.saidas, seg), s = c.seg.find(x => x.n === seg);
        const livre = seg === '-' && base > p.saidas, v = s ? s.v : livre ? base - p.saidas : p.saidas;
        const leitura = `<p class="leitura"><b class="num">${esc100 ? pct(v / base) : brl(v)}</b> <span>${esc(s ? s.n : livre ? 'Livre' : 'Total de despesas')}${esc100 ? ', ' + brl(v) : ''}</span></p>`;
        const lin = ([n, x]) => {
          const f = [p.inicial > 0 && pct(x / p.inicial) + ' do inicial', p.atual > 0 && pct(x / p.atual) + ' do atual'].filter(Boolean);
          return `<details><summary><i class="chave" style="background:${G.cor(n)}"></i><span class="nome">${esc(n)}<small>${f.length ? f.join(' · ') : pct(x / p.saidas) + ' das despesas'}</small></span><b class="num">${brl(x)}</b></summary>${p.ls.filter(l => l.pago && l.tipo === 'despesa' && l.categoria === n).sort((a, b) => a.data < b.data ? 1 : -1).map(l => `<div class="sub"><span>${dataCurta(l.data).slice(0, 5)} ${esc(l.descricao)}</span><span class="num">${brl(l.valor)}</span></div>`).join('')}</details>`;
        };
        comp = `<section class="cartao"><h2>Peso das despesas no saldo</h2><div class="troca" role="group" aria-label="Comparar com">${['inicial', 'atual'].map(b => `<button type="button" data-base="${b}" aria-pressed="${b === baseComp}">Saldo ${b}</button>`).join('')}</div>
          ${esc100 ? '' : `<p class="suave">O saldo ${baseComp} está ${base < 0 ? 'negativo' : 'zerado'}. A barra mostra só a divisão das despesas.</p>`}${leitura}${c.html}<div class="linhas">${p.cat.map(lin).join('')}</div></section>`;
      }
      const evol = p.ls.some(l => l.pago) ? `<section class="cartao"><h2>Saldo dia a dia</h2><p class="leitura" id="leitura-linha"></p>${G.linha(A.diario(ym), p.inicial)}<p class="suave legenda"><span><i class="tracejado"></i>Saldo inicial</span></p></section>` : '';
      const ks = Object.keys(lim), limites = ks.length ? `<section class="cartao"><h2>Limites do mês</h2>${ks.map(c => { const v = g[c] || 0, M = lim[c]; return `<div class="cat"><div class="topo"><span>${esc(c)}</span><b class="num">${pct(v / M)}</b></div><div class="trilho"><i class="${v > M ? 'estouro' : ''}" style="width:${Math.min(100, v / M * 100)}%"></i></div>${v > M ? `<span class="passou">Passou ${brl(v - M)} do limite de ${brl(M)}</span>` : `<span class="suave">Restam ${brl(M - v)} de ${brl(M)}</span>`}</div>`; }).join('')}</section>` : '';
      const seis = ultimos(), hist = seis.some(m => m.entradas || m.saidas) ? `<section class="cartao"><h2>Últimos 6 meses</h2><p class="suave">Toque em um mês para abrir.</p>${G.meses(seis, ym)}<p class="suave legenda"><span><i class="rec"></i>Receitas</span><span><i class="des"></i>Despesas</span></p></section>` : '';
      return topo + alertas + barraMes() + caixas + (p.ls.length ? '' : '<p class="vazio">Nada lançado neste mês. Toque no microfone e diga: “gastei trinta reais na padaria”.</p>') + comp + limites + evol + hist;
    },
    lancamentos() {
      const p = A.mes(ym), f = filtro, ls = p.ls.filter(l => (!f.tipo || l.tipo === f.tipo) && (!f.cat || l.categoria === f.cat)).sort((a, b) => a.data < b.data ? 1 : a.data > b.data ? -1 : b.id - a.id), dias = {};
      ls.forEach(l => (dias[l.data] = dias[l.data] || []).push(l));
      const chip = (t, n) => `<button type="button" data-tipo="${t || ''}" aria-pressed="${f.tipo === t && !f.cat}">${n}</button>`;
      const pagos = ls.filter(l => l.pago), tot = [f.tipo !== 'despesa' && !f.cat && 'Entrou ' + brl(A.soma(pagos, 'receita')), f.tipo !== 'receita' && 'Saiu ' + brl(A.soma(pagos, 'despesa'))].filter(Boolean).join(' · ');
      return `<h1>Extrato</h1>${barraMes()}<div class="chips">${chip(null, 'Tudo')}${chip('receita', 'Receitas')}${chip('despesa', 'Despesas')}${f.cat ? `<button type="button" data-tipo="" aria-pressed="true" aria-label="Tirar filtro ${esc(f.cat)}">${esc(f.cat)} ×</button>` : ''}</div>` +
        (ls.length ? `<p class="suave">${tot}</p>` + Object.keys(dias).map(d => `<h2>${esc(I.maiuscula(A.dataFalada(d)))}</h2><div class="lista">${dias[d].map(item).join('')}</div>`).join('') : '<p class="vazio">Nada para mostrar neste mês.</p>');
    },
    contas() {
      const ab = A.abertas(), fx = A.d.fixas;
      return `<h1>Contas</h1><h2>Em aberto</h2>` + (ab.length ? `<div class="lista">${ab.map(item).join('')}</div>` : '<p class="vazio">Nenhuma conta em aberto. Diga: “conta de luz de cento e oitenta reais vence dia dez”.</p>') +
        `<h2>Fixas, todo mês</h2>` + (fx.length ? `<div class="lista">${fx.map(f => `<div class="item"><div>${esc(f.descricao)}<div class="suave">Todo dia ${f.dia}</div></div><b class="num">${brl(f.valor)}</b></div>`).join('')}</div>` : '<p class="vazio">Nenhuma conta fixa. Diga: “aluguel de mil e quinhentos todo dia cinco”.</p>');
    },
    ajuda() {
      const grupos = [['Lançar', ['Gastei 45 reais e 90 no mercado no Pix ontem', 'Recebi 3 mil de salário', 'Comprei uma TV de 2.400 em 10 vezes no cartão']],
        ['Contas', ['Conta de luz de 180 reais vence dia 10', 'Aluguel de 1.500 todo dia 5', 'Paguei a conta de luz', 'Apagar conta fixa aluguel']],
        ['Corrigir', ['Mudar o valor do último para 50 reais', 'Mudar a categoria do Uber para lazer', 'Apagar o último', 'Desfazer']],
        ['Seu nome', ['Meu nome é Maria', 'Mudar meu nome para Ana']],
        ['Planejar', ['Meu saldo inicial é 5 mil reais', 'Meu saldo é 2 mil reais', 'Limite de 800 reais para mercado']],
        ['Perguntar', ['Quanto gastei este mês?', 'Quanto gastei com mercado?', 'O que tenho para pagar?', 'Qual meu saldo?', 'Qual a porcentagem de gastos?', 'Quais são os alertas?']]];
      return `<h1>O que você pode falar</h1><p class="suave">Depois de ouvir o resumo, diga “sim” para gravar, “não” para descartar, ou a correção, como “valor cinquenta reais”.</p>` +
        grupos.map(([t, f]) => `<h2>${t}</h2><div class="lista">${f.map(x => `<span class="frase">“${x}”</span>`).join('')}</div>`).join('') +
        `<h2>Ajustes</h2><div class="acoes"><button type="button" data-acao="mudo">Respostas em voz alta: ${mudo ? 'desligadas' : 'ligadas'}</button><button type="button" data-acao="csv">Exportar para planilha</button><button type="button" data-acao="copia">Salvar cópia de segurança</button></div><p class="suave" style="margin-top:12px">Para recuperar uma cópia, diga “restaurar backup”.</p>`;
    }
  };
  function desenhar(topo) {
    const m = $('#tela'), y = m.scrollTop; m.innerHTML = T[tela]();
    if (tela === 'inicio' && $('#linha')) G.ligarLinha($('#linha'), A.diario(ym), A.inicial(ym), d => {
      $('#leitura-linha').innerHTML = `<b class="num">${brl(d.saldo)}</b> <span>dia ${d.dia}${d.entrou ? ', entrou ' + brl(d.entrou) : ''}${d.saiu ? ', saiu ' + brl(d.saiu) : ''}</span>`;
    });
    m.scrollTop = topo ? 0 : y;
    document.querySelectorAll('nav [data-tela]').forEach(b => b.dataset.tela === tela ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  }
  const ir = t => { tela = t; desenhar(true); };

  // ---------- conversa ----------
  function mostrar(ouvido, fala) {
    $('#conversa').hidden = false;
    if (ouvido != null) $('#ouvido').textContent = ouvido;
    if (fala != null) $('#fala').textContent = fala;
    const p = A.pend, c = $('#cartao'); $('#descartar').hidden = !p;
    if (p && p.tipo === 'lancar') {
      const l = p.l, L = [['O quê', l.descricao], ['Categoria', l.categoria], [l.pago ? 'Data' : 'Vencimento', dataCurta(l.data)]];
      if (l.pagamento) L.push(['Pagamento', l.pagamento]);
      if (l.parcelas > 1) L.push(['Parcelas', l.parcelas + ' vezes']);
      if (l.fixa) L.push(['Repete', 'todo dia ' + l.fixa]);
      c.innerHTML = `<p class="grande num">${l.tipo === 'receita' ? '+' : '−'} ${brl(l.valor)}</p><dl>${L.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('')}</dl>`;
      if (fala != null) $('#fala').textContent = 'Diga “sim” para gravar, ou o que corrigir.';
    } else if (p && p.tipo === 'nome') {
      c.innerHTML = `<p class="grande">${esc(p.nome)}</p>`;
      if (fala != null) $('#fala').textContent = 'Diga “sim” para gravar. Se a grafia estiver errada, soletre letra por letra.';
    } else c.innerHTML = '';
  }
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
    if (r.tela) { tela = r.tela; filtro = { tipo: null, cat: null }; if (tela === 'inicio') ym = hojeYm(); }
    desenhar(!!r.tela); mostrar(ouvido, r.fala); $('#conversa').classList.toggle('com-alerta', !!r.alerta); falar(r.fala, r.ouvir);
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
        mostrar(m + ' Ainda não gravei.', 'Toque no microfone e diga “sim” para gravar.');
        if (c === 'silencio' && tentativas++ < 1) falar('Não ouvi. Confirma?', true);
      } else mostrar('', m);
    },
    falou() { if (!falando) return; falando = false; if (depois) { depois = false; escutar(); } },
    copiaLida(t) { calar(); if (!t) return mostrar('', 'Nenhum arquivo foi lido. Nada foi alterado.'); responder(A.proporRestauracao(t), ''); },
    aviso(t) { mostrar('', t); },
    // O app saiu da tela: para de ouvir, sem gravar nada.
    pausa() { calar(); if (ouvindo) { parar(); mostrar(A.pend ? 'Ainda não gravei.' : '', A.pend ? 'Toque no microfone e diga “sim” para gravar.' : 'Toque no microfone para falar.'); } },
    // O app acabou de ser desbloqueado: cumprimenta em voz alta, sem dizer valores.
    abriu() { if (!ouvindo && !A.pend) falar(A.boasVindas(), false); },
    volta() { A.gerarFixas(); desenhar(); },
    // true = tratou o botão voltar; false = pode fechar o app
    voltar() {
      if (A.pend) { descartar(); return true; }
      if (!$('#conversa').hidden) { calar(); if (ouvindo) { if (N) N.pararEscuta(); parar(); } fechar(); return true; }
      if (tela !== 'inicio') { ir('inicio'); return true; }
      return false;
    }
  };
  function descartar() { calar(); if (ouvindo) { if (N) N.pararEscuta(); else if (web) web.abort(); parar(); } const r = A.descartar(); mostrar('', r.fala); }

  $('#mic').onclick = () => {
    if (ouvindo) { if (N) N.pararEscuta(); else if (web) web.abort(); parar(); if (A.pend) mostrar('Ainda não gravei.', 'Toque no microfone e diga “sim” para gravar.'); else fechar(); return; }
    calar(); tentativas = 0; escutar();
  };
  $('#descartar').onclick = descartar;
  function salvar(nome, tipo, texto) {
    if (N) return N.exportar(nome, tipo, texto);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texto], { type: tipo })); a.download = nome; a.click();
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tela) { filtro = { tipo: null, cat: null }; if (!A.pend && !ouvindo) { calar(); fechar(); } ir(b.dataset.tela); }
    if (b.dataset.ir) {
      const d = b.dataset.ir;
      filtro = { tipo: d === 'receitas' ? 'receita' : d === 'despesas' ? 'despesa' : null, cat: d.startsWith('cat:') ? d.slice(4) : null };
      ir(d === 'contas' ? 'contas' : 'lancamentos');
    }
    if ('tipo' in b.dataset) { filtro = { tipo: b.dataset.tipo || null, cat: null }; desenhar(); }
    if (b.dataset.base) { baseComp = b.dataset.base; seg = null; desenhar(); }
    if (b.dataset.seg) { seg = seg === b.dataset.seg ? null : b.dataset.seg; desenhar(); }
    if (b.dataset.ym) { ym = b.dataset.ym; seg = null; desenhar(); }
    if (b.dataset.acao === 'alertas') { verAlertas = !verAlertas; desenhar(); }
    if (b.dataset.acao === 'inicial' && !A.pend && !ouvindo) mostrar('Saldo inicial é quanto você tinha no começo do mês.', 'Para mudar, toque no microfone e diga: “meu saldo inicial é cinco mil reais”.');
    if (b.dataset.mes) { seg = null; ym = I.somaMes(ym + '-01', +b.dataset.mes).slice(0, 7); desenhar(); }
    const dia = I.iso(new Date());
    if (b.dataset.acao === 'mudo') { mudo = !mudo; localStorage.setItem('mudo', mudo ? '1' : '0'); if (mudo) calar(); desenhar(); }
    if (b.dataset.acao === 'csv') salvar('financas-' + dia + '.csv', 'text/csv', A.csv());
    if (b.dataset.acao === 'copia') salvar('financas-copia-' + dia + '.json', 'application/json', JSON.stringify(A.d));
  });

  desenhar(true);
  if (aviso) mostrar('', bloqueado ? 'Não consegui ler seus dados. Para protegê-los, a gravação está desligada. Feche e abra o aplicativo.' : 'Os dados salvos estavam danificados. Guardei o arquivo original à parte e comecei um novo.');
})();
