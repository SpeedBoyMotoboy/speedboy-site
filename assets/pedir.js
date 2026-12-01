// ── PEDIDO PELO SITE (/pedir/), POR ETAPAS (30/11/2026) ──
// 1 Demanda (texto curto + cartões de serviço) · 2 Coleta · 3 Entrega · 4 Detalhes · 5 Seus dados e confirmar.
// Endereço pelo CEP (ViaCEP preenche rua, bairro e cidade); o cliente só põe número, complemento e referência.
// Contato de quem entrega e de quem recebe é opcional. NF: só o CNPJ (BrasilAPI mostra o nome da empresa).
// Sem preço no site (decisão do Luan, 30/11): ao enviar, o pedido entra no Speed (SISTEMA_URL, em main.js) e o
// cliente segue para o WhatsApp da empresa (WHATS_PEDIDOS). Lá o robô confirma e manda o link com valor e Pix.
(function () {
  const form = document.getElementById('pedido');
  if (!form) return;
  const API = (typeof SISTEMA_URL !== 'undefined' && SISTEMA_URL) || '';
  const WHATS = (typeof WHATS_PEDIDOS !== 'undefined' && WHATS_PEDIDOS) || '5527999165959';
  const $ = (id) => document.getElementById(id);
  const erro = $('erro');
  const detalhes = $('detalhes');
  const urgente = $('urgente');
  const horaTipo = $('hora-tipo');
  const aceite = $('aceite');
  const linkWhats = (texto) => `https://wa.me/${WHATS}?text=${encodeURIComponent(texto)}`;
  const el = (tag, props = {}, ...filhos) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k in e) e[k] = v; else e.setAttribute(k, v);
    }
    filhos.flat().filter(Boolean).forEach((f) => e.append(f));
    return e;
  };
  const val = (x) => ($(x)?.value || '').trim();

  const indisponivel = (motivo) => {
    form.innerHTML = '';
    const a = el('a', { href: linkWhats('Olá Luan, preciso de um motoboy agora.'), target: '_blank', rel: 'noopener noreferrer', text: 'WhatsApp (27) 99916-5959' });
    form.append(el('p', { class: 'pedido-aviso' }, motivo + ' Fale com a gente pelo ', a, '.'));
  };

  async function chamar(metodo, caminho, corpo) {
    const r = await fetch(API + caminho, {
      method: metodo,
      headers: corpo ? { 'Content-Type': 'application/json' } : undefined,
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const dados = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(dados.mensagem || 'Não foi possível enviar agora.'); e.dados = dados; throw e; }
    return dados;
  }

  // ── Serviços: cartões com figurinha, cada um bem separado ──
  const FIGURAS = [
    [/document|encomenda/i, '📄'], [/notifica/i, '⚖️'], [/e-commerce|loja virtual/i, '🛍️'], [/urgente para empresa/i, '⚡'],
    [/galp|\bcd\b/i, '🏭'], [/aeroporto|rodovi/i, '✈️'], [/cart[oó]rio|protocolo/i, '🏛️'], [/área externa/i, '📸'],
    [/área interna/i, '🏠'], [/correios.*c[oó]digo/i, '📮'], [/correios/i, '✍️'], [/ida e volta/i, '🔁'], [/compra/i, '🛒'],
    [/xerox|impress/i, '🖨️'], [/^coleta$/i, '📦'], [/outro/i, '💬'],
  ];
  const figura = (nome) => (FIGURAS.find(([re]) => re.test(nome)) || [null, '🛵'])[1];
  // Palavras do texto do cliente que apontam um serviço (só sugere; quem escolhe é ele).
  const PISTAS = [
    [/galp[aã]o|doca|\bcd\b|eurolog|civit|tims/i, /galp/i], [/aeroporto|rodovi[aá]ria|latam|azul cargo|[aá]guia branca/i, /aeroporto/i],
    [/cart[oó]rio|firma|protocol|certid/i, /cart[oó]rio/i], [/correio|postar|postagem|sedex|etiqueta/i, /correios.*c[oó]digo/i],
    [/notifica/i, /notifica/i], [/foto|vistoria|fachada/i, /área externa/i], [/comprar|compra |farm[aá]cia|mercado (?!livre)/i, /compra/i],
    [/ida e volta|e voltar|e trazer|buscar de volta/i, /ida e volta/i], [/xerox|imprimir|impress/i, /xerox/i],
    [/mercado livre|shopee|loja virtual|e-?commerce/i, /e-commerce/i], [/document|envelope|contrato|papel|chave/i, /document/i],
    [/caixa|pacote|encomenda|entregar|levar/i, /document|encomenda/i],
  ];

  let servicos = [];
  let servicoId = '';
  const sv = () => servicos.find((s) => String(s.id) === String(servicoId)) || null;
  const nomeServico = () => sv()?.nome || '';
  const ehCorreios = () => /correios/i.test(nomeServico());
  // Serviço feito num lugar só (Correios: a agência é a mais próxima; vistoria: só o local).
  const soLocal = () => /correios|vistoria/i.test(nomeServico());
  const umEndereco = () => soLocal() || Boolean($('mesmo-local')?.checked);
  const ehOutros = () => /^outros?$/i.test(nomeServico());

  // Correios e vistoria viram um cartão só; dentro, o cliente escolhe a opção (Luan, 01/12: economiza espaço).
  const GRUPOS = [
    { chave: 'correios', re: /^correios/i, nome: 'Correios — postagem', emoji: '📮', pergunta: 'Você já tem o código de postagem?',
      opcao: (s) => (/c[oó]digo/i.test(s.nome) ? 'Sim, já tenho o código' : 'Não, o motoboy preenche os dados') },
    { chave: 'vistoria', re: /^vistoria/i, nome: 'Vistoria com fotos', emoji: '📸', pergunta: 'Onde são as fotos?',
      opcao: (s) => (/interna/i.test(s.nome) ? 'Área interna (dentro do imóvel)' : 'Área externa (fachada, rua)') },
  ];
  const grupoDe = (s) => GRUPOS.find((g) => g.re.test(s?.nome || ''));
  function montarServicos() {
    const grade = $('servicos');
    grade.innerHTML = '';
    const feitos = new Set();
    for (const s of servicos) {
      const g = grupoDe(s);
      if (g && feitos.has(g.chave)) continue;
      if (g) feitos.add(g.chave);
      const ids = g ? servicos.filter((x) => g.re.test(x.nome)).map((x) => String(x.id)) : [String(s.id)];
      const b = el('button', { type: 'button', class: 'servico-card', role: 'radio', 'aria-checked': 'false', 'data-id': ids[0], 'data-ids': ids.join(',') },
        el('span', { class: 'emoji', 'aria-hidden': 'true', text: g ? g.emoji : figura(s.nome) }),
        el('span', { class: 'nome', text: g ? g.nome : s.nome }));
      b.addEventListener('click', () => (g ? abrirGrupo(g, ids) : escolher(String(s.id))));
      grade.append(b);
    }
  }
  // Cartão de grupo: mostra as 2 opções logo abaixo da grade.
  function abrirGrupo(g, ids) {
    const caixa = $('grupo-opcoes');
    caixa.innerHTML = '';
    caixa.hidden = false;
    caixa.append(el('p', { class: 'servicos-titulo', text: g.pergunta }),
      el('div', { class: 'grupo-botoes' }, ids.map((id) => {
        const s = servicos.find((x) => String(x.id) === id);
        const b = el('button', { type: 'button', class: 'servico-card opcao', role: 'radio', 'aria-checked': String(servicoId === id), 'data-op': id },
          el('span', { class: 'nome', text: g.opcao(s) }));
        b.addEventListener('click', () => escolher(id));
        return b;
      })));
    $('servicos').querySelectorAll('.servico-card').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.ids === ids.join(','))));
    caixa.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function escolher(id) {
    servicoId = id;
    const g = grupoDe(sv());
    if (!g) { $('grupo-opcoes').hidden = true; $('grupo-opcoes').innerHTML = ''; }
    $('grupo-opcoes').querySelectorAll('[data-op]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.op === id)));
    $('servicos').querySelectorAll('.servico-card').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.ids.split(',').includes(id))));
    $('servicos').classList.remove('campo-erro');
    $('sugestao').hidden = true;
    erro.textContent = '';
    montarCampos();
    montarEtapas();
  }
  detalhes.addEventListener('input', () => {
    const t = detalhes.value;
    const pista = PISTAS.find(([re]) => re.test(t));
    const alvo = pista ? servicos.find((s) => pista[1].test(s.nome)) : null;
    $('servicos').querySelectorAll('.servico-card').forEach((b) => b.classList.toggle('sugerido', Boolean(alvo) && b.dataset.ids.split(',').includes(String(alvo.id))));
    const dica = $('sugestao');
    dica.hidden = !alvo || String(alvo.id) === servicoId;
    if (alvo) {
      dica.innerHTML = '';
      const g = grupoDe(alvo);
      const usar = el('button', { type: 'button', class: 'link-botao', text: g ? `${g.emoji} ${g.nome}` : `${figura(alvo.nome)} ${alvo.nome}` });
      usar.addEventListener('click', () => {
        if (g) abrirGrupo(g, servicos.filter((x) => g.re.test(x.nome)).map((x) => String(x.id)));
        else escolher(String(alvo.id));
        $('sugestao').hidden = true;
      });
      dica.append('Parece ser: ', usar, ' (toque para escolher)');
    }
  });

  // ── Endereço pelo CEP ──
  const ufs = {};
  function montarEndereco(bloco) {
    const p = bloco.dataset.ponto; // col | ent
    const id = (x) => `${p}-${x}`;
    const coleta = p === 'col';
    const campo = (nome, rotulo, props = {}, dica) => el('div', {},
      el('label', { htmlFor: id(nome), text: rotulo }), el('input', { id: id(nome), maxLength: 120, ...props }), dica ? el('small', { class: 'pedido-dica', text: dica }) : null);
    bloco.append(...[
      !coleta ? el('label', { class: 'pedido-check', htmlFor: 'mesmo-local' }, el('input', { type: 'checkbox', id: 'mesmo-local' }), ' É no mesmo endereço da coleta') : null,
      el('div', { class: 'endereco-campos', id: id('campos') },
        el('div', { class: 'endereco-linha' },
          campo('cep', 'CEP', { inputMode: 'numeric', maxLength: 9, placeholder: '00000-000', autocomplete: 'postal-code' }),
          campo('numero', 'Número', { maxLength: 12, placeholder: 'Ex.: 325 ou S/N' })),
        el('small', { class: 'cep-status', id: id('cep-status'), text: 'Digite o CEP: a rua, o bairro e a cidade aparecem sozinhos.' }),
        campo('rua', 'Rua', { maxLength: 120, autocomplete: 'address-line1' }),
        el('div', { class: 'endereco-linha' }, campo('bairro', 'Bairro'), campo('cidade', 'Cidade', { placeholder: 'Ex.: Vila Velha' })),
        campo('compl', 'Complemento', { maxLength: 80, placeholder: 'Apto, bloco, sala, loja (opcional)' }),
        campo('ref', 'Ponto de referência', { maxLength: 120, placeholder: 'Ex.: portão azul, ao lado da padaria (opcional)' })),
      campo('contato', coleta ? 'Com quem falar na coleta' : 'Quem recebe', { maxLength: 80, placeholder: 'Nome e telefone (opcional)' },
        coleta ? 'Se for loja ou ponto de coleta, pode deixar em branco.' : 'Se for loja ou ponto do Mercado Livre, pode deixar em branco.'),
      !coleta ? campo('obs', 'Instrução na entrega', { maxLength: 200, placeholder: 'Ex.: deixar na portaria (opcional)' }) : null].filter(Boolean));
    const cep = $(id('cep'));
    const status = $(id('cep-status'));
    let ultimo = '';
    cep.addEventListener('input', async () => {
      const d = cep.value.replace(/\D/g, '').slice(0, 8);
      cep.value = d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
      if (d.length !== 8 || d === ultimo) return;
      ultimo = d;
      status.textContent = 'Buscando o CEP…';
      try {
        const r = await fetch(`https://viacep.com.br/ws/${d}/json/`).then((x) => x.json());
        if (r.erro) { status.textContent = 'CEP não encontrado. Confira ou preencha a rua, o bairro e a cidade.'; return; }
        if (r.logradouro) $(id('rua')).value = r.logradouro;
        if (r.bairro) $(id('bairro')).value = r.bairro;
        $(id('cidade')).value = r.localidade || '';
        ufs[p] = r.uf || 'ES';
        status.textContent = r.logradouro ? '✓ Endereço encontrado. Agora o número.' : 'CEP da cidade inteira: escreva a rua e o bairro.';
        (r.logradouro ? $(id('numero')) : $(id('rua'))).focus();
      } catch (e) {
        status.textContent = 'Não consegui buscar o CEP agora. Preencha a rua, o bairro e a cidade.';
      }
    });
  }
  function lerEndereco(p) {
    const numero = val(`${p}-numero`) || 'S/N';
    const cep = val(`${p}-cep`);
    const bairro = val(`${p}-bairro`);
    const endereco = `${val(`${p}-rua`)}, ${numero}${bairro ? ` - ${bairro}` : ''}, ${val(`${p}-cidade`)} - ${ufs[p] || 'ES'}${cep ? `, ${cep}` : ''}`;
    return { endereco, compl: val(`${p}-compl`), ref: val(`${p}-ref`), contato: val(`${p}-contato`), obs: val(`${p}-obs`) };
  }
  function conferirEndereco(p) {
    for (const [x, msg] of [['rua', 'Escreva a rua (ou digite o CEP).'], ['numero', 'Falta o número. Sem número? Escreva S/N.'], ['cidade', 'Escreva a cidade.']]) {
      if (!val(`${p}-${x}`)) return apontar($(`${p}-${x}`), msg);
    }
    return true;
  }

  // ── Campos do serviço (galpão, aeroporto…). Contato e referência vêm das etapas de endereço. ──
  const DE_ENDERECO = { recebe: 'ent-contato', quem_entrega: 'col-contato', referencia: 'ent-ref' };
  const deEndereco = (cpId) => {
    const alvo = DE_ENDERECO[cpId];
    // Serviço num lugar só: referência e contato são do próprio local (etapa da coleta).
    return alvo && umEndereco() && alvo === 'ent-ref' ? 'col-ref' : alvo;
  };
  const respostas = {};
  const camposDoServico = () => sv()?.campos || [];
  function montarCampos() {
    const lista = camposDoServico().filter((cp) => !DE_ENDERECO[cp.id]);
    const bloco = $('bloco-campos');
    bloco.innerHTML = '';
    bloco.hidden = lista.length === 0;
    if (lista.length) bloco.append(el('div', { class: 'pedido-campos-titulo', text: 'O motoboy precisa saber:' }));
    for (const cp of lista) {
      const id = 'cp-' + cp.id;
      const label = el('label', { htmlFor: id, text: cp.rotulo }, !cp.obrig ? el('span', { class: 'opcional', text: ' (opcional)' }) : null);
      let campo;
      if (cp.tipo === 'opcoes') {
        campo = el('select', { id }, el('option', { value: '', text: 'Escolha…' }), (cp.opcoes || []).map(([v, rot]) => el('option', { value: v, text: rot })));
      } else {
        campo = el('input', { id, maxLength: 300 });
        if (cp.tipo === 'numero') { campo.type = 'number'; campo.min = '1'; campo.max = '50'; campo.inputMode = 'numeric'; }
      }
      campo.value = respostas[cp.id] || '';
      campo.addEventListener(cp.tipo === 'opcoes' ? 'change' : 'input', () => { respostas[cp.id] = campo.value.trim(); campo.classList.remove('campo-erro'); });
      bloco.append(...[label, campo, cp.ajuda ? el('small', { class: 'pedido-dica', text: cp.ajuda }) : null].filter(Boolean));
    }
  }
  function respostasFinais() {
    const r = {};
    for (const cp of camposDoServico()) {
      const v = deEndereco(cp.id) ? val(deEndereco(cp.id)) : (respostas[cp.id] || '');
      if (v) r[cp.id] = v;
    }
    return r;
  }

  // ── Etapas ──
  let etapas = [];
  let atual = 0;
  function montarEtapas() {
    etapas = ['demanda', 'coleta', ...(soLocal() ? [] : ['entrega']), 'detalhes', 'confirmar'];
    $('titulo-coleta').textContent = ehCorreios() ? 'Onde buscamos a encomenda?' : soLocal() ? 'Endereço do serviço' : 'Onde buscamos?';
    const mesmo = Boolean($('mesmo-local')?.checked);
    // Mesmo local: some o endereço da entrega, ficam só quem recebe e a instrução.
    if ($('ent-campos')) $('ent-campos').hidden = mesmo;
    if (atual >= etapas.length) atual = etapas.length - 1;
    mostrar();
  }
  function mostrar() {
    const nome = etapas[atual];
    form.querySelectorAll('.etapa').forEach((s) => { s.hidden = s.dataset.etapa !== nome; });
    $('etapa-conta').textContent = `Etapa ${atual + 1} de ${etapas.length}`;
    $('etapa-barra').style.width = `${((atual + 1) / etapas.length) * 100}%`;
    $('voltar').hidden = atual === 0;
    const ultima = nome === 'confirmar';
    $('seguir').hidden = ultima;
    $('enviar').hidden = !ultima;
    erro.textContent = '';
    if (ultima) prepararConfirmacao();
  }
  function conferirEtapa() {
    form.querySelectorAll('.campo-erro').forEach((c) => c.classList.remove('campo-erro'));
    const nome = etapas[atual];
    if (nome === 'demanda') {
      if (detalhes.value.trim().length < 3) return apontar(detalhes, 'Conte em poucas palavras o que você precisa.');
      if (!servicoId) return apontar($('servicos'), 'Escolha o tipo de serviço.');
      if (ehOutros() && detalhes.value.trim().length < 20) return apontar(detalhes, 'Em "Outros", conte um pouco mais (o que fazer, onde, horário).');
    }
    if (nome === 'coleta') return conferirEndereco('col');
    if (nome === 'entrega' && !$('mesmo-local').checked) return conferirEndereco('ent');
    if (nome === 'detalhes') {
      const ht = horaTipo.value;
      if (['ate', 'apartir'].includes(ht) && !$('hora').value) return apontar($('hora'), 'Informe o horário.');
      if (ht === 'agendar' && !$('hora-dia').value) return apontar($('hora-dia'), 'Escolha o dia e a hora.');
      const falta = camposDoServico().find((cp) => cp.obrig && !DE_ENDERECO[cp.id] && !(respostas[cp.id] || '').trim());
      if (falta) return apontar($('cp-' + falta.id), `Preencha: ${falta.rotulo}.`);
      // Campo obrigatório que vem do endereço (ex.: ponto de referência): volta até ele.
      const deEnd = camposDoServico().find((cp) => cp.obrig && deEndereco(cp.id) && !val(deEndereco(cp.id)));
      if (deEnd) return voltarAoEndereco(deEndereco(deEnd.id), null);
    }
    return true;
  }
  function voltarAoEndereco(campoId, texto) {
    irPara(campoId.startsWith('col') ? 'coleta' : 'entrega');
    const c = $(campoId);
    return apontar(c, texto || `Para este serviço, preencha: ${c.labels?.[0]?.textContent || 'este campo'}.`);
  }
  function irPara(nome) { const i = etapas.indexOf(nome); if (i >= 0) { atual = i; mostrar(); } }
  $('seguir').addEventListener('click', () => {
    if (conferirEtapa() !== true) return;
    atual = Math.min(atual + 1, etapas.length - 1);
    mostrar();
    window.scrollTo({ top: form.getBoundingClientRect().top + window.scrollY - 90, behavior: 'smooth' });
  });
  $('voltar').addEventListener('click', () => { atual = Math.max(0, atual - 1); mostrar(); });

  // Erro sempre leva o cliente até o campo certo.
  function apontar(campo, texto) {
    erro.textContent = texto;
    if (campo) {
      campo.classList.add('campo-erro');
      campo.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (campo.focus) campo.focus({ preventScroll: true });
    }
    return false;
  }

  // ── Horário ──
  function ajustarHora() {
    $('hora').hidden = !['ate', 'apartir'].includes(horaTipo.value);
    $('hora-dia').hidden = horaTipo.value !== 'agendar';
  }
  horaTipo.addEventListener('change', ajustarHora);

  // ── Urgente ──
  let acr = {};
  function marcarUrgente() {
    const urg = urgente.checked;
    // Aviso do acréscimo (Luan, 01/12): o cliente fica ciente antes de ligar.
    const extra = acr.urgente_pct ? ` Acréscimo de ${acr.urgente_pct}% no valor total${acr.urgente_min ? ` (mínimo R$ ${acr.urgente_min})` : ''}.` : '';
    $('urgente-dica').textContent = urg
      ? `Ligado: motoboy em até 30 minutos para buscar.${extra}`
      : `Desligado: entrega normal, na rota. Ligado: motoboy em até 30 min, +${acr.urgente_pct || 30}% no valor${acr.urgente_min ? ` (mín. R$ ${acr.urgente_min})` : ''}.`;
    urgente.closest('.pedido-urgente').classList.toggle('ligado', urg);
  }
  urgente.addEventListener('change', marcarUrgente);
  if (/[?&]urgente=(1|sim|true)\b/i.test(location.search)) urgente.checked = true;

  function aplicarAcrescimos(a) {
    acr = a || {};
    const opTam = (v) => $('requisito').querySelector(`option[value="${v}"]`);
    if (acr.ggg_pct) { opTam('ggg').hidden = false; opTam('ggg').disabled = false; }
    marcarUrgente();
  }

  // Sábado, domingo, feriado ou fora do horário: só corrida agendada (o sistema diz o motivo).
  function soAgendamento(hz) {
    if (!hz || !hz.ativo || hz.aberto) return;
    form.prepend(el('p', { class: 'pedido-aviso', role: 'status', text: `${hz.motivo || 'Agora só aceitamos corridas agendadas.'} Pedido na hora: ${hz.texto}.` }));
    urgente.checked = false;
    urgente.disabled = true;
    urgente.closest('.pedido-urgente').style.display = 'none';
    for (const o of horaTipo.options) o.disabled = o.value !== 'agendar';
    horaTipo.value = 'agendar';
    if (hz.primeiro) {
      const local = new Date(hz.primeiro - 3 * 3600e3).toISOString().slice(0, 16); // hora de Brasília
      $('hora-dia').min = local;
      if (!$('hora-dia').value) $('hora-dia').value = local;
    }
    ajustarHora();
  }

  // ── NF: só o CNPJ; a BrasilAPI mostra o nome da empresa ──
  function cnpjValido(c) {
    if (!/^\d{14}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
    const dv = (b, pesos) => { const s = pesos.reduce((t, p, i) => t + Number(b[i]) * p, 0) % 11; return s < 2 ? 0 : 11 - s; };
    return dv(c, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(c[12]) && dv(c, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(c[13]);
  }
  const fmtCnpj = (c) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  let empresaNf = '';
  $('quer-nf').addEventListener('change', () => { $('bloco-cnpj').hidden = !$('quer-nf').checked; });
  $('cnpj').addEventListener('input', async () => {
    const c = $('cnpj').value.replace(/\D/g, '');
    const info = $('cnpj-empresa');
    empresaNf = '';
    if (c.length < 14) { info.textContent = ''; return; }
    if (!cnpjValido(c)) { info.textContent = 'CNPJ inválido. Confira os números.'; return; }
    $('cnpj').value = fmtCnpj(c);
    info.textContent = 'Buscando a empresa…';
    try {
      const r = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${c}`).then((x) => (x.ok ? x.json() : null));
      empresaNf = r?.razao_social || '';
      info.textContent = empresaNf ? `✓ ${empresaNf}${r.municipio ? ` — ${r.municipio}/${r.uf}` : ''}` : 'CNPJ válido.';
    } catch (e) { info.textContent = 'CNPJ válido.'; }
  });

  // Lembra nome e CNPJ de quem já pediu (só neste navegador).
  try {
    const g = JSON.parse(localStorage.getItem('speed_pedido') || '{}');
    if (g.nome) $('nome').value = g.nome;
    if (g.cnpj) { $('quer-nf').checked = true; $('bloco-cnpj').hidden = false; $('cnpj').value = g.cnpj; }
  } catch (e) { /* sem armazenamento */ }

  // ── Montagem do pedido ──
  function montarPedido() {
    const so = umEndereco();
    const col = lerEndereco('col');
    const ent = so ? { ...col, contato: val('ent-contato') || col.contato, obs: val('ent-obs') } : lerEndereco('ent');
    const ht = horaTipo.value;
    const janela = ['ate', 'apartir'].includes(ht);
    const textoHora = ht === 'ate' ? `Entregar até ${$('hora').value}` : ht === 'apartir' ? `Coletar a partir de ${$('hora').value}`
      : ht === 'agendar' && $('hora-dia').value ? `Agendado para ${new Date($('hora-dia').value).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : '';
    const cnpj = $('quer-nf').checked ? $('cnpj').value.replace(/\D/g, '') : '';
    const tamanho = $('requisito').selectedOptions[0].textContent;
    const desc = [
      `Modalidade: ${urgente.checked ? 'URGENTE — motoboy em até 30 min' : 'Normal — na rota'}`,
      (ehOutros() ? 'OUTROS: ' : '') + detalhes.value.trim(),
      !so && col.compl ? `Compl. coleta: ${col.compl}` : '', !so && col.ref ? `Ref. coleta: ${col.ref}` : '',
      ent.compl ? `Compl. ${so ? 'local' : 'entrega'}: ${ent.compl}` : '', ent.ref ? `Ref. ${so ? 'local' : 'entrega'}: ${ent.ref}` : '',
      ent.obs ? `Na entrega: ${ent.obs}` : '',
      `Tamanho: ${tamanho}`, cnpj ? `NF: CNPJ ${fmtCnpj(cnpj)}${empresaNf ? ` (${empresaNf})` : ''}` : '', so ? 'Apenas um endereço' : '',
    ].filter(Boolean).join(' | ');
    return {
      so, col, ent, textoHora, cnpj, tamanho,
      corpo: {
        nome: val('nome'),
        contato_whatsapp: true, // o WhatsApp do cliente chega pela mensagem que ele envia em seguida
        urgente: urgente.checked,
        descricao: desc,
        requisito: ['grande', 'gg', 'ggg'].includes($('requisito').value) ? 'bau' : 'qualquer',
        tamanho: $('requisito').value,
        servico_id: servicoId ? Number(servicoId) : undefined,
        site: form.querySelector('[name="site"]').value,
        hora_tipo: janela ? ht : undefined,
        hora: janela ? $('hora').value : undefined,
        agendada_para: ht === 'agendar' ? $('hora-dia').value : undefined,
        // Sem coordenada: o sistema acha o ponto pelo endereço completo (com CEP).
        coleta: { endereco: col.endereco, lat: null, lon: null, contato: col.contato },
        entrega: { endereco: ent.endereco, lat: null, lon: null, contato: ent.contato },
        campos: camposDoServico().length ? respostasFinais() : undefined,
        aceite: aceite.checked,
      },
    };
  }

  // ── Confirmação: resumo (sem preço: o valor e o Pix vão pelo WhatsApp, decisão do Luan 30/11) ──
  async function prepararConfirmacao() {
    const p = montarPedido();
    const resumo = $('resumo');
    resumo.innerHTML = '';
    const linha = (rot, txt) => { if (txt) resumo.append(el('div', {}, el('strong', { text: `${rot}: ` }), txt)); };
    linha(`${figura(nomeServico())} Serviço`, `${nomeServico()}${urgente.checked ? ' · ⚡ urgente' : ''}`);
    if (p.so) linha('📍 Endereço', p.col.endereco);
    else { linha('📦 Coleta', p.col.endereco); linha('🏁 Entrega', p.ent.endereco); }
    linha('🕐 Horário', p.textoHora);
    linha('📝 O que é', detalhes.value.trim());
  }

  async function iniciar() {
    if (!API) return indisponivel('Pedido pelo site em manutenção.');
    let info;
    try { info = await chamar('GET', '/api/publico/info'); } catch (e) { return indisponivel('Pedido pelo site indisponível agora.'); }
    if (info.ativo === false) return indisponivel('Pedido pelo site indisponível agora.');
    if (info.fechado) return indisponivel(`Estamos fechados agora (atendimento: ${info.fechado}).`);
    servicos = Array.isArray(info.servicos) ? info.servicos : [];
    montarServicos();
    const ul = $('regras-lista');
    (Array.isArray(info.regras) ? info.regras : []).forEach((r) => ul.append(el('li', { text: r })));
    $('bloco-regras').hidden = ul.children.length === 0;
    aplicarAcrescimos(info.acrescimos);
    soAgendamento(info.horario);
    montarEtapas();
  }

  form.querySelectorAll('.endereco-bloco').forEach(montarEndereco);
  $('mesmo-local').addEventListener('change', montarEtapas);
  $('pronto-pix-copiar').addEventListener('click', async () => {
    const campo = $('pronto-pix-codigo');
    try { await navigator.clipboard.writeText(campo.value); } catch (e) { campo.select(); document.execCommand('copy'); }
    $('pronto-pix-copiar').textContent = 'Copiado!';
  });
  marcarUrgente();
  montarEtapas();

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (etapas[atual] !== 'confirmar') { $('seguir').click(); return; }
    form.querySelectorAll('.campo-erro').forEach((c) => c.classList.remove('campo-erro'));
    erro.textContent = '';
    if (val('nome').length < 2) return apontar($('nome'), 'Escreva seu nome.');
    const cnpjBruto = $('quer-nf').checked ? $('cnpj').value.replace(/\D/g, '') : '';
    if (cnpjBruto && !cnpjValido(cnpjBruto)) return apontar($('cnpj'), 'CNPJ inválido. Confira os números ou desmarque a nota fiscal.');
    if (!$('bloco-regras').hidden && !aceite.checked) return apontar(aceite, 'Leia as regras do pedido e marque "Li e aceito".');
    const p = montarPedido();
    const enviar = $('enviar');
    enviar.disabled = true;
    try {
      let r;
      try {
        r = await chamar('POST', '/api/publico/pedidos', p.corpo);
      } catch (e) {
        // A conferência achou outro tipo de serviço: troca e reenvia uma vez.
        if (e.dados?.erro !== 'servico_diferente' || !e.dados.servico_id) throw e;
        escolher(String(e.dados.servico_id));
        irPara('confirmar');
        r = await chamar('POST', '/api/publico/pedidos', { ...p.corpo, servico_id: e.dados.servico_id, campos: respostasFinais() });
      }
      try { localStorage.setItem('speed_pedido', JSON.stringify({ nome: p.corpo.nome, cnpj: p.cnpj ? fmtCnpj(p.cnpj) : '' })); } catch (e) { /* sem armazenamento */ }
      if (typeof gtag !== 'undefined') gtag('event', 'pedido_site_enviado', { event_category: 'conversion', event_label: nomeServico() || 'sem_tipo' });
      const comExtras = (pt) => [pt.endereco, pt.compl, pt.ref && `ref.: ${pt.ref}`].filter(Boolean).join(' — ');
      const msg = [
        `Olá! Fiz o pedido #${r.id} pelo site 🛵`,
        `*Modalidade:* ${urgente.checked ? '⚡ Urgente (motoboy em até 30 min)' : 'Normal (na rota)'}`,
        nomeServico() && `*Serviço:* ${nomeServico()}`,
        p.so ? `*Endereço:* ${comExtras(p.col)}` : `*Coleta:* ${comExtras(p.col)}\n*Entrega:* ${comExtras(p.ent)}`,
        `*Detalhes:* ${detalhes.value.trim()}`,
        `*Tamanho:* ${p.tamanho}`,
        p.textoHora && `*Horário:* ${p.textoHora}`,
        p.ent.contato && `*Quem recebe:* ${p.ent.contato}`,
        `*Nome:* ${p.corpo.nome}`,
        p.cnpj && `*CNPJ:* ${fmtCnpj(p.cnpj)}`,
        'Pode confirmar e me mandar o valor?',
      ].filter(Boolean).join('\n');
      const link = linkWhats(msg);
      form.hidden = true;
      $('pronto-texto').textContent = `Seu pedido #${r.id} foi registrado. Agora envie a mensagem no WhatsApp da SpeedBoy: confirmamos o pedido e mandamos o link com o valor e o Pix.`;
      $('pronto-whats').href = link;
      if (r.codigo) $('pronto-acomp').href = `/acompanhar/?c=${encodeURIComponent(r.codigo)}`;
      $('pronto').hidden = false;
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setTimeout(() => { window.location.href = link; }, 600);
    } catch (e) {
      const d = e.dados || {};
      // Erro do sistema leva até o campo certo, na etapa certa.
      if (d.campo && deEndereco(d.campo)) voltarAoEndereco(deEndereco(d.campo), e.message);
      else if (d.campo) { irPara('detalhes'); apontar($('cp-' + d.campo), e.message); }
      else if (d.erro === 'aceite_regras') apontar(aceite, e.message);
      else apontar(null, e.message || 'Não foi possível enviar agora. Tente de novo ou chame no WhatsApp.');
      enviar.disabled = false;
    }
  });

  iniciar();
})();
