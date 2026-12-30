/* Interprete: transforma uma frase falada em português em dados estruturados. Sem tela, sem gravação. */
(function (raiz) {
  'use strict';

  // Remove acentos mantendo o mesmo tamanho, para que os índices valham no texto original.
  const norm = s => Array.from(s).map(c => {
    const n = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return n.length === c.length ? n : c;
  }).join('');

  const UNID = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9 };
  const DEZ = { dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19 };
  const DEZENA = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90 };
  const CENT = { cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400, quinhentos: 500, quinhentas: 500, seiscentos: 600, seiscentas: 600, setecentos: 700, setecentas: 700, oitocentos: 800, oitocentas: 800, novecentos: 900, novecentas: 900 };

  function lerNumero(t) {
    if (t.includes(',')) return parseFloat(t.replace(/\./g, '').replace(',', '.'));
    if (/^\d{1,3}(\.\d{3})+$/.test(t)) return parseInt(t.replace(/\./g, ''), 10);
    return parseFloat(t);
  }

  // Troca números por extenso por algarismos: "mil e duzentos" -> "1200", "2 mil e 500" -> "2500".
  function numerizar(texto) {
    const tk = texto.trim().replace(/r\$\s*/gi, 'R$ ').split(/\s+/).map(t => {
      const m = t.match(/^(.*?)([,.;!?]*)$/);
      return { t: m[1], fim: m[2] };
    });
    const nivel = w => {
      if (!/^[a-z0-9.,]+$/.test(w) || w in {}) return null; // "constructor" não é número
      if (w in CENT) return [3, CENT[w]];
      if (w in DEZENA) return [2, DEZENA[w]];
      if (w in DEZ) return [1, DEZ[w], true];
      if (w in UNID) return [1, UNID[w]];
      if (/^\d+([.,]\d+)*$/.test(w)) return [0, lerNumero(w)];
      return null;
    };
    // Lê um grupo abaixo de mil a partir de i.
    function grupo(i) {
      let val = 0, ult = 9, n = 0, digito = false, j = i;
      while (j < tk.length) {
        let k = j;
        if (n && norm(tk[k].t) === 'e' && k + 1 < tk.length && !tk[k - 1].fim) k++;
        const x = nivel(norm(tk[k].t));
        if (!x) break;
        if (x[0] === 0) { if (n) break; return { val: x[1], j: k + 1, n: 1, digito: true }; }
        if (n && x[0] >= ult) break;
        if (x[2] && ult === 2) break; // "vinte e quinze" são dois números
        val += x[1]; ult = x[2] ? 1 : x[0]; n++; j = k + 1;
        if (tk[k].fim) break;
      }
      return n ? { val, j, n, digito } : null;
    }
    const saida = [];
    let i = 0;
    while (i < tk.length) {
      const w = norm(tk[i].t);
      const g = w === 'mil' ? { val: 1, j: i, n: 1 } : grupo(i);
      if (!g) { saida.push(tk[i].t + tk[i].fim); i++; continue; }
      let j = g.j, val = g.val, mil = false;
      if (j < tk.length && norm(tk[j].t) === 'mil' && !(j > i && tk[j - 1].fim)) {
        mil = true; val *= 1000; j++;
        if (j < tk.length && !tk[j - 1].fim) {
          const h = grupo(norm(tk[j].t) === 'e' ? j + 1 : j);
          if (h && h.val < 1000 && Number.isInteger(h.val)) { val += h.val; j = h.j; }
        }
      }
      let seg = j < tk.length ? norm(tk[j].t) : '';
      if (/^milh(ao|oes)$/.test(seg) && !tk[j - 1].fim) {
        val *= 1e6; mil = true; j++;
        const h = j < tk.length && !tk[j - 1].fim && norm(tk[j].t) !== 'de' ? grupo(norm(tk[j].t) === 'e' ? j + 1 : j) : null;
        if (h && h.val < 1000 && h.j < tk.length && norm(tk[h.j].t) === 'mil' && !tk[h.j - 1].fim) { val += h.val * 1000; j = h.j + 1; }
        if (j < tk.length && norm(tk[j].t) === 'de' && j + 1 < tk.length && /^rea(l|is)$/.test(norm(tk[j + 1].t))) j++; // "um milhão de reais"
        seg = j < tk.length ? norm(tk[j].t) : '';
        saida.push(String(Math.round(val * 100) / 100).replace('.', ',') + tk[j - 1].fim); i = j; continue;
      }
      // "um/uma" sozinho é artigo, a não ser antes de "real", "vez" etc.
      if (!mil && g.n === 1 && (w === 'um' || w === 'uma') && !/^(real|vez|centavo)$/.test(seg)) {
        saida.push(tk[i].t + tk[i].fim); i++; continue;
      }
      const bruto = g.digito && !mil ? tk[j - 1].t : String(Math.round(val * 100) / 100).replace('.', ',');
      saida.push(bruto + tk[j - 1].fim);
      i = j;
    }
    return saida.join(' ');
  }

  // ---------- datas ----------
  const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const SEMANA = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
  const p2 = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  const deIso = s => { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d); };
  const diaNoMes = (ano, mes, dia) => new Date(ano, mes, Math.min(dia, new Date(ano, mes + 1, 0).getDate()));
  const somaMes = (s, n, diaFixo) => { const d = deIso(s); return iso(diaNoMes(d.getFullYear(), d.getMonth() + n, diaFixo || d.getDate())); };
  const somaDia = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

  // futuro=true escolhe a próxima ocorrência (vencimentos); senão, a mais recente que já passou.
  function acharData(n, hoje, futuro) {
    let m;
    const r = (d, mm) => ({ data: iso(d), ini: mm.index, fim: mm.index + mm[0].length });
    const Y = hoje.getFullYear(), M = hoje.getMonth();
    if ((m = n.match(/\bdepois de amanha\b/))) return r(somaDia(hoje, 2), m);
    if ((m = n.match(/\b(anteontem|antes de ontem)\b/))) return r(somaDia(hoje, -2), m);
    if ((m = n.match(/\bontem\b/))) return r(somaDia(hoje, -1), m);
    if ((m = n.match(/\bhoje\b/))) return r(hoje, m);
    if ((m = n.match(/\bamanha\b/))) return r(somaDia(hoje, 1), m);
    if ((m = n.match(/\b(?:ha |faz )?(\d{1,3}) dias? atras\b/)) || (m = n.match(/\b(?:ha|faz) (\d{1,3}) dias?\b/))) return r(somaDia(hoje, -m[1]), m);
    if ((m = n.match(/\b(?:daqui a |em )(\d{1,3}) dias?\b/))) return r(somaDia(hoje, +m[1]), m);
    const comMes = (dia, mes, ano, mm) => {
      if (dia < 1 || dia > 31 || mes < 0 || mes > 11) return null;
      if (ano != null) return r(diaNoMes(ano < 100 ? 2000 + ano : ano, mes, dia), mm);
      let d = diaNoMes(Y, mes, dia);
      if (futuro && d < hoje) d = diaNoMes(Y + 1, mes, dia);
      if (!futuro && d > hoje) d = diaNoMes(Y - 1, mes, dia);
      return r(d, mm);
    };
    if ((m = n.match(new RegExp('\\b(?:dia )?(\\d{1,2}|primeiro) de (' + MESES.join('|') + ')(?: de (\\d{4}))?\\b'))))
      return comMes(m[1] === 'primeiro' ? 1 : +m[1], MESES.indexOf(m[2]), m[3] ? +m[3] : null, m);
    if ((m = n.match(/\b(?:dia )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/))) return comMes(+m[1], m[2] - 1, m[3] ? +m[3] : null, m);
    if ((m = n.match(/\bdia (\d{1,2}|primeiro)\b( do mes que vem| do proximo mes| do mes passado)?/))) {
      const dia = m[1] === 'primeiro' ? 1 : +m[1];
      if (dia >= 1 && dia <= 31) {
        if (m[2]) return r(diaNoMes(Y, M + (/passado/.test(m[2]) ? -1 : 1), dia), m);
        let d = diaNoMes(Y, M, dia);
        if (futuro && d < hoje) d = diaNoMes(Y, M + 1, dia);
        if (!futuro && d > hoje) d = diaNoMes(Y, M - 1, dia);
        return r(d, m);
      }
    }
    const re = /\b(na |no |nesta |neste |ultima |ultimo |proxima |proximo )?(domingo|segunda|terca|quarta|quinta|sexta|sabado)([- ]feira)?( passad[ao]| que vem)?\b/g;
    while ((m = re.exec(n))) {
      if (!(m[1] || m[3] || m[4] || m[2] === 'domingo' || m[2] === 'sabado' || !n.slice(re.lastIndex).trim())) continue;
      if (/^ (parcela|prestacao|via|vez|metade|mao)\b/.test(n.slice(re.lastIndex))) continue; // "a segunda parcela" não é dia da semana
      const alvo = SEMANA.indexOf(m[2]);
      const prox = m[4] ? /vem/.test(m[4]) : m[1] && /prox/.test(m[1]) ? true : futuro;
      const dif = prox ? ((alvo - hoje.getDay() + 7) % 7 || 7) : -((hoje.getDay() - alvo + 7) % 7 || (m[4] || /ultim/.test(m[1] || '') ? 7 : 0));
      return r(somaDia(hoje, dif), m);
    }
    if ((m = n.match(/\bsemana passada\b/))) return r(somaDia(hoje, -7), m);
    if ((m = n.match(/\bsemana que vem\b/))) return r(somaDia(hoje, 7), m);
    if ((m = n.match(/\b(mes que vem|proximo mes)\b/))) return r(diaNoMes(Y, M + 1, hoje.getDate()), m);
    if ((m = n.match(/\bmes passado\b/))) return r(diaNoMes(Y, M - 1, hoje.getDate()), m);
    return null;
  }

  // ---------- valor, sempre devolvido em centavos ----------
  const NUM = '(\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)(?![\\d])';
  function acharValor(n) {
    const re = new RegExp('(r\\$\\s*)?(?<![\\d.,/])' + NUM + '(\\s*(?:reais|real|contos?|pilas?|paus))?(?:\\s*(?:e|com)\\s*(?:(\\d{1,2})\\s*centavos?|(\\d{2})(?![\\d.,/])(?!\\s*[a-z]{4,})))?(\\s*centavos?)?', 'g');
    const c = [];
    let m;
    while ((m = re.exec(n))) {
      let v = Math.round(lerNumero(m[2]) * 100);
      const cent = m[4] || m[5];
      if (cent && Number.isInteger(lerNumero(m[2]))) v += +cent;
      else if (!cent && m[6] && !m[3]) v = Math.round(lerNumero(m[2]));
      if (!(v > 0)) continue;
      const antes = n.slice(0, m.index);
      const peso = m[1] || m[3] || m[6] || cent ? 3 : /[.,]\d/.test(m[2]) ? 2 : /\b(por|deu|foi|custou|valor( de)?|total( de)?|e|gastei|paguei|recebi|ganhei)\s*$/.test(antes) ? 1 : 0;
      c.push({ valor: v, ini: m.index, fim: m.index + m[0].length, peso });
    }
    // Empate: vale o último número dito ("2 cafés 15").
    return c.reduce((a, b) => (!a || b.peso >= a.peso ? b : a), null);
  }

  // ---------- categorias ----------
  const CATEGORIAS = {
    Alimentação: 'restaurante lanche lanchonete almoco jantar cafe pizza hamburguer ifood padaria pao bar cerveja sorvete acai pastel churrasco comida delivery marmita almocei jantei lanchei',
    Mercado: 'mercado supermercado feira hortifruti acougue sacolao atacadao assai carrefour compras',
    Transporte: 'uber taxi 99 gasolina combustivel etanol alcool diesel posto estacionamento pedagio onibus metro passagem oficina mecanico pneu ipva carro moto abasteci',
    Moradia: 'aluguel condominio luz energia agua gas internet iptu faxina diarista faxineira reforma moveis casa',
    Saúde: 'farmacia remedio medico consulta dentista exame hospital academia psicologo terapia oculos',
    Educação: 'escola faculdade curso livro mensalidade material aula',
    Lazer: 'cinema show viagem hotel jogo passeio festa teatro praia netflix spotify streaming ingresso',
    Vestuário: 'roupa sapato tenis camisa calca vestido loja',
    Telefone: 'celular telefone recarga claro vivo tim',
    Beleza: 'cabelo cabeleireiro barbeiro salao manicure perfume maquiagem',
    Pets: 'cachorro gato racao veterinario pet petshop',
    Presentes: 'presente doacao dizimo oferta',
    'Impostos e taxas': 'imposto taxa tarifa multa juros anuidade seguro',
    Eletrônicos: 'tv televisao computador notebook geladeira fogao fone eletronico'
  };
  const CAT_RECEITA = {
    Salário: 'salario pagamento holerite adiantamento ferias decimo',
    Vendas: 'venda vendi vendas cliente servico obra',
    Rendimentos: 'rendimento dividendo investimento juros aluguel poupanca',
    Reembolso: 'reembolso reembolsou reembolsaram estorno estornaram estornou devolucao devolveu devolveram devolvido cashback'
  };
  const procura = (n, mapa) => {
    for (const [nome] of Object.entries(mapa)) if (new RegExp('\\b' + norm(nome) + '\\b').test(n)) return nome;
    let melhor = null;
    for (const [nome, ks] of Object.entries(mapa)) for (const k of ks.split(' ')) {
      const m = n.match(new RegExp('\\b' + k + '(s|es)?\\b'));
      if (m && (!melhor || m.index < melhor.i)) melhor = { nome, i: m.index };
    }
    return melhor && melhor.nome;
  };
  const acharCategoria = (n, tipo) => tipo === 'receita' ? procura(n, CAT_RECEITA) : procura(n, CATEGORIAS);

  function acharPagamento(n) {
    const L = [
      ['Débito', /\b(?:cartao de |cartao no |no )?debito\b/], ['Crédito', /\b(?:cartao de |cartao no |no )?credito\b/],
      ['Pix', /\bpix\b/], ['Vale', /\b(vale[- ](?:alimentacao|refeicao)|vr|va)\b/], ['Boleto', /\bboleto\b/],
      ['Dinheiro', /\b(?:em |no )?(dinheiro|especie)\b/], ['Transferência', /\b(transferencia|ted)\b/], ['Crédito', /\bcartao\b/]
    ];
    for (const [nome, re] of L) { const m = n.match(re); if (m) return { pagamento: nome, ini: m.index, fim: m.index + m[0].length }; }
    return null;
  }

  // ---------- descrição ----------
  const VAZIAS = new Set(('a o as os um uma uns umas de do da dos das em no na nos nas com por pelo pela para pra pro ao e que foi deu custou valor total reais real ' +
    'eu me meu minha hoje gastei gasto gastos paguei pagar pago comprei compra despesa recebi receber recebimento ganhei entrou caiu vendi receita entrada lancar lance lanca registrar registra ' +
    'registre anotar anota anote adicionar adiciona adicione gravar grava grave novo nova conta fixa fixo mensal mensalmente vence vencendo vencimento tenho preciso vou parcelado parcelada parcelei parcelas dividido vezes so ai ' +
    'agendar agende agenda agendado agendada agendamento programar programe programa programado programada marcar marque marca pagamento data partir comecando seguinte proximo proxima ' +
    'devolveu devolveram reembolsou reembolsaram transferi coloquei tambem fiz fazer mandei mandar enviei enviar lembrar lembre lembra venceu ' +
    'mais numa num ja esse essa este esta').split(' '));
  function limpar(t) {
    let w = t.split(/\s+/).filter(Boolean);
    const v = x => { const k = norm(x).replace(/[^a-z0-9$]/g, ''); return !k || VAZIAS.has(k); };
    while (w.length && v(w[0])) w.shift();
    while (w.length && v(w[w.length - 1])) w.pop();
    return w.join(' ').replace(/[.,;:!?]+$/, '');
  }
  const maiuscula = s => s ? s[0].toUpperCase() + s.slice(1) : s;
  const apagaTrechos = (txt, trechos) => {
    const c = txt.split('');
    trechos.filter(Boolean).forEach(x => { for (let i = x.ini; i < x.fim; i++) c[i] = '\u0001'; });
    return c.join('');
  };

  const V_DESP = /\b(pagamento|gastei|gasto|paguei|pagar|comprei|compra|despesa|parcelei|perdi|devo|vence|vencimento)\b/;
  const V_REC = /\b(recebi|receber|recebimento|ganhei|entrou|caiu|vendi|receita|entrada|me pagou|me pagaram|depositaram|salario|peguei\b.*\bemprestad[oa]|pegar\b.*\bemprestad[oa]|reembols\w*|estorn\w*|cashback|devolv(?:eu|eram|ido)|rendimento|rendeu)\b/;

  // Dinheiro guardado não é gasto nem receita: 'guardar' sai do saldo e vai para a poupança, 'resgatar' volta.
  const POUP = /\b(poupanca|cofrinho|caixinha|reserva de emergencia|minha reserva|investimentos?|cdb|tesouro|metas?)\b/;
  function poupanca(n) {
    if (POUP.test(n) && /\b(transfer|pass|mand|coloq|bot|deposit)\w+\b.*\bd[ao] .*\b(?:para|pra|na|no) (?:a |o )?(?:minha |meu )?(?:conta|saldo|carteira|banco)\b/.test(n)) return 'resgatar';
    if (/\b(resgat\w+|tirei|tirar|saquei|retirei|peguei)\b/.test(n) && (POUP.test(n) || /^resgat/.test(n))) return 'resgatar';
    if (/^(?:ja |agendar |agende |programar |programe )?(guardei|guardar|guarde|guarda|poupei|poupar|separei)\b/.test(n)) return 'guardar';
    if (POUP.test(n) && /\b(transfer\w+|deposit(?:ei|ar)|apliquei|aplicar|investi|investir|coloquei|colocar|botei|juntei|economizei|mandei|passei)\b/.test(n)) return 'guardar';
    return null;
  }

  // Prazo de uma meta: "até dezembro", "até o fim do ano", "até 15 de março", "em 10 meses". Devolve o último dia.
  function acharPrazo(n, hoje) {
    const tr = m => ({ ini: m.index, fim: m.index + m[0].length }), Y = hoje.getFullYear(), M = hoje.getMonth(); let m;
    if ((m = n.match(new RegExp('\\b(?:ate|para|pra) (?:o )?(?:fim (?:do |de |desse |deste )?|final (?:do |de )?|mes de )?(ano que vem|ano|' + MESES.join('|') + ')(?: (?:de |do ano de )?(\\d{4}))?\\b')))) {
      if (/^ano/.test(m[1])) return { data: iso(new Date(m[2] ? +m[2] : Y + (/vem/.test(m[1]) ? 1 : 0), 12, 0)), ...tr(m) };
      const k = MESES.indexOf(m[1]); return { data: iso(new Date(m[2] ? +m[2] : Y + (k < M ? 1 : 0), k + 1, 0)), ...tr(m) };
    }
    if ((m = n.match(/\b(?:em|daqui a|por|durante) (\d{1,3}|um|uma) (mes|meses|anos?)\b/))) return { data: somaMes(iso(hoje), (+m[1] || 1) * (/^ano/.test(m[2]) ? 12 : 1)), ...tr(m) };
    if ((m = n.match(/\bate (?:o )?/))) { const d = acharData(n.slice(m.index + m[0].length), hoje, true); if (d && d.ini === 0) return { data: d.data, ini: m.index, fim: m.index + m[0].length + d.fim }; }
    return null;
  }
  // "quero juntar 5 mil para a viagem até julho" -> { nome, valor, prazo }
  function lerMeta(texto, hoje) {
    const t = numerizar(texto), n = norm(t), pz = acharPrazo(n, hoje), resto = pz ? apagaTrechos(n, [pz]) : n, v = acharValor(resto);
    const nome = apagaTrechos(t, [pz, v]).split(/\u0001+/).map(x => limpar(x.replace(/(^|\s)(eu|quero|preciso|juntar|guardar|economizar|poupar|criar|crie|cria|definir|fazer|nova|minha|meta|metas|economia|dinheiro|grana|comprar|chamada)(?=\s|$)/gi, ' ').replace(/(^|\s)(eu|quero|preciso|juntar|guardar|economizar|poupar|criar|crie|cria|definir|fazer|nova|minha|meta|metas|economia|dinheiro|grana|comprar|chamada)(?=\s|$)/gi, ' '))).filter(Boolean).join(' ');
    return { nome: maiuscula(nome).slice(0, 40), valor: v ? v.valor : null, prazo: pz ? pz.data : null };
  }

  // "fecha dia 25 e vence dia 5\" -> { fecha: 25, vence: 5 }
  function diasCartao(texto) {
    const n = norm(numerizar(texto)).replace(/\bprimeiro\b/g, '1'), d = re => { const m = n.match(re); return m && +m[1] >= 1 && +m[1] <= 31 ? +m[1] : null; };
    return { fecha: d(/\bfech\D{0,40}?(\d{1,2})\b/), vence: d(/\b(?:vence|vencimento|vencer|pago|pagar)\D{0,40}?(\d{1,2})\b/), so: d(/^(?:(?:no |o |todo )?dia )?(\d{1,2})$/) };
  }

  /* Vários lançamentos na mesma frase: "gastei 45 no mercado e 30 na farmácia". Devolve as frases separadas, ou null.
     Só separa quando cada parte tem o próprio valor e a própria descrição. */
  const VERBO = '(?:ja |tambem |mais |depois )*(?:(gastei|paguei|comprei|recebi|ganhei|guardei|agendar|agende|programar|programe) (?:mais |uns |umas )?)?';
  const QTIA = '(?:r\\$ )?\\d[\\d.,]*(?: (?:reais|real))?(?:\\u0002\\d{2}(?: centavos)?)?(?: (?:reais|real))?';
  const PARTE_A = new RegExp('^' + VERBO + QTIA + ' (?:com|de|do|da|dos|das|no|na|nos|nas|em|para|pro|pra|pelo|pela) \\S.*$');
  const PARTE_B = new RegExp('^' + VERBO + '[^\\d]*[a-z]{3}[^\\d]* ' + QTIA + '(?: (?:hoje|ontem|anteontem|amanha|dia|todo|toda|vence|no|na|em)\\b.*)?$');
  function separar(texto, hoje) {
    const t = numerizar(texto).replace(/(\d+(?: reais| real)?) e (\d{2})(?![\d.,]|\s+(?:reais|real)\b)/gi, '$1\u0002$2'), partes = [];
    const ok = x => { const n = norm(x).replace(/[.!?]+$/, '').trim(); return PARTE_A.test(n) || PARTE_B.test(n); };
    const pc = t.split(/((?:[,;]\s*)?\s(?:e|mais|depois)\s+(?:mais\s+|depois\s+)?|[,;]\s+)/i);
    let cur = pc[0];
    for (let i = 1; i < pc.length; i += 2) if (ok(cur) && ok(pc[i + 1])) { partes.push(cur); cur = pc[i + 1]; } else cur += pc[i] + pc[i + 1];
    partes.push(cur);
    if (partes.length < 2 || !partes.every(ok)) return null;
    let verbo = '';
    const L = partes.map(x => { x = x.trim().replace(/\u0002/g, ' e '); const m = norm(x).match(new RegExp('^' + VERBO)); if (m[1]) { verbo = m[1]; return x; } return (verbo ? verbo + ' ' : '') + x; });
    // Uma data dita uma vez só vale para todos.
    const ds = L.map(x => acharData(norm(x), hoje, false)), um = ds.filter(Boolean);
    const rep = L.some(x => /\btod[oa]\b/.test(norm(x)));
    return um.length === 1 && !rep ? L.map((x, i) => ds[i] ? x : x + ' ' + norm(L[ds.indexOf(um[0])]).slice(um[0].ini, um[0].fim)) : L;
  }

  function lancamento(texto, hoje) {
    const t = numerizar(texto), n = norm(t);
    const d = n.search(V_DESP), r = n.search(V_REC);
    const poup = poupanca(n), tipo = poup || (r >= 0 && (d < 0 || r < d) ? 'receita' : 'despesa');
    let resto = n;
    const marcas = [];
    const tira = x => { if (x) { marcas.push(x); resto = apagaTrechos(resto, [x]); } return x; };
    const trecho = m => m && { ini: m.index, fim: m.index + m[0].length };

    let m;
    const comecaPago = /^(ja )?(gastei|paguei|comprei|recebi|ganhei)\b/.test(n);
    const agendar = !comecaPago && /\b(agend\w*|program(?:ar|e|ado|ada|a)|marcar?|marque)\b/.test(n);
    let auto = null;
    if ((m = resto.match(/\b(?:no |em |com |por )?(?:(debito) automatico|(?:pagamento |baixa |credito )?automatic(?:o|a|amente))\b/))) { auto = m[1] ? 'Débito' : 'sim'; tira(trecho(m)); }

    // Repetição: rec = { u: 'd' (dias) | 'm' (meses), n }, com fim opcional.
    let rec = null, fixa = null, semana = null;
    const REC = [
      [/\ba? ?cada (\d{1,3}) (dia|semana|quinzena|mes|ano)(?:s|es)?\b/, x => ({ dia: ['d', 1], semana: ['d', 7], quinzena: ['d', 15], mes: ['m', 1], ano: ['m', 12] }[x[2]].map((y, i) => i ? y * Math.max(1, +x[1]) : y))],
      [/\btod[oa]s? (?:o |os |as )?(?:dia (\d{1,2}|primeiro)|mes(?:es)?(?:,? (?:no )?dia (\d{1,2}|primeiro))?)\b/, x => { const d = x[1] || x[2]; fixa = d === 'primeiro' ? 1 : d ? +d : -1; return ['m', 1]; }],
      [/\btod[oa]s? (?:o |a |os |as )?(domingo|segunda|terca|quarta|quinta|sexta|sabado)s?(?:[- ]feiras?)?\b/, x => { semana = SEMANA.indexOf(x[1]); return ['d', 7]; }],
      [/\b(semanal(mente)?|toda semana|todas as semanas|por semana)\b/, () => ['d', 7]], [/\b(quinzenal(mente)?|toda quinzena|por quinzena)\b/, () => ['d', 15]],
      [/\b(diariamente|todos os dias)\b/, () => ['d', 1]], [/\bbimestral(mente)?\b/, () => ['m', 2]], [/\btrimestral(mente)?\b/, () => ['m', 3]], [/\bsemestral(mente)?\b/, () => ['m', 6]],
      [/\b(anual(mente)?|todo ano|todos os anos|por ano)\b/, () => ['m', 12]], [/\b(mensal|mensalmente|conta fixa|despesa fixa|receita fixa|por mes)\b/, () => ['m', 1]]
    ];
    for (const [re, f] of REC) if ((m = resto.match(re))) { const [u, k] = f(m); rec = { u, n: k }; tira(trecho(m)); break; }
    if ((rec || !comecaPago) && (m = resto.match(/\b(?:por|durante) (\d{1,3}) (dias|semanas|mes|meses|anos?|vezes)\b/)) && (rec || /mes/.test(m[2]))) {
      rec = rec || { u: 'm', n: 1 };
      const k = +m[1], dias = { dias: 1, semanas: 7 }[m[2]], ms = /^mes/.test(m[2]) ? 1 : /^ano/.test(m[2]) ? 12 : 0;
      const t = m[2] === 'vezes' ? k : rec.u === 'm' ? k * (ms || dias / 30) / rec.n : k * (dias || ms * 30.4) / rec.n;
      rec.vezes = Math.max(1, Math.round(t)); tira(trecho(m));
    }
    if (rec && (m = resto.match(new RegExp('\\bate (?:o )?(?:fim (?:do |de )?|mes de )?(ano|' + MESES.join('|') + ')(?: de (\\d{4}))?\\b')))) {
      let Y = m[2] ? +m[2] : hoje.getFullYear(); const M = m[1] === 'ano' ? 11 : MESES.indexOf(m[1]);
      if (!m[2] && M < hoje.getMonth()) Y++;
      rec.ate = iso(new Date(Y, M + 1, 0)); tira(trecho(m));
    } else if (rec && (m = resto.match(/\bate (?:o )?/))) {
      const f = acharData(resto.slice(m.index + m[0].length), hoje, true);
      if (f && f.ini === 0) { rec.ate = f.data; tira({ ini: m.index, fim: m.index + m[0].length + f.fim }); }
    }
    let base = hoje;
    if (rec && (m = resto.match(new RegExp('\\b(?:a partir de|comecando em|desde) (' + MESES.join('|') + ')(?: de (\\d{4}))?\\b')))) {
      const M = MESES.indexOf(m[1]), Y = m[2] ? +m[2] : hoje.getFullYear() + (M < hoje.getMonth() ? 1 : 0);
      base = new Date(Y, M, 1); if (base < hoje) base = hoje; tira(trecho(m));
    }
    if (rec && fixa === null) fixa = -1;
    if (fixa > 31) fixa = -1;

    let parcelas = 1, porParcela = false;
    if ((m = resto.match(/\b(?:parcelad[oa] |dividid[oa] |parcelei )?(?:em )?(\d{1,3})\s?(?:x|vezes|parcelas)\b( de(?= (?:r\$ )?\d))?/))) {
      parcelas = Math.max(1, Math.min(120, +m[1])); porParcela = !!m[2]; tira(trecho(m));
    }
    let futuro = !!rec || agendar || /\b(vence|vencimento|vencendo|pagar|receber|devo)\b/.test(n);
    const dt = tira(acharData(resto, hoje, futuro));
    const pg = tira(acharPagamento(resto));
    // Valor em outra moeda nunca vira reais sozinho.
    const moeda = tira(trecho(resto.match(/(?:\b\d[\d.,]*\s*(?:dolar(?:es)?|euros?|pesos)\b(?: americanos?)?|(?:us\$|u\$|€)\s*\d[\d.,]*)/)));
    const vl = tira(acharValor(resto)), zero = !vl && tira(trecho(resto.match(/(?:r\$ ?)?\b0+(?:[.,]0+)?(?: ?(?:reais|real))?(?![\d.,])/)));
    let data = dt ? dt.data : iso(hoje);
    if (data > iso(hoje)) futuro = true;
    if (fixa === -1) fixa = dt ? deIso(dt.data).getDate() : hoje.getDate();
    if (fixa) {
      if (rec.u === 'm' && (rec.n === 1 || !dt)) {
        const de = dt && dt.data > iso(base) ? deIso(dt.data) : base;
        let q = diaNoMes(de.getFullYear(), de.getMonth(), fixa);
        if (q < de) q = diaNoMes(de.getFullYear(), de.getMonth() + 1, fixa);
        data = iso(q);
      } else {
        if (!dt) data = iso(base);
        if (semana !== null) { const x = deIso(data); data = iso(somaDia(x, (semana - x.getDay() + 7) % 7)); }
      }
      fixa = deIso(data).getDate() === fixa || rec.u === 'm' && rec.n === 1 ? fixa : deIso(data).getDate();
    }
    let categoria = null;
    if ((m = resto.match(/\bcategoria (?:de )?([a-z]+)/))) {
      categoria = nomeCategoria(t.slice(m.index, m.index + m[0].length).replace(/^\S+\s+(de )?/i, ''), tipo); tira(trecho(m));
    }
    const desc = apagaTrechos(t, marcas).split(/\u0001+/).map(limpar).filter(Boolean).join(' ');
    const valor = vl && !moeda ? (porParcela ? vl.valor * parcelas : vl.valor) : null;
    return {
      tipo, valor, data, pagamento: pg ? pg.pagamento : auto === 'Débito' ? 'Débito' : null, parcelas: fixa ? 1 : parcelas, fixa, rec,
      auto: !!auto && futuro, semData: agendar && !dt && !rec,
      ...(moeda ? { moeda: true } : {}),
      pago: !futuro, descricao: poup ? 'Poupança' : maiuscula(desc), categoria: poup ? 'Poupança' : categoria || acharCategoria(n, tipo) || 'Outros', categoriaDita: !!categoria || !!poup
    };
  }

  function nomeCategoria(s, tipo) {
    const limpo = limpar(s);
    const n = norm(limpo);
    return acharCategoria(n, tipo) || acharCategoria(n, tipo === 'receita' ? 'despesa' : 'receita') || maiuscula(limpo) || null;
  }

  // Nome da pessoa, falado ("Maria da Silva"), soletrado ("R A Y", "erre a ípsilon") ou com a grafia dita ("Taiane com ípsilon").
  const LETRAS = { be: 'b', ce: 'c', de: 'd', efe: 'f', ge: 'g', aga: 'h', jota: 'j', ka: 'k', ca: 'k', ele: 'l', eme: 'm', ene: 'n', pe: 'p', que: 'q', erre: 'r', esse: 's', te: 't', ve: 'v', dablio: 'w', dabliu: 'w', xis: 'x', ipsilon: 'y', ipsilom: 'y', ipisilon: 'y', epsilon: 'y', upsilon: 'y', ze: 'z' };
  const letra = w => w.length === 1 ? w : LETRAS[w];
  const LT = '([a-z]|' + Object.keys(LETRAS).join('|') + ')', AL = '(?:a |o )?(?:letra )?';
  const TROCA_LETRA = [
    // O terceiro valor diz que a letra é a última do nome: "termina com eme", "com m no final".
    [new RegExp('(?:^| )(?:e )?(?:(?:que )?(?:termina\\w*|acaba\\w*)|(?:o |no )?(?:final|fim)|(?:a )?ultima(?: letra)?)(?: e)?(?: com| em)? ' + AL + LT + '$'), m => [m[1], null, true]],
    [new RegExp('(?:^| )(?:(?:e )?com )?' + AL + LT + ' no (?:final|fim)$'), m => [m[1], null, true]],
    [new RegExp('(?:^| )(?:e )?(?:com )?' + AL + LT + ' (?:e )?nao (?:e )?' + AL + LT + '$'), m => [m[1], m[2]]],
    [new RegExp('(?:^| )(?:(?:e|se )?(?:escrit[oa]|escreve(?:-se)?) |e )?com ' + AL + LT + '(?: (?:no lugar|em vez|ao inves) d[eoa] ' + AL + LT + '| no (?:final|fim|meio))?$'), m => [m[1], m[2]]],
    [new RegExp('(?:^| )(?:(?:troc|mud|substitu)\\w* )' + AL + LT + ' (?:por|pel[oa]|para|pra) ' + AL + LT + '$'), m => [m[2], m[1]]],
    [new RegExp('(?:^| )(?:e )?' + AL + LT + ' (?:no lugar|em vez|ao inves) d[eoa] ' + AL + LT + '$'), m => [m[1], m[2]]]
  ];
  const PARECIDAS = { y: ['i'], i: ['y'], k: ['qu', 'c'], c: ['k'], w: ['v', 'u'], v: ['w'], z: ['s'], s: ['z'], n: ['m'], m: ['n'] };
  function trocarLetra(nome, nova, velha) {
    const n = [...nome].map(c => norm(c) || c).join('');
    for (const v of velha ? [velha] : PARECIDAS[nova] || []) {
      let i = n.lastIndexOf(v);
      if (v === 'i') { const x = n.search(/[aeou]i/); if (x >= 0) i = x + 1; } // "ai", "ei"...: é onde o Y costuma ficar
      if (i >= 0 && n.length === nome.length) return nome.slice(0, i) + (nome[i] === nome[i].toLowerCase() ? nova : nova.toUpperCase()) + nome.slice(i + v.length);
    }
    return null;
  }
  // atual: o nome a corrigir quando a pessoa diz só "com ípsilon". Devolve null se não der para entender.
  function lerNome(s, atual) {
    let x = String(s).replace(/[^\p{L}'\- ]/gu, ' ').replace(/\s+/g, ' ').trim();
    if (/^\p{L}(-\p{L})+$/u.test(x)) x = x.replace(/-/g, ' '); // "R-A-Y"
    // "eme de Maria", "n de navio": a palavra só serve para dizer qual é a letra.
    x = x.replace(/(^| )(\p{L}+) d[eoa] (\p{L}+)(?= |$)/gu, (t, a, l, w) => letra(norm(l)) && letra(norm(l)) === norm(w)[0] && w.length > 1 ? a + letra(norm(l)) : t);
    const n = norm(x);
    if (atual && (n.length === 1 || n.length > 2 && LETRAS[n])) { const g = trocarLetra(atual, letra(n)); if (g) return g; }
    if (n.length === x.length) for (const [re, f] of TROCA_LETRA) {
      const m = n.match(re); if (!m) continue;
      const base = x.slice(0, m.index).trim(), [nova, velha, fim] = f(m);
      const nome = base ? lerNome(base) : atual;
      if (nome && fim) {
        const l = letra(nova), u = norm(nome.slice(-1)); if (u === l) return nome;
        if ((PARECIDAS[l] || []).includes(u)) return nome.slice(0, -1) + l;
        if (/[mn]/.test(l) && /[aeiou]/.test(u)) return nome + l;
      }
      return nome ? trocarLetra(nome, letra(nova), velha && letra(velha)) : null;
    }
    const sol = norm(x).match(/^(?:e )?(?:se )?(?:soletr\w*|escreve(?:-se)?|escrit[oa])(?: assim)? /);
    if (sol) x = x.slice(sol[0].length);
    const ws = x.split(' ').filter(Boolean), ls = ws.map(w => letra(norm(w)) ? (w.length === 1 ? w : letra(norm(w))) : null);
    // O reconhecimento às vezes junta letras soletradas: "RA Y DEM".
    const junta = sol || ws.length > 1 && (ls.every(Boolean) && ws.some(w => w.length === 1) || ws.some(w => /^[B-DF-Z]$/.test(w)) && ws.every(w => w === w.toUpperCase()));
    const nome = junta ? ws.map((w, i) => ls[i] || w).join('') : ws.join(' ');
    return nome.toLowerCase().split(' ').map((w, i) => i && /^(de|da|do|das|dos|e)$/.test(w) ? w : maiuscula(w)).join(' ').slice(0, 40).trim() || null;
  }
  // Outras formas de escrever um nome que soa igual.
  function grafias(nome) {
    const r = [], junta = (b, ls) => { for (const l of ls) { const g = trocarLetra(b, l); if (g && g !== nome && !r.includes(g)) r.push(g); } };
    // No fim do nome, M e N soam iguais para o reconhecimento de voz: as duas escritas aparecem sempre.
    const fim = /[mn]$/i.test(nome) ? nome.slice(0, -1) + (/m$/i.test(nome) ? 'n' : 'm') : null;
    if (fim) { junta(nome, ['y']); r.push(fim); junta(fim, ['y']); }
    junta(nome, ['y', 'i', 'k', 'w', 'z', 's']); if (fim) junta(fim, ['i']);
    return r.slice(0, 4);
  }

  const alvoDe = s => {
    const t = numerizar(s), n = norm(t);
    if (/\bultim[oa]\b/.test(n)) return { ultimo: true };
    const v = acharValor(n);
    let x = apagaTrechos(t, [v]).split(/\u0001+/).map(z => limpar(z.replace(/\b(lançamento|lancamento|registro|item)\b/gi, ''))).filter(Boolean).join(' ');
    return { texto: norm(x), valor: v ? v.valor : null };
  };

  // O que a pessoa quer somar: "quanto gastei com mercado no Pix esta semana" -> mercado
  function termoDe(n) {
    const k = apagaTrechos(n, [acharPagamento(n)]).match(new RegExp('\\b(?:com|em|no|na|d[eoa])\\s+(?!(?:' + MESES.join('|') + '|' + SEMANA.join('|') + '|fim|final|mes|ano|semana|total|dias?|ultim[oa]s?|hoje|ontem|anteontem|media|que|cartao|\\d+)\\b)(?:o |a )?(?:minha |meu )?(?:contas? d[eoa] )?([a-z0-9]+)', 'd'));
    return k ? { termo: k[1], ini: k.indices[1][0], fim: k.indices[1][1] } : null;
  }
  // termo sem acento, para procurar, e como foi dito, para responder.
  const comTermo = (n, t) => { const k = termoDe(n); return k ? { termo: k.termo, termoDito: t.slice(k.ini, k.fim).toLowerCase() } : { termo: null }; };
  function periodo(n, hoje) {
    const Y = hoje.getFullYear(), M = hoje.getMonth(), m = n.match(new RegExp('\\b(' + MESES.join('|') + ')\\b'));
    const mes = (a, b, nome) => ({ de: iso(new Date(a, b, 1)), ate: iso(new Date(a, b + 1, 0)), nome, u: 'mes' });
    let k;
    if (/\bhoje\b/.test(n)) return { de: iso(hoje), ate: iso(hoje), nome: 'hoje' };
    if (/\banteontem\b/.test(n)) { const o = iso(somaDia(hoje, -2)); return { de: o, ate: o, nome: 'anteontem' }; }
    if ((k = n.match(/\bultim[oa]s (\d{1,3}) (dias|semanas|meses)\b/))) {
      const q = Math.max(1, +k[1]), de = k[2] === 'meses' ? somaMes(iso(hoje), -q) : iso(somaDia(hoje, 1 - q * (k[2] === 'dias' ? 1 : 7)));
      return { de, ate: iso(hoje), nome: k[2] === 'semanas' ? 'nas últimas ' + q + ' semanas' : 'nos últimos ' + q + ' ' + k[2] };
    }
    // "do dia 1 ao dia 15", "entre o dia 5 e o dia 10": sem mês dito, vale o último que já começou.
    if ((k = n.match(/\b(?:entre (?:os? )?|d[oe] |desde (?:o )?)?dias? (\d{1,2}) (?:a|ao|ate|ate o|e) (?:o )?(?:dia )?(\d{1,2})\b/)) && +k[1] <= +k[2] && +k[2] <= 31 && +k[1]) {
      const q = m ? MESES.indexOf(m[1]) - (MESES.indexOf(m[1]) > M ? 12 : 0) : M - (/\bmes passado\b/.test(n) || +k[1] > hoje.getDate() ? 1 : 0);
      return { de: iso(diaNoMes(Y, q, +k[1])), ate: iso(diaNoMes(Y, q, +k[2])), nome: 'do dia ' + k[1] + ' ao dia ' + k[2] + ' de ' + MESES[(q + 12) % 12].replace('marco', 'março') };
    }
    if ((k = n.match(/\bdia (\d{1,2})\b/))) { const d = acharData(n, hoje, false); if (d) return { de: d.data, ate: /\bdesde\b/.test(n) ? iso(hoje) : d.data, nome: (/\bdesde\b/.test(n) ? 'desde o' : 'no') + ' dia ' + d.data.slice(8).replace(/^0/, '') + ' de ' + MESES[+d.data.slice(5, 7) - 1].replace('marco', 'março') }; }
    const diaSem = s => somaDia(hoje, -((hoje.getDay() - SEMANA.indexOf(s) + 7) % 7)), SM = '(' + SEMANA.join('|') + ')(?:[- ]feira)?';
    if (/\b(fim|final) de semana\b/.test(n)) { const s = diaSem('sabado'), a = somaDia(s, /\b(passado|anterior)\b/.test(n) && [0, 6].includes(hoje.getDay()) ? -7 : 0); return { de: iso(a), ate: iso(somaDia(a, 1)), nome: 'no fim de semana do dia ' + a.getDate() }; }
    if ((k = n.match(new RegExp('\\bd[ea] ' + SM + ' (?:a|ate) (?:a |o )?' + SM + '\\b')))) {
      let a = diaSem(k[1]); if (/\bsemana passada\b/.test(n) && a >= somaDia(hoje, -((hoje.getDay() + 6) % 7))) a = somaDia(a, -7);
      return { de: iso(a), ate: iso(somaDia(a, (SEMANA.indexOf(k[2]) - SEMANA.indexOf(k[1]) + 7) % 7)), nome: 'de ' + k[1].replace('terca', 'terça').replace('sabado', 'sábado') + ' a ' + k[2].replace('terca', 'terça').replace('sabado', 'sábado') + ', a partir do dia ' + a.getDate() };
    }
    if (!/\bsemana\b/.test(n) && (k = n.match(new RegExp('\\b(?:na|no|nesta|neste|ultim[oa]) ' + SM + '\\b')))) { const a = diaSem(k[1]); return { de: iso(a), ate: iso(a), nome: (/^s[ae]b|^dom/.test(k[1]) ? 'no ' : 'na ') + k[1].replace('terca', 'terça').replace('sabado', 'sábado') + ', dia ' + a.getDate() }; }
    if (/\bontem\b/.test(n)) { const o = iso(somaDia(hoje, -1)); return { de: o, ate: o, nome: 'ontem' }; }
    if (/\bsemana\b/.test(n)) { const s = somaDia(hoje, -((hoje.getDay() + 6) % 7) - (/passada/.test(n) ? 7 : 0)); return { de: iso(s), ate: iso(somaDia(s, 6)), nome: /passada/.test(n) ? 'na semana passada' : 'nesta semana', u: 'semana' }; }
    if (/\bmes passado\b/.test(n)) return mes(Y, M - 1, 'no mês passado');
    if (/\bano\b/.test(n)) { const a = Y - (/\bano passado\b/.test(n) ? 1 : 0); return { de: a + '-01-01', ate: a + '-12-31', nome: a < Y ? 'no ano passado' : 'neste ano', u: 'ano' }; }
    if (m) { const i = MESES.indexOf(m[1]); return mes(i > M ? Y - 1 : Y, i, 'em ' + (i === 2 ? 'março' : m[1])); }
    return mes(Y, M, 'neste mês');
  }

  // Trecho daqui para a frente: "esta semana", "em janeiro", "mês que vem", "amanhã". Sem trecho dito, devolve {}.
  function periodoFuturo(n, hoje) {
    const Y = hoje.getFullYear(), M = hoje.getMonth(), h = iso(hoje), dom = somaDia(hoje, (7 - hoje.getDay()) % 7); let m;
    const r = (de, ate, nome) => ({ periodo: { de: iso(de) < h ? h : iso(de), ate: iso(ate), nome } });
    if (/\bhoje\b/.test(n)) return r(hoje, hoje, 'hoje');
    if (/\bdepois de amanha\b/.test(n)) return r(somaDia(hoje, 2), somaDia(hoje, 2), 'depois de amanhã');
    if (/\bamanha\b/.test(n)) return r(somaDia(hoje, 1), somaDia(hoje, 1), 'amanhã');
    if (/\b(semana que vem|proxima semana)\b/.test(n)) return r(somaDia(dom, 1), somaDia(dom, 7), 'na semana que vem');
    if (/\b(n?esta|n?essa) semana\b/.test(n)) return r(hoje, dom, 'até o fim desta semana');
    if (/\b(mes que vem|proximo mes)\b/.test(n)) return r(new Date(Y, M + 1, 1), new Date(Y, M + 2, 0), 'no mês que vem');
    if (/\b(n?este|n?esse) mes\b/.test(n)) return r(hoje, new Date(Y, M + 1, 0), 'até o fim deste mês');
    if ((m = n.match(new RegExp('\\b(?:em|de|para|pra) (' + MESES.join('|') + ')\\b')))) { const k = MESES.indexOf(m[1]), a = Y + (k < M ? 1 : 0); return r(new Date(a, k, 1), new Date(a, k + 1, 0), 'em ' + (k === 2 ? 'março' : m[1])); }
    return {};
  }
  // "quando vence a luz", "quanto é o aluguel", "qual o valor da conta de água"
  function perguntaConta(n) {
    const m = n.match(/^(?:quando (?:vence|vencem|vai vencer|cai|e|tenho que pagar|recebo|vou receber)|que dia (?:vence|cai|e)|quanto (?:e|custa|esta|vem)|qual (?:e )?(?:o )?(?:valor|vencimento|preco|dia) d[aeo]) (?:o |a |os |as )?(?:meu |minha )?(?:pagamento d[aeo] )?(.+)$/);
    if (!m || /\b(fatura|cartao|limite|saldo|meta|total|contas|gastos?|despesas?|receitas?|mes|semana|ano)\b/.test(m[1])) return null;
    const x = alvoDe(m[1]); return x.texto ? x : null;
  }

  function interpretar(texto, hoje) {
    hoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
    const t = numerizar(texto), n = norm(t).replace(/[.!?]+$/, '');
    let m;
    if (/^(apag|exclu|remov)\w* (o )?meu nome$/.test(n)) return { acao: 'nome', nome: null, apagar: true };
    if (/^qual (e )?(o )?meu nome$/.test(n)) return { acao: 'consulta', que: 'nome' };
    if ((m = norm(texto).match(/^(?:oi |ola )?(?:o )?(?:meu nome(?: e|:)?|eu me chamo|me chamo|(?:pode )?me cham(?:e|a|ar)(?: de)?|(?:mud|troc|corrig|alter)\w* (?:o )?meu nome (?:para|pra))\s+/)))
      return { acao: 'nome', falado: texto.slice(m[0].length).replace(/^é\s+/i, '') };
    if (!n) return { acao: 'nada' };
    if (/^(cancelar?|para|parar|nada|deixa|esquece)$/.test(n)) return { acao: 'nada' };
    if (/^nao (?:eu )?(?:gastei|paguei|comprei|recebi|ganhei|guardei|foi nada|quero(?: nada)?)\b/.test(n)) return { acao: 'negou' };
    if (/^(?:quero |posso |como )?(?:mud|troc|escolh|alter)\w* (?:a |de |essa |esta |sua )?voz\b|^(?:outra voz|vozes)$/.test(n)) return { acao: 'voz' };
    if (/\bsaldo\b(?!.*\b(?:quanto|qual|quando)\b)/.test(n) && !/^(quanto|qual|quando|limite)/.test(n) && (/^zer\w+ /.test(n) || /\bsaldo\b(?: inicial| atual)? (?:e|esta|ficou|deste mes e) (?:zero|zerado|(?:r\$ )?0(?: reais)?)$/.test(n))) return { acao: 'saldo', inicial: /\binicial\b/.test(n), valor: 0 };
    if (/^(desfaz|desfazer|desfaca|desfaz isso|voltar atras)\b/.test(n)) return { acao: 'desfazer' };
    if (/^(?:quero |preciso |pode )?(?:salvar?|salve|faz|fazer|faca|gerar?|gere|criar?|crie|guardar?|guarde)\b.*\b(?:backup|copia(?: de seguranca| d[oe]s? (?:meus )?dados)?)$|^(?:backup|copia de seguranca)$/.test(n)) return { acao: 'copia' };
    if (/^(quando|qual|ja fiz|tenho)\b.*\b(backup|copia de seguranca|ultima copia)\b/.test(n)) return { acao: 'consulta', que: 'copia' };
    if (/\b(restaurar?|importar?|recuperar?)\b.*\b(backup|copia)\b/.test(n)) return { acao: 'restaurar' };
    const interroga = /^(quanto|quanta|qual|quais|quando|que dia|o que)/.test(n);
    if (!interroga && /\b(cartao|fatura)\b/.test(n) && /\b(fech|venc)/.test(n) && /\d/.test(n) && !/\b(reais|real|gastei|paguei|comprei|conta|apag\w*)\b|r\$/.test(n)) {
      const x = diasCartao(texto); if (x.fecha || x.vence) return { acao: 'cartao', fecha: x.fecha, vence: x.vence };
    }
    if (/^(apaga|apague|apagar|exclui|exclua|excluir|remove|remova|remover|deleta|delete|deletar|cancela|cancele|cancelar)\b/.test(n)) {
      const resto = t.replace(/^\S+\s*/, ''), rn = norm(resto);
      if (/^(tudo|todos os dados|todos os lancamentos)$/.test(rn)) return { acao: 'apagarTudo' };
      if (/\bmeta\b/.test(rn)) return { acao: 'apagarMeta', alvo: rn, categoria: nomeCategoria(resto.replace(/\bmeta\b/i, ''), 'despesa') };
      if (/\b(limite|orcamento|meta)\b/.test(rn)) return { acao: 'apagarLimite', categoria: nomeCategoria(resto.replace(/\b(limite|orçamento|orcamento|meta)\b/i, ''), 'despesa') };
      if (/\b(fix[oa]|mensal|recorrente)\b/.test(rn)) return { acao: 'apagarFixa', alvo: alvoDe(resto.replace(/\b(recorrente)\b/i, '')) };
      return { acao: 'apagar', alvo: alvoDe(resto) };
    }
    if (/^(corrig|corrij|mud|alter|troc|troque|aument|diminu)\w* .*\bmeta\b/.test(n)) {
      const i = Math.max(n.lastIndexOf(' para '), n.lastIndexOf(' pra ')); if (i < 0) return { acao: 'corrigirMeta', alvo: n };
      const nv = n.slice(i).replace(/^ (para|pra) (o |a )?/, ''), alvo = n.slice(0, i);
      if (/\bnome\b/.test(alvo)) return { acao: 'corrigirMeta', alvo, nome: maiuscula(limpar(t.slice(n.length - nv.length))) };
      // "agosto" ou "15 de março" é só o prazo; "7 mil até dezembro" é valor e prazo.
      const so = acharPrazo('ate ' + nv, hoje); if (so && so.ini === 0 && so.fim === nv.length + 4) return { acao: 'corrigirMeta', alvo, prazo: so.data };
      const pz = acharPrazo(nv, hoje), v = acharValor(pz ? apagaTrechos(nv, [pz]) : nv);
      return { acao: 'corrigirMeta', alvo, valor: v && v.valor, prazo: pz && pz.data };
    }
    if (/^(corrig|corrij|mud[ae]|alter[ae]|troc|troque|edit)/.test(n)) {
      const i = Math.max(n.lastIndexOf(' para '), n.lastIndexOf(' pra '));
      if (i < 0) return { acao: 'corrigir', alvo: alvoDe(t.replace(/^\S+\s*/, '')), novo: '' };
      let esq = t.slice(0, i).replace(/^\S+\s*/, '');
      const c = norm(esq).match(/\b(valor|preco|categoria|data|vencimento|descricao|nome|pagamento|forma de pagamento)\b/);
      const campo = c && ({ preco: 'valor', vencimento: 'data', nome: 'descricao', 'forma de pagamento': 'pagamento' }[c[1]] || c[1]);
      if (c) esq = esq.slice(0, c.index) + ' ' + esq.slice(c.index + c[0].length);
      const ehFixa = /\b(fix[oa]|recorrente|mensal)\b/.test(norm(esq));
      if (ehFixa) esq = esq.replace(/\b(conta|receita|despesa)?\s*(fix[oa]|recorrente|mensal)\b/i, ' ');
      const alvo = alvoDe(esq);
      if (ehFixa) return { acao: 'corrigirFixa', alvo, novo: t.slice(i).replace(/^ (para|pra) /i, '') };
      return { acao: 'corrigir', campo, alvo: alvo.texto || alvo.valor || alvo.ultimo ? alvo : { ultimo: true }, novo: t.slice(i).replace(/^ (para|pra) /i, '') };
    }
    if (/^(adi[ae]|adiar|antecip|remarc|reagend)/.test(n) && (m = t.match(/ (para|pra) /i)))
      return { acao: 'corrigir', campo: 'data', aberta: true, adiar: /^adi/.test(n), alvo: alvoDe(t.slice(0, m.index).replace(/^\S+\s*/, '')), novo: t.slice(m.index + m[0].length) };
    if (/^(ajuda|comandos|o que (eu )?posso)/.test(n)) return { acao: 'tela', tela: 'ajuda' };
    if ((m = n.match(/^(?:abr\w*|ir para|mostr\w*|ver)\b.*\b(inicio|resumo|lancamentos|extrato|contas|agenda|calendario|metas?|comandos|ajuda)\b/)))
      return { acao: 'tela', tela: { inicio: 'inicio', meta: 'inicio', metas: 'inicio', resumo: 'inicio', lancamentos: 'lancamentos', extrato: 'lancamentos', contas: 'contas', agenda: 'contas', calendario: 'contas', comandos: 'ajuda', ajuda: 'ajuda' }[m[1]] };
    const verboInicial = /^(gastei|paguei|comprei|recebi|ganhei)\b/.test(n);
    // "gastei mais que no mês passado?", "comparar com outubro"
    if (/^compar/.test(n) && !acharValor(n) || (!acharValor(n) || /\d(?: reais)? a (?:mais|menos) (?:do )?que\b/.test(n)) && ( /\bgast\w*\b.*\b(mais|menos)\b.*\bque\b/.test(n) && new RegExp('\\b(passad[oa]|anterior|' + MESES.join('|') + ')\\b').test(n))) {
      const i = n.search(/\b(do )?que\b/), com = periodo((i > 0 ? n.slice(i) : n).replace(/\banterior\b/, 'passado'), hoje);
      return { acao: 'consulta', que: 'comparar', periodo: com.ate < iso(hoje) && com.u ? com : periodo('mes passado', hoje), ...(/^compar/.test(n) ? { termo: null } : comTermo(i > 0 ? n.slice(0, i) : n, t)) };
    }
    if (!acharValor(n) && /^(?:eu )?(?:ja )?(?:gastei|estou gastando|to gastando)\b/.test(n)) {
      if (/\bque (?:eu )?(?:recebi|ganhei|entrou)\b/.test(n)) return { acao: 'consulta', que: 'resumo', periodo: periodo(n, hoje) };
      if (/\b(muito|demais|pouco)(?: (?:n?esse|n?este|no) mes)?$/.test(n)) return { acao: 'consulta', que: 'comparar', periodo: periodo('mes passado', hoje), termo: null };
    }
    const pergunta = /^(quanto|quanta|quando|que dia|(?:onde|em que|com (?:o )?que|no que)\b.*\bgast|(?:o |a |os |as )?(?:meus? |minhas? )?maior(?:es)? (?:gasto|despesa|compra)|qual|quais|como (?:foi|foram|esta|estao|vai|vao|anda|andam)|em quanto tempo|me (diga|fala|mostra)|mostr|resumo|total|saldo$|meu saldo$|o que|tem conta)/.test(n);
    if (/^quando\b.*\b(fatura|cartao)\b/.test(n)) return { acao: 'consulta', que: 'fatura' };
    if (/\b(atalho|botao|microfone)\b.*\btela inicial\b/.test(n)) return { acao: 'atalho' };
    const quer = n.match(/^(?:eu )?(?:quero|preciso) (economizar|guardar|juntar|poupar)\b/);
    if (quer) {
      const l = lancamento(texto.replace(/^\s*(?:eu\s+)?(?:quero|preciso)\s+\S+/i, 'guardar'), hoje);
      if (l.rec) return /\b(todo|toda|dia)\b/.test(n) ? { acao: 'lancar', lanc: l } : { acao: 'metaDia' };
      return { acao: 'meta', ...lerMeta(texto, hoje) };
    }
    if (!pergunta && /^(?:(?:criar|crie|cria|definir|fazer|nova|minha|colocar) )*(?:uma |a )?(?:nova )?meta\b/.test(n) && !/\b(gast\w*|limite|por mes|mensal)\b/.test(n)) return { acao: 'meta', ...lerMeta(texto, hoje) };
    if (pergunta) {
      const p = periodo(n, hoje);
      if (/\b(posso|da (?:pra|para)|consigo)\b.*\bgast/.test(n)) return { acao: 'consulta', que: 'podeGastar' };
      const cat = /^(onde|em que|com (?:o )?que|no que)\b|\b(qual|quais)\b.*\bcategorias?\b/.test(n);
      if (/\bgast|\bdespesa|\bcompra/.test(n) && (cat || /\bmaior(es)?\b|\bmais (car[oa]s?|alt[oa]s?)\b/.test(n))) return { acao: 'consulta', que: 'maior', cat, varios: /\b(maiores|quais|car[oa]s|alt[oa]s)\b/.test(n), periodo: p, ...(cat ? { termo: null } : comTermo(n, t)), pagamento: (acharPagamento(n) || {}).pagamento };
      if (/\bmetas?\b/.test(n)) return { acao: 'consulta', que: 'metas', texto: n };
      if (/\bparcelas?\b/.test(n)) return { acao: 'consulta', que: 'parcelas' };
      if (/\bfaturas?\b/.test(n) || /\bcartao\b/.test(n) && !/\bdebito\b|\b(gastei|comprei|paguei)\b/.test(n)) return { acao: 'consulta', que: 'fatura' };
      if (POUP.test(n) || /\bguardad[oa]\b/.test(n)) return { acao: 'consulta', que: 'guardado' };
      if (/\b(previst[oa]|previsao|projetad[oa]|vou ter|vai (?:sobrar|ficar))\b/.test(n) || /\bsaldo\b.*\b(fim|final) (do|de)\b/.test(n)) {
        let ate = acharData(n, hoje, true), k = n.match(new RegExp('\\b(' + MESES.join('|') + ')\\b'));
        if (ate && !/\b(mes que vem|proximo mes)\b/.test(n)) ate = ate.data;
        else { const M = k ? MESES.indexOf(k[1]) : hoje.getMonth() + (ate ? 1 : 0); ate = iso(new Date(hoje.getFullYear() + (k && M < hoje.getMonth() ? 1 : 0), M + 1, 0)); }
        return { acao: 'consulta', que: 'previsto', ate };
      }
      if (/\b(receber|recebimentos)\b/.test(n)) return { acao: 'consulta', que: 'aReceber' };
      if (/\b(agendad[oa]s?|agenda|programad[oa]s?|proximos? pagamentos?)\b/.test(n)) return { acao: 'consulta', que: 'contas' };
      if (/\balertas?\b/.test(n)) return { acao: 'consulta', que: 'alertas' };
      if (/\b(percentual|percentagem|porcentagem|por (cento|100)|proporcao|comprometi)\b/.test(n)) return { acao: 'consulta', que: 'percentual' };
      if (/\bsaldo inicial\b/.test(n)) return { acao: 'consulta', que: 'inicial' };
      if (/\bsaldo\b|\btenho\b(?!.*pagar)/.test(n)) return { acao: 'consulta', que: 'saldo' };
      if (/^quanto (?:eu )?(?:ainda )?vou gastar\b/.test(n) && p.u === 'mes' && p.de.slice(0, 7) === iso(hoje).slice(0, 7)) return { acao: 'consulta', que: 'vouGastar' };
      const conta = perguntaConta(n); if (conta) return { acao: 'consulta', que: 'conta', alvo: conta };
      if (/\b(pagar|vence|vencem|vencendo|devo|contas|atrasad|vou gastar)/.test(n)) return { acao: 'consulta', que: 'contas', ...periodoFuturo(n, hoje) };
      if (/\b(limite|orcamento|sobra|falta)\b/.test(n)) return { acao: 'consulta', que: 'limite', categoria: acharCategoria(n, 'despesa') };
      if (/\b(recebi|ganhei|entrou|receitas?)\b/.test(n)) return { acao: 'consulta', que: 'receita', periodo: p, pagamento: (acharPagamento(n) || {}).pagamento, ...comTermo(n, t) };
      if (/\b(gast|pague|despesa|comprei)/.test(n)) {
        return { acao: 'consulta', que: 'despesa', periodo: p, pagamento: (acharPagamento(n) || {}).pagamento, ...comTermo(n, t) };
      }
      return { acao: 'consulta', que: 'resumo', periodo: p };
    }
    const v = acharValor(n);
    if (v && POUP.test(n) && /\b(tenho|saldo)\b/.test(n)) return { acao: 'guardado', valor: v.valor };
    if (!poupanca(n) && /^(?:ja )?(saquei|(?:fiz|fazer) (?:um )?saque|saque|(?:tirei|retirei|peguei)\b.*\b(?:caixa|banco|conta)\b)/.test(n)) return { acao: 'saque' };
    if (!verboInicial && !poupanca(n) && /\b(limite|orcamento|meta)\b/.test(n)) {
      const c = apagaTrechos(t, [v]).split(/\u0001+/).join(' ').replace(/\b(definir|defina|colocar|criar|limite|orçamento|orcamento|meta|gastar|gastos|mês|mes|por)\b/gi, ' ');
      return { acao: 'limite', valor: v && v.valor, categoria: nomeCategoria(c, 'despesa') };
    }
    if (!verboInicial && v && /\bsaldo\b|\btenho\b.*\b(na conta|no banco)\b/.test(n)) return { acao: 'saldo', inicial: /\binicial\b/.test(n), valor: v.valor * (/\b(menos|negativo)\b/.test(n) ? -1 : 1) };
    if (!/^(marcar?|marque) (um |o )?(pagamento|recebimento)\b/.test(n) && (m = n.match(/^(?:marcar?|marque|dar? baixa (?:n[ao]|em)?|de baixa (?:n[ao]|em)?)\s*(.*?)(?:\s+como (?:pag[ao]|recebid[ao]))?$/)))
      return { acao: 'pagar', alvo: alvoDe(m[1]), lanc: null };
    const l = lancamento(texto, hoje);
    const metade = /\bmetade\b/.test(n), parte = metade || /\b(parte|pedaco|parcial)\b/.test(n);
    if (/^(ja )?paguei\b/.test(n) && !l.rec && (/^(ja )?paguei (?:(?:a|minha|toda a) )?(?:metade d[ao] |parte d[ao] )?(?:fatura|o cartao|meu cartao|cartao$)/.test(n) || /\d(?: reais| real)? d[ao] (?:minha |meu )?(?:fatura|cartao)\b/.test(n)) && !/\bfatura d[aeo] (?!cartao|credito|\d|r\$)/.test(n))
      return { acao: 'pagarFatura', valor: l.valor, metade, data: l.data > iso(hoje) ? iso(hoje) : l.data };
    if (/^(ja )?(paguei|recebi)\b/.test(n) && !l.rec && l.parcelas === 1) {
      const alvo = { texto: norm(l.descricao).replace(/\b(metade|parte|pedaco|parcial|conta|(?:(?:primeira|segunda|terceira|quarta|quinta|sexta|proxima|ultima|\d+a?) )?(?:parcela|prestacao)(?: d[aeo])?)\b/g, ' ').replace(/\s+/g, ' ').trim(), valor: null };
      // "100 reais DA luz" é uma parte da conta; "a luz COM 100 reais" e "100 DE luz" são o valor da conta.
      return { acao: 'pagar', alvo, lanc: l, metade, parte: parte || /^(ja )?(paguei|recebi) (?:so |apenas )?(?:r\$ )?\d[\d.,]*(?: reais| real)?(?: e \d{2}(?: centavos)?)? d[ao]s? /.test(n) };
    }
    const soNome = !l.valor && !l.semData && !l.moeda && !poupanca(n) && !/^(agend|program)/.test(n) && !V_DESP.test(n) && !V_REC.test(n);
    if (soNome || POUP.test(n) && !poupanca(n) && !V_DESP.test(n) && !V_REC.test(n)) return { acao: 'desconhecido' };
    return { acao: 'lancar', lanc: l };
  }

  const API = { norm, numerizar, acharData, acharValor, acharPagamento, acharCategoria, nomeCategoria, interpretar, separar, lerMeta, acharPrazo, poupanca, POUP, diasCartao, lerNome, grafias, limpar, maiuscula, iso, deIso, somaMes, somaDia, diaNoMes, MESES };
  if (typeof module !== 'undefined') module.exports = API; else raiz.Interprete = API;
})(this);
