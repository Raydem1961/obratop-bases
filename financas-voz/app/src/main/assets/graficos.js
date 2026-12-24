/* Gráficos desenhados em SVG e HTML, sem biblioteca externa. Todo gráfico responde ao toque. */
(function (raiz) {
  'use strict';
  const { brl, pct } = Motor;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  // Cor fixa por categoria: não muda de mês para mês. As demais dividem o cinza.
  const COR = { Moradia: 1, Alimentação: 2, Mercado: 3, Transporte: 4, Saúde: 5, Lazer: 6, Educação: 7 };
  const cor = c => COR[c] ? 'var(--c' + COR[c] + ')' : 'var(--c0)';

  // Barra em que 100% é o saldo escolhido: uma fatia por categoria e o que sobrou.
  function composicao(cats, base, sel) {
    const gasto = cats.reduce((s, c) => s + c[1], 0), total = Math.max(base, gasto);
    const fixas = cats.filter(c => COR[c[0]]).sort((a, b) => COR[a[0]] - COR[b[0]]), outras = cats.filter(c => !COR[c[0]]);
    const seg = fixas.map(([n, v]) => ({ n, v })), so = outras.reduce((s, c) => s + c[1], 0);
    if (so) seg.push({ n: outras.length === 1 ? outras[0][0] : 'Demais categorias', v: so });
    const livre = base > gasto ? `<button type="button" class="seg livre${sel === '-' ? ' sel' : ''}" style="flex:${(base - gasto) / total}" data-seg="-" aria-label="Livre, ${pct((base - gasto) / base)}"></button>` : '';
    const marca = base < gasto ? `<div class="cem${base / total > 0.85 ? ' fim' : ''}" style="left:${base / total * 100}%"><span>100%</span></div>` : '';
    return { seg, html: `<div class="composicao${marca ? ' estourou' : ''}">${seg.map(s => `<button type="button" class="seg${sel === s.n ? ' sel' : ''}" style="flex:${s.v / total};background:${cor(s.n)}" data-seg="${esc(s.n)}" aria-label="${esc(s.n)}, ${pct(s.v / base)}"></button>`).join('')}${livre}${marca}</div>` };
  }

  const L = 340, H = 150, X0 = 6, X1 = 334, Y0 = 14, Y1 = 126;
  function escala(dias, inicial) {
    const vs = dias.flatMap(d => d.futuro ? [d.saldo] : [d.saldo, d.hoje ? d.prev : d.saldo]).concat(inicial), mi = Math.min(...vs), ma = Math.max(...vs), f = (ma - mi || Math.abs(ma) || 100) * 0.08;
    const a = mi - f, b = ma + f, n = dias.length;
    // O primeiro ponto é o saldo inicial, na borda esquerda.
    return { x: i => X0 + (X1 - X0) * (i + 1) / n, y: v => Y1 - (Y1 - Y0) * (v - a) / (b - a), a, b };
  }
  // Traço cheio: o que já aconteceu. Tracejado: o que está agendado.
  function linha(dias, inicial) {
    const e = escala(dias, inicial), ih = dias.findIndex(d => d.hoje), ult = dias.length - 1, q = (x, v) => x.toFixed(1) + ' ' + e.y(v).toFixed(1);
    const reais = dias.map((d, i) => [d, i]).filter(x => !x[0].futuro), futuros = dias.map((d, i) => [d, i]).filter(x => x[0].futuro);
    const real = reais.length ? 'M' + [q(X0, inicial)].concat(reais.map(([d, i]) => q(e.x(i), d.saldo))).join('L') : '';
    const partida = ih >= 0 ? [q(e.x(ih), dias[ih].saldo), q(e.x(ih), dias[ih].prev)] : [q(X0, inicial)];
    const temPrev = futuros.length || ih >= 0 && dias[ih].prev !== dias[ih].saldo, prev = temPrev ? 'M' + partida.concat(futuros.map(([d, i]) => q(e.x(i), d.saldo))).join('L') : '';
    const area = (c, x0, x1, k) => c ? `<path d="${c}L${x1.toFixed(1)} ${Y1}L${x0.toFixed(1)} ${Y1}Z" class="area ${k}"/>` : '', yi = e.y(inicial).toFixed(1), s = ih >= 0 ? ih : ult;
    const zero = e.a < 0 && e.b > 0 ? `<line x1="${X0}" x2="${X1}" y1="${e.y(0)}" y2="${e.y(0)}" class="zero"/><text x="${X1}" y="${e.y(0) - 4}" text-anchor="end">zero</text>` : '';
    const xh = ih >= 0 ? e.x(ih) : 0, rot = ih >= 0 && futuros.length && xh > 60 && xh < X1 - 60 ? `<text x="${xh}" y="145" text-anchor="middle">hoje</text>` : '';
    return `<svg id="linha" viewBox="0 0 ${L} ${H}" tabindex="0" role="slider" aria-label="Saldo por dia" aria-valuemin="1" aria-valuemax="${dias.length}" aria-valuenow="${s + 1}" aria-valuetext="Dia ${s + 1}, ${brl(dias[s].saldo)}">
      ${area(real, X0, reais.length ? e.x(reais[reais.length - 1][1]) : X0, '')}${area(prev, ih >= 0 ? xh : X0, e.x(ult), 'fraca')}${zero}<line x1="${X0}" x2="${X1}" y1="${yi}" y2="${yi}" class="ref"/><path d="${real}" class="traco"/><path d="${prev}" class="traco previsto"/>
      <line class="mira" x1="${e.x(s)}" x2="${e.x(s)}" y1="${Y0 - 8}" y2="${Y1}"/><circle class="ponto" cx="${e.x(s)}" cy="${e.y(dias[s].saldo)}" r="5"/>
      <text x="${X0}" y="145">dia 1</text>${rot}<text x="${X1}" y="145" text-anchor="end">${dias.length > 1 ? 'dia ' + dias.length : ''}</text></svg>`;
  }
  function ligarLinha(svg, dias, inicial, mostrar) {
    if (!svg) return;
    const e = escala(dias, inicial), mira = svg.querySelector('.mira'), pt = svg.querySelector('.ponto'), ih = dias.findIndex(d => d.hoje); let i = ih >= 0 ? ih : dias.length - 1;
    const vai = k => {
      i = Math.max(0, Math.min(dias.length - 1, k)); const x = e.x(i);
      mira.setAttribute('x1', x); mira.setAttribute('x2', x); pt.setAttribute('cx', x); pt.setAttribute('cy', e.y(dias[i].saldo));
      svg.setAttribute('aria-valuenow', i + 1); svg.setAttribute('aria-valuetext', 'Dia ' + (i + 1) + ', ' + brl(dias[i].saldo)); mostrar(dias[i]);
    };
    const toque = ev => { const r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * L; vai(Math.round((x - X0) / (X1 - X0) * dias.length) - 1); };
    svg.onpointerdown = ev => { svg.setPointerCapture(ev.pointerId); toque(ev); };
    svg.onpointermove = ev => { if (ev.pointerType === 'mouse' || ev.buttons) toque(ev); };
    svg.onkeydown = ev => { const d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (d) { ev.preventDefault(); vai(i + d); } };
    vai(i);
  }

  // Receitas e despesas lado a lado, por mês; a parte listrada é o que está agendado. Tocar em um mês abre aquele mês.
  function meses(ms, atual) {
    const mx = Math.max(1, ...ms.map(m => Math.max(m.entradas, m.saidas))), h = v => v / mx * 100;
    const col = (k, real, prev) => `<i class="col">${prev ? `<i class="${k} listra" style="height:${h(prev)}%"></i>` : ''}${real ? `<i class="${k}" style="height:${h(real)}%"></i>` : ''}</i>`;
    return `<div class="meses">${ms.map(m => `<button type="button" data-ym="${m.ym}" ${m.ym === atual ? 'aria-current="true"' : ''} aria-label="${esc(m.nome)}: receitas ${brl(m.entradas)}, despesas ${brl(m.saidas)}${m.aReceber || m.aPagar ? ', sendo agendados ' + brl(m.aReceber) + ' a receber e ' + brl(m.aPagar) + ' a pagar' : ''}"><span class="colunas">${col('rec', m.real.entradas, m.aReceber)}${col('des', m.real.saidas, m.aPagar)}</span><span>${esc(m.curto)}</span></button>`).join('')}</div>`;
  }

  // Calendário do mês: ponto verde a receber, ponto laranja a pagar.
  function calendario(ym, porDia, hoje, sel) {
    const [a, m] = ym.split('-').map(Number), vazios = new Date(a, m - 1, 1).getDay(), n = new Date(a, m, 0).getDate(), c = [];
    for (let i = 0; i < vazios; i++) c.push('<span></span>');
    for (let d = 1; d <= n; d++) {
      const x = ym + '-' + String(d).padStart(2, '0'), L = porDia[x] || [], rec = L.filter(l => l.tipo === 'receita' || l.tipo === 'resgatar').length, des = L.length - rec;
      c.push(`<button type="button" data-dia="${x}" class="${x === hoje ? 'hoje' : ''}" aria-pressed="${x === sel}" aria-label="Dia ${d}${des ? ', ' + des + ' a pagar' : ''}${rec ? ', ' + rec + ' a receber' : ''}">${d}<span class="pontos">${rec ? '<i class="rec"></i>' : ''}${des ? '<i class="des"></i>' : ''}</span></button>`);
    }
    return `<div class="calendario"><div class="semana" aria-hidden="true">${['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map(x => `<span>${x}</span>`).join('')}</div><div class="dias">${c.join('')}</div></div>`;
  }
  raiz.Graficos = { composicao, cor, linha, ligarLinha, meses, calendario, esc };
})(this);
