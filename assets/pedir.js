// ── PEDIDO PELO SITE (/pedir/) ──
// O formulário mora no site. Ao enviar:
//   1) o pedido entra no Speed (SISTEMA_URL, em main.js), retido para aprovação;
//   2) abre o WhatsApp da empresa (WHATS_PEDIDOS) com o pedido escrito, para combinar o valor.
// Com GOOGLE_MAPS_CHAVE preenchida, endereço só vale se escolhido da lista do Google (com número).
(function () {
  const form = document.getElementById('pedido');
  if (!form) return;
  const API = (typeof SISTEMA_URL !== 'undefined' && SISTEMA_URL) || '';
  const CHAVE = (typeof GOOGLE_MAPS_CHAVE !== 'undefined' && GOOGLE_MAPS_CHAVE) || '';
  const WHATS = (typeof WHATS_PEDIDOS !== 'undefined' && WHATS_PEDIDOS) || '5527999165959';
  const $ = (id) => document.getElementById(id);
  const erro = $('erro');
  const enviar = $('enviar');
  const servico = $('servico');
  const detalhes = $('detalhes');
  const dica = $('dica-detalhes');
  const umLocal = $('um-local');
  const OUTROS = /^outros?$/i;
  const MIN_OUTROS = 20;
  const linkWhats = (texto) => `https://wa.me/${WHATS}?text=${encodeURIComponent(texto)}`;

  const indisponivel = (motivo) => {
    form.innerHTML = '';
    const p = document.createElement('p');
    p.className = 'pedido-aviso';
    p.append(motivo + ' Fale com a gente pelo ');
    const a = document.createElement('a');
    a.href = linkWhats('Olá Luan, preciso de um motoboy agora.');
    a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = 'WhatsApp (27) 99916-5959';
    p.append(a, '.');
    form.append(p);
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

  let temServicos = true;
  let servMeta = new Map();
  // ── Tipo de serviço ──
  const ehOutros = () => OUTROS.test(servico.selectedOptions[0]?.textContent.trim() || '');
  function ajustarDetalhes() {
    // Correios: preço fixo em qualquer distância; só precisa do endereço de onde buscar.
    const sv = servMeta.get(servico.value);
    if (sv && Number(sv.preco_fixo) > 0 && /correio/i.test(sv.nome)) {
      if (!umLocal.checked) { umLocal.checked = true; ajustarLocais(); }
      $('rotulo-entrega').textContent = 'Onde buscamos a encomenda?';
      detalhes.placeholder = 'O que vai postar e se já tem código de postagem ou de devolução';
      dica.textContent = `Correios: R$ ${String(sv.preco_fixo).replace('.', ',')} fixo, qualquer distância. O motoboy posta na agência mais próxima.`;
      return;
    }
    if (ehOutros()) {
      detalhes.placeholder = 'Qual serviço ou demanda? Conte o que fazer, onde, com quem falar e o horário';
      dica.textContent = `Em "Outros", descreva bem a demanda (pelo menos ${MIN_OUTROS} letras) para avaliarmos.`;
    } else {
      detalhes.placeholder = 'O que vamos levar, com quem falar, horário, se precisa esperar ou voltar';
      dica.textContent = 'Quanto mais detalhe, mais rápido passamos o valor.';
    }
  }
  servico.addEventListener('change', ajustarDetalhes);

  // ── Um endereço só (o motoboy mais perto vai até lá) ──
  function ajustarLocais() {
    const so = umLocal.checked;
    $('bloco-coleta').hidden = so;
    $('coleta').required = !so;
    $('rotulo-entrega').textContent = so ? 'Endereço do serviço' : 'Onde entregamos?';
  }
  umLocal.addEventListener('change', ajustarLocais);

  // ── Horário: entregar até / coletar a partir de / agendar dia e hora ──
  const horaTipo = $('hora-tipo');
  function ajustarHora() {
    $('hora').hidden = !['ate', 'apartir'].includes(horaTipo.value);
    $('hora-dia').hidden = horaTipo.value !== 'agendar';
  }
  horaTipo.addEventListener('change', ajustarHora);
  $('pronto-pix-copiar').addEventListener('click', async () => {
    const campo = $('pronto-pix-codigo');
    try { await navigator.clipboard.writeText(campo.value); } catch (e) { campo.select(); document.execCommand('copy'); }
    $('pronto-pix-copiar').textContent = 'Copiado!';
  });

  // ── Endereço com sugestões do Google (Places API New) ──
  const escolhido = { coleta: null, entrega: null }; // { endereco, lat, lon }
  let places = null;
  let sessao = null;

  function carregarGoogle() {
    if (!CHAVE) return Promise.resolve(null);
    return new Promise((ok) => {
      window.__speedMaps = () => ok(true);
      const s = document.createElement('script');
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(CHAVE)}&libraries=places&language=pt-BR&region=BR&loading=async&callback=__speedMaps`;
      s.async = true;
      s.onerror = () => ok(null);
      document.head.append(s);
    }).then(async (carregou) => {
      if (!carregou) return null;
      try { places = await google.maps.importLibrary('places'); return places; } catch (e) { return null; }
    });
  }

  function ligarEndereco(campo) {
    const input = $(campo);
    const lista = $('sug-' + campo);
    let espera = null;
    let itens = [];
    let ativo = -1;
    const fechar = () => { lista.hidden = true; lista.innerHTML = ''; itens = []; ativo = -1; };

    input.addEventListener('input', () => {
      escolhido[campo] = null;
      input.classList.remove('endereco-ok');
      clearTimeout(espera);
      const texto = input.value.trim();
      if (!places || texto.length < 4) { fechar(); return; }
      espera = setTimeout(async () => {
        try {
          if (!sessao) sessao = new places.AutocompleteSessionToken();
          const { suggestions } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: texto, sessionToken: sessao, language: 'pt-BR', region: 'br', includedRegionCodes: ['br'],
            locationBias: { center: { lat: -20.3357855, lng: -40.2968724 }, radius: 50000 },
          });
          lista.innerHTML = '';
          itens = (suggestions || []).map((s) => s.placePrediction).filter(Boolean).slice(0, 6);
          itens.forEach((p, i) => {
            const li = document.createElement('li');
            li.textContent = p.text.toString();
            li.addEventListener('mousedown', (ev) => { ev.preventDefault(); escolher(i); });
            lista.append(li);
          });
          if (itens.length) {
            const r = document.createElement('li');
            r.className = 'rodape-google'; r.textContent = 'Sugestões do Google';
            lista.append(r);
          }
          lista.hidden = !itens.length;
          ativo = -1;
        } catch (e) { fechar(); }
      }, 250);
    });

    input.addEventListener('keydown', (ev) => {
      if (lista.hidden || !itens.length) return;
      const lis = [...lista.querySelectorAll('li:not(.rodape-google)')];
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        ativo = (ativo + (ev.key === 'ArrowDown' ? 1 : -1) + itens.length) % itens.length;
        lis.forEach((li, i) => li.classList.toggle('ativo', i === ativo));
      } else if (ev.key === 'Enter' && ativo >= 0) {
        ev.preventDefault(); escolher(ativo);
      } else if (ev.key === 'Escape') fechar();
    });
    input.addEventListener('blur', () => setTimeout(fechar, 150));

    async function escolher(i) {
      const pred = itens[i];
      fechar();
      if (!pred) return;
      try {
        const lugar = pred.toPlace();
        await lugar.fetchFields({ fields: ['formattedAddress', 'location', 'addressComponents'] });
        sessao = null; // a sessão do Google termina na escolha
        const temNumero = (lugar.addressComponents || []).some((c) => (c.types || []).includes('street_number'));
        input.value = lugar.formattedAddress || pred.text.toString();
        if (!temNumero) {
          erro.textContent = 'Esse endereço está sem número. Digite a rua com o número e escolha de novo.';
          input.focus();
          return;
        }
        erro.textContent = '';
        escolhido[campo] = { endereco: input.value, lat: lugar.location.lat(), lon: lugar.location.lng() };
        input.classList.add('endereco-ok');
      } catch (e) {
        erro.textContent = 'Não consegui confirmar esse endereço. Tente de novo.';
      }
    }
  }
  ligarEndereco('coleta');
  ligarEndereco('entrega');

  // ── CNPJ (opcional, para a nota fiscal) ──
  function cnpjValido(c) {
    if (!/^\d{14}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
    const dv = (b, pesos) => { const s = pesos.reduce((t, p, i) => t + Number(b[i]) * p, 0) % 11; return s < 2 ? 0 : 11 - s; };
    return dv(c, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(c[12]) && dv(c, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(c[13]);
  }
  const fmtCnpj = (c) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');

  // Lembra nome e CNPJ de quem já pediu (só neste navegador).
  try {
    const g = JSON.parse(localStorage.getItem('speed_pedido') || '{}');
    if (g.nome) $('nome').value = g.nome;
    if (g.cnpj) $('cnpj').value = g.cnpj;
  } catch (e) { /* sem armazenamento */ }

  async function iniciar() {
    if (!API) return indisponivel('Pedido pelo site em manutenção.');
    let info;
    try { info = await chamar('GET', '/api/publico/info'); } catch (e) { return indisponivel('Pedido pelo site indisponível agora.'); }
    if (info.ativo === false) return indisponivel('Pedido pelo site indisponível agora.');
    if (info.fechado) return indisponivel(`Estamos fechados agora (atendimento: ${info.fechado}).`);
    const lista = Array.isArray(info.servicos) ? info.servicos : [];
    servico.innerHTML = '';
    const vazio = document.createElement('option');
    vazio.value = ''; vazio.textContent = 'Escolha uma opção';
    servico.append(vazio);
    lista.forEach((s) => {
      const o = document.createElement('option');
      o.value = String(s.id); o.textContent = s.nome;
      servico.append(o);
    });
    servMeta = new Map(lista.map((s) => [String(s.id), s]));
    temServicos = lista.length > 0;
    if (!temServicos) { servico.required = false; form.querySelector('label[for="servico"]').hidden = true; servico.hidden = true; }
    ajustarDetalhes();
    ajustarLocais();
    aplicarAcrescimos(info.acrescimos);
    mostrarRegras(info.regras);
    soAgendamento(info.horario);
    marcarUrgente();
    carregarGoogle();
  }

  // Sábado, domingo, feriado nacional ou fora do horário: só corrida agendada (o sistema diz o motivo).
  function soAgendamento(hz) {
    if (!hz || !hz.ativo || hz.aberto) return;
    const aviso = document.createElement('p');
    aviso.className = 'pedido-aviso';
    aviso.setAttribute('role', 'status');
    aviso.textContent = `${hz.motivo || 'Agora só aceitamos corridas agendadas.'} Pedido na hora: ${hz.texto}.`;
    form.prepend(aviso);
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

  // Entrega urgente (chave): ligada = motoboy em até 30 minutos, valor maior. Anúncio pode abrir com ?urgente=1.
  const urgente = $('urgente');
  const dicaUrgente = $('urgente-dica');
  // Urgente = formulário curto: sem tipo de serviço, quem recebe e CNPJ. Só coleta, entrega, tamanho (G/GG cobram a mais),
  // a demanda em texto livre (ou áudio no WhatsApp) e o nome.
  // Acréscimos vêm do sistema (Configurações do painel): o cliente vê a porcentagem antes de pedir.
  let acr = {};
  function aplicarAcrescimos(a) {
    acr = a || {};
    const opTam = (v) => $('requisito').querySelector(`option[value="${v}"]`);
    if (acr.g_pct && opTam('grande')) opTam('grande').textContent = `Grande (G) — até 40 cm (+${acr.g_pct}%)`;
    if (acr.gg_pct && opTam('gg')) opTam('gg').textContent = `Gigante (GG) — mais de 40 cm (+${acr.gg_pct}%)`;
    // GGG (mais de 20 kg) só aparece quando o sistema avisa que cobra por ele.
    if (acr.ggg_pct && opTam('ggg')) {
      opTam('ggg').hidden = false;
      opTam('ggg').disabled = false;
      opTam('ggg').textContent = `Muito pesado (GGG) — mais de 20 kg (+${acr.ggg_pct}%)`;
    }
    if ((acr.g_pct || acr.gg_pct) && $('tamanho-dica')) {
      $('tamanho-dica').textContent = `Pequeno e médio não têm acréscimo. G: +${acr.g_pct}%${acr.ggg_pct ? ',' : ' e'} GG: +${acr.gg_pct}%${acr.ggg_pct ? ` e GGG: +${acr.ggg_pct}%` : ''} sobre o valor da entrega`
        + (acr.tamanho_ate_km ? ` (em corridas acima de ${acr.tamanho_ate_km} km o tamanho não tem acréscimo).` : '.');
    }
  }
  function marcarUrgente() {
    const urg = urgente.checked;
    dicaUrgente.textContent = urg
      ? `Ligado: motoboy em até 30 minutos para buscar. ${acr.urgente_pct ? `Acréscimo de ${acr.urgente_pct}% sobre o valor da entrega normal.` : 'Valor maior que a entrega normal.'} Pagamento por Pix na hora.`
      : `Desligado: entrega normal, na rota, sem pressa (mais barata).${acr.urgente_pct ? ` Urgente: +${acr.urgente_pct}%.` : ''}`;
    urgente.closest('.pedido-urgente').classList.toggle('ligado', urg);
    $('bloco-tipo').hidden = urg;
    $('bloco-cnpj').hidden = urg;
    $('bloco-hora').hidden = urg;
    $('urgente-audio').hidden = !urg;
    servico.required = !urg && temServicos;
    if (urg && umLocal.checked) { umLocal.checked = false; ajustarLocais(); }
    $('rotulo-detalhes').textContent = urg ? 'Qual é a sua demanda?' : 'Detalhes da demanda';
    if (urg) {
      detalhes.placeholder = 'Conte rapidinho: o que é e se tem algo importante (horário, com quem falar)';
      dica.textContent = 'Só o essencial. O resto a gente confirma com você no WhatsApp.';
    } else ajustarDetalhes();
    montarCampos();
  }
  // ── Campos do serviço (tabela de 28/11 no sistema): cada tipo pede o que o motoboy precisa
  // (galpão e doca, quem recebe, referência…) e o "Li e aceito" das regras. Sem isso o sistema recusa o pedido.
  const blocoCampos = $('bloco-campos');
  const blocoRegras = $('bloco-regras');
  const aceite = $('aceite');
  const respostas = {};
  const camposDoServico = () => (urgente.checked ? [] : (servMeta.get(servico.value)?.campos || []));
  const temRecebe = () => camposDoServico().some((cp) => cp.id === 'recebe');
  const precisaAceite = () => !urgente.checked && Boolean(servico.value);

  function montarCampos() {
    const lista = camposDoServico();
    blocoCampos.innerHTML = '';
    blocoCampos.hidden = lista.length === 0;
    if (lista.length) {
      const t = document.createElement('div');
      t.className = 'pedido-campos-titulo';
      t.textContent = 'O motoboy precisa saber:';
      blocoCampos.append(t);
    }
    for (const cp of lista) {
      const id = 'cp-' + cp.id;
      const label = document.createElement('label');
      label.htmlFor = id;
      label.textContent = cp.rotulo;
      if (!cp.obrig) {
        const op = document.createElement('span');
        op.className = 'opcional';
        op.textContent = ' (opcional)';
        label.append(op);
      }
      let campo;
      if (cp.tipo === 'opcoes') {
        campo = document.createElement('select');
        campo.append(new Option('Escolha…', ''));
        (cp.opcoes || []).forEach(([v, rot]) => campo.append(new Option(rot, v)));
      } else {
        campo = document.createElement('input');
        if (cp.tipo === 'numero') { campo.type = 'number'; campo.min = '1'; campo.max = '50'; campo.inputMode = 'numeric'; }
        campo.maxLength = 300;
      }
      campo.id = id;
      campo.value = respostas[cp.id] || '';
      campo.addEventListener(cp.tipo === 'opcoes' ? 'change' : 'input', () => {
        respostas[cp.id] = campo.value.trim();
        campo.classList.remove('campo-erro');
      });
      blocoCampos.append(label, campo);
      if (cp.ajuda) {
        const d = document.createElement('small');
        d.className = 'pedido-dica';
        d.textContent = cp.ajuda;
        blocoCampos.append(d);
      }
    }
    // Serviço que já pergunta "quem recebe" esconde os campos soltos de quem recebe (não pedir duas vezes).
    $('bloco-extra').hidden = urgente.checked || temRecebe();
    blocoRegras.hidden = !precisaAceite() || !$('regras-lista').children.length;
  }
  function mostrarRegras(regras) {
    const ul = $('regras-lista');
    ul.innerHTML = '';
    (Array.isArray(regras) ? regras : []).forEach((r) => { const li = document.createElement('li'); li.textContent = r; ul.append(li); });
    montarCampos();
  }
  servico.addEventListener('change', montarCampos);
  // Erro sempre leva o cliente até o campo certo.
  function apontar(campo, texto) {
    erro.textContent = texto;
    if (!campo) return;
    campo.classList.add('campo-erro');
    campo.scrollIntoView({ behavior: 'smooth', block: 'center' });
    campo.focus({ preventScroll: true });
  }

  if (/[?&]urgente=(1|sim|true)\b/i.test(location.search)) urgente.checked = true;
  urgente.addEventListener('change', marcarUrgente);
  marcarUrgente();

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    erro.textContent = '';
    form.querySelectorAll('.campo-erro').forEach((c) => c.classList.remove('campo-erro'));
    const so = umLocal.checked;
    const campos = ['servico', 'coleta', 'entrega', 'detalhes', 'nome'].map($).filter((c) => c.required && !c.hidden);
    const falta = campos.find((c) => !c.value.trim());
    if (falta) return apontar(falta, 'Preencha: ' + (form.querySelector(`label[for="${falta.id}"]`)?.textContent || 'campo obrigatório') + '.');
    const listaCampos = camposDoServico();
    const faltaCampo = listaCampos.find((cp) => cp.obrig && !(respostas[cp.id] || '').trim());
    if (faltaCampo) return apontar($('cp-' + faltaCampo.id), `Preencha: ${faltaCampo.rotulo}.`);
    if (precisaAceite() && !blocoRegras.hidden && !aceite.checked) return apontar(aceite, 'Leia as regras do pedido e marque "Li e aceito".');
    if (places) {
      for (const campo of so ? ['entrega'] : ['coleta', 'entrega']) {
        if (!escolhido[campo]) { erro.textContent = 'Escolha o endereço na lista de sugestões (com número).'; $(campo).focus(); return; }
      }
    }
    if (!urgente.checked && ehOutros() && detalhes.value.trim().length < MIN_OUTROS) { erro.textContent = 'Em "Outros", descreva melhor a demanda.'; detalhes.focus(); return; }
    const cnpj = urgente.checked ? '' : $('cnpj').value.replace(/\D/g, '');
    if (cnpj && !cnpjValido(cnpj)) { erro.textContent = 'CNPJ inválido. Confira os números ou deixe em branco.'; $('cnpj').focus(); return; }
    const ht = urgente.checked ? '' : horaTipo.value;
    const janela = ['ate', 'apartir'].includes(ht);
    if (janela && !$('hora').value) { erro.textContent = 'Informe o horário.'; $('hora').focus(); return; }
    if (ht === 'agendar' && !$('hora-dia').value) { erro.textContent = 'Escolha o dia e a hora.'; $('hora-dia').focus(); return; }
    const textoHora = ht === 'ate' ? `Entregar até ${$('hora').value}` : ht === 'apartir' ? `Coletar a partir de ${$('hora').value}`
      : ht === 'agendar' ? `Agendado para ${new Date($('hora-dia').value).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : '';

    const ponto = (campo) => {
      const e = escolhido[campo];
      const compl = $(campo + '-compl').value.trim();
      const base = e ? e.endereco : $(campo).value.trim();
      // Sem coordenada do Google, o sistema procura o endereço no mapa: complemento atrapalha a busca
      // e vai na descrição. Com coordenada, vai junto do endereço.
      if (e) return { endereco: compl ? `${base} — ${compl}` : base, lat: e.lat, lon: e.lon, compl: '' };
      return { endereco: base, lat: null, lon: null, compl };
    };
    const contatoSolto = [$('recebe').value.trim(), $('recebe-tel').value.trim()].filter(Boolean).join(' ');
    const entrega = { ...ponto('entrega'), contato: temRecebe() ? (respostas.recebe || '') : (urgente.checked ? '' : contatoSolto) };
    const respostasEnviadas = Object.fromEntries(listaCampos.filter((cp) => respostas[cp.id]).map((cp) => [cp.id, respostas[cp.id]]));
    const linhasCampos = listaCampos.filter((cp) => respostas[cp.id]).map((cp) => {
      const v = cp.tipo === 'opcoes' ? ((cp.opcoes || []).find(([x]) => x === respostas[cp.id])?.[1] || respostas[cp.id]) : respostas[cp.id];
      return `*${cp.rotulo.replace(/\?$/, '')}:* ${v}`;
    });
    const coleta = so ? { endereco: entrega.endereco, lat: entrega.lat, lon: entrega.lon, compl: '' } : ponto('coleta');
    const comCompl = (p) => (p.compl ? `${p.endereco} — ${p.compl}` : p.endereco);
    const nomeServico = !urgente.checked && servico.value ? servico.selectedOptions[0].textContent.trim() : '';
    const tamanho = $('requisito').selectedOptions[0].textContent;
    const modalidade = urgente.checked ? 'URGENTE — motoboy em até 30 min' : 'Normal — na rota';
    const desc = [`Modalidade: ${modalidade}`, (!urgente.checked && ehOutros() ? 'OUTROS: ' : '') + detalhes.value.trim(),
      !so && coleta.compl ? `Compl. coleta: ${coleta.compl}` : '', entrega.compl ? `Compl. entrega: ${entrega.compl}` : '',
      `Tamanho: ${tamanho}`, cnpj ? `CNPJ: ${fmtCnpj(cnpj)}` : '', so ? 'Apenas um endereço' : '']
      .filter(Boolean).join(' | ');
    const corpo = {
      nome: $('nome').value.trim(),
      contato_whatsapp: true, // o WhatsApp do cliente chega pela mensagem que ele envia em seguida
      urgente: urgente.checked,
      descricao: desc,
      requisito: ['grande', 'gg', 'ggg'].includes($('requisito').value) ? 'bau' : 'qualquer', // G, GG e GGG pedem baú no sistema
      tamanho: $('requisito').value, // G, GG e GGG cobram acréscimo no sistema
      servico_id: !urgente.checked && servico.value ? Number(servico.value) : undefined,
      site: form.querySelector('[name="site"]').value,
      hora_tipo: janela ? ht : undefined,
      hora: janela ? $('hora').value : undefined,
      agendada_para: ht === 'agendar' ? $('hora-dia').value : undefined,
      coleta: { endereco: coleta.endereco, lat: coleta.lat, lon: coleta.lon },
      entrega: { endereco: entrega.endereco, lat: entrega.lat, lon: entrega.lon, contato: entrega.contato },
      campos: listaCampos.length ? respostasEnviadas : undefined,
      aceite: precisaAceite() ? aceite.checked : undefined,
    };
    enviar.disabled = true;
    try {
      let r;
      try {
        r = await chamar('POST', '/api/publico/pedidos', corpo);
      } catch (e) {
        // A conferência achou outro tipo de serviço: troca e reenvia uma vez.
        if (e.dados?.erro !== 'servico_diferente' || !e.dados.servico_id) throw e;
        servico.value = String(e.dados.servico_id);
        montarCampos();
        r = await chamar('POST', '/api/publico/pedidos', { ...corpo, servico_id: e.dados.servico_id });
      }
      try { localStorage.setItem('speed_pedido', JSON.stringify({ nome: corpo.nome, cnpj: cnpj ? fmtCnpj(cnpj) : '' })); } catch (e) { /* sem armazenamento */ }
      if (typeof gtag !== 'undefined') {
        gtag('event', 'pedido_site_enviado', { event_category: 'conversion', event_label: nomeServico || 'sem_tipo' });
      }
      const msg = [
        `Olá! Fiz o pedido #${r.id} pelo site 🛵`,
        `*Modalidade:* ${urgente.checked ? '⚡ Urgente (motoboy em até 30 min)' : 'Normal (na rota)'}`,
        nomeServico && `*Serviço:* ${nomeServico}`,
        so ? `*Endereço:* ${comCompl(entrega)}` : `*Coleta:* ${comCompl(coleta)}\n*Entrega:* ${comCompl(entrega)}`,
        `*Detalhes:* ${detalhes.value.trim()}`,
        ...linhasCampos,
        `*Tamanho:* ${tamanho}`,
        textoHora && `*Horário:* ${textoHora}`,
        entrega.contato && `*Quem recebe:* ${entrega.contato}`,
        `*Nome:* ${corpo.nome}`,
        cnpj && `*CNPJ:* ${fmtCnpj(cnpj)}`,
        r.codigo && `Acompanhar: https://www.speedboy.com.br/acompanhar/?c=${r.codigo}`,
        r.pix && r.pix.codigo ? `Vou pagar pelo Pix (R$ ${Number(r.valor).toFixed(2).replace('.', ',')}).` : 'Pode me passar o valor?',
      ].filter(Boolean).join('\n');
      const link = linkWhats(msg);
      form.hidden = true;
      $('pronto-texto').textContent = `Seu pedido #${r.id} foi registrado. Agora envie a mensagem no WhatsApp da SpeedBoy: passamos o valor ali e, com o seu ok, o motoboy sai.`;
      $('pronto-whats').href = link;
      if (r.codigo) $('pronto-acomp').href = `/acompanhar/?c=${encodeURIComponent(r.codigo)}`;
      const comPix = Boolean(r.pix && r.pix.codigo);
      if (comPix) {
        $('pronto-texto').textContent = urgente.checked
          ? `Pedido urgente #${r.id} registrado: o motoboy já está sendo chamado. Pague pelo Pix abaixo e envie a mensagem no WhatsApp da SpeedBoy.`
          : `Pedido #${r.id} registrado. Pague pelo Pix abaixo e envie a mensagem no WhatsApp da SpeedBoy.`;
        if (r.pix.qr) { $('pronto-pix-qr').src = r.pix.qr; $('pronto-pix-qr').hidden = false; }
        $('pronto-pix-valor').textContent = `💰 Valor: R$ ${Number(r.valor).toFixed(2).replace('.', ',')}`;
        $('pronto-pix-codigo').value = r.pix.codigo;
        $('pronto-pix').hidden = false;
      }
      $('pronto').hidden = false;
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (!comPix) setTimeout(() => { window.location.href = link; }, 600);
    } catch (e) {
      const texto = e.message || 'Não foi possível enviar agora. Tente de novo ou chame no WhatsApp.';
      const alvo = e.dados?.campo ? $('cp-' + e.dados.campo) : e.dados?.erro === 'aceite_regras' ? aceite : null;
      apontar(alvo, texto);
      enviar.disabled = false;
    }
  });

  iniciar();
})();
