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
    const vs = dias.map(d => d.saldo).concat(inicial), mi = Math.min(...vs), ma = Math.max(...vs), f = (ma - mi || Math.abs(ma) || 100) * 0.08;
    const a = mi - f, b = ma + f, n = dias.length;
    // O primeiro ponto é o saldo inicial, na borda esquerda.
    return { x: i => X0 + (X1 - X0) * (i + 1) / n, y: v => Y1 - (Y1 - Y0) * (v - a) / (b - a), a, b };
  }
  function linha(dias, inicial) {
    const e = escala(dias, inicial), pts = [[X0, e.y(inicial)]].concat(dias.map((d, i) => [e.x(i), e.y(d.saldo)]));
    const p = pts.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(''), yi = e.y(inicial).toFixed(1), u = pts[pts.length - 1];
    const zero = e.a < 0 && e.b > 0 ? `<line x1="${X0}" x2="${X1}" y1="${e.y(0)}" y2="${e.y(0)}" class="zero"/>` : '';
    return `<svg id="linha" viewBox="0 0 ${L} ${H}" tabindex="0" role="slider" aria-label="Saldo por dia" aria-valuemin="1" aria-valuemax="${dias.length}" aria-valuenow="${dias.length}" aria-valuetext="Dia ${dias.length}, ${brl(dias[dias.length - 1].saldo)}">
      <path d="${p}L${u[0]} ${Y1}L${X0} ${Y1}Z" class="area"/>${zero}<line x1="${X0}" x2="${X1}" y1="${yi}" y2="${yi}" class="ref"/><path d="${p}" class="traco"/>
      <line class="mira" x1="${u[0]}" x2="${u[0]}" y1="${Y0 - 8}" y2="${Y1}"/><circle class="ponto" cx="${u[0]}" cy="${u[1]}" r="5"/>
      <text x="${X0}" y="145">dia 1</text><text x="${X1}" y="145" text-anchor="end">${dias.length > 1 ? 'dia ' + dias.length : ''}</text></svg>`;
  }
  function ligarLinha(svg, dias, inicial, mostrar) {
    if (!svg) return;
    const e = escala(dias, inicial), mira = svg.querySelector('.mira'), pt = svg.querySelector('.ponto'); let i = dias.length - 1;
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

  // Receitas e despesas lado a lado, por mês. Tocar em um mês abre aquele mês.
  function meses(ms, atual) {
    const mx = Math.max(1, ...ms.map(m => Math.max(m.entradas, m.saidas))), h = v => v ? Math.max(3, v / mx * 100) : 0;
    return `<div class="meses">${ms.map(m => `<button type="button" data-ym="${m.ym}" ${m.ym === atual ? 'aria-current="true"' : ''} aria-label="${esc(m.nome)}: entrou ${brl(m.entradas)}, saiu ${brl(m.saidas)}"><span class="colunas"><i class="rec" style="height:${h(m.entradas)}%"></i><i class="des" style="height:${h(m.saidas)}%"></i></span><span>${esc(m.curto)}</span></button>`).join('')}</div>`;
  }
  raiz.Graficos = { composicao, cor, linha, ligarLinha, meses, esc };
})(this);
