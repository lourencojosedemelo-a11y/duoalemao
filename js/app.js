// app.js — ecrãs e fluxo da DuoAlemão.
//
// Ecrãs: início (rota e lições) → lição (gramática, apresentar, escrever, fim) → definições.
// Cada ecrã é desenhado com uma função mostrarX() que preenche o <main id="app">.
// Os botões têm data-acao="..." e são tratados num único sítio (ver "Eventos").

import * as bd from './db.js';
import { carregarIndice, carregarLicao, infoLicao } from './content.js';
import { verificarResposta, MOTIVOS } from './check.js';
import { iniciarVoz, falar, estadoVoz } from './speech.js';
import { prepararInstalacao, modoInstalacao, instalar, eIOS } from './install.js';
import { exportarProgresso, lerCopia, importarProgresso } from './backup.js';

const ecra = document.getElementById('app');
const TAMANHO_GRUPO = 4; // palavras novas apresentadas de cada vez
const DIAS_LEMBRAR_COPIA = 7;

const estado = {
  ecra: 'inicio',
  sessao: null,             // lição em curso
  atualizacaoPendente: false,
  falarAuto: true,          // ler as palavras em voz alta automaticamente
};

// ======================================================================
// Utilidades
// ======================================================================

/** Escapa texto para pôr dentro de HTML (evita que o conteúdo parta a página). */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

function baralhar(lista) {
  const a = lista.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function emGrupos(lista, n) {
  const grupos = [];
  for (let i = 0; i < lista.length; i += n) grupos.push(lista.slice(i, i + n));
  return grupos;
}

function aviso(html, ms = 4000) {
  const t = document.getElementById('toast');
  t.innerHTML = html;
  t.hidden = false;
  clearTimeout(aviso.temporizador);
  aviso.temporizador = setTimeout(() => { t.hidden = true; }, ms);
}

function dataCurta(ms) {
  return new Date(ms).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' });
}

const GENEROS = { m: 'masculino', f: 'feminino', n: 'neutro' };

/** Palavra alemã com cor por género (der azul, die vermelho, das verde). */
function alemaoHTML(item) {
  if (!item.genero) return `<span lang="de">${esc(item.de)}</span>`;
  const [artigo, ...resto] = item.de.split(' ');
  return `<span lang="de" class="g-${item.genero}"><span class="artigo">${esc(artigo)}</span> ${esc(resto.join(' '))}</span>`;
}

function cognatosHTML(c) {
  if (!c) return '';
  const partes = [];
  if (c.en) partes.push(`<span class="cognato"><abbr title="inglês">EN</abbr> ${esc(c.en)}</span>`);
  if (c.fr) partes.push(`<span class="cognato"><abbr title="francês">FR</abbr> ${esc(c.fr)}</span>`);
  return partes.length ? `<div class="cognatos">Parece-se com ${partes.join(' ')}</div>` : '';
}

const verificarHTML = (x) => (x.verificar
  ? '<div class="verificar">⚠ Não tenho a certeza absoluta disto. Confirma com o teu professor ou num dicionário.</div>'
  : '');

const botaoOuvir = (texto, rotulo = '🔊 Ouvir') =>
  `<button type="button" class="btn-ouvir" data-acao="ouvir" data-texto="${esc(texto)}">${rotulo}</button>`;

const navegacao = (ativo) => `
  <nav class="nav">
    <button data-acao="ir-inicio" class="${ativo === 'inicio' ? 'ativo' : ''}"><span>🛫</span>Rota</button>
    <button data-acao="ir-definicoes" class="${ativo === 'definicoes' ? 'ativo' : ''}"><span>⚙️</span>Definições</button>
  </nav>`;

// ======================================================================
// Ecrã: Início
// ======================================================================

async function mostrarInicio() {
  // Se chegou uma versão nova durante a lição, aplica-a agora.
  if (estado.atualizacaoPendente) { location.reload(); return; }
  estado.ecra = 'inicio';
  estado.sessao = null;

  const indice = await carregarIndice();
  const feitas = await bd.lerMeta('licoes', {});
  const nivelAtual = indice.niveis[0]; // Fase 1: só A1. O teste de colocação chega na Fase 3.

  const rota = indice.niveis.map((n, i) => `
    <li class="escala ${n.id === nivelAtual.id ? 'atual' : ''}">
      <span class="codigo">${esc(n.codigo)}</span>
      <span class="nivel">${esc(n.id)}</span>
      <span class="cidade">${esc(n.escala)}</span>
    </li>${i < indice.niveis.length - 1 ? '<li class="troco" aria-hidden="true"></li>' : ''}`).join('');

  const licoes = nivelAtual.licoes.map((l) => {
    const f = feitas[l.id];
    const info = f ? `✓ Feita · ${f.primeira}/${f.total} à primeira` : 'Nova';
    return `
      <button class="licao ${f ? 'feita' : ''}" data-acao="licao" data-id="${esc(l.id)}">
        <span class="icone" aria-hidden="true">${esc(l.icone)}</span>
        <span class="texto"><b>${esc(l.titulo)}</b><small>${esc(l.descricao)}</small><small class="estado">${info}</small></span>
        <span class="seta" aria-hidden="true">›</span>
      </button>`;
  }).join('');

  // Cartões suaves: instalar a app e fazer cópia de segurança.
  let cartoes = '';
  const modo = modoInstalacao();
  if ((modo === 'botao' || modo === 'ios') && !(await bd.lerMeta('fecharAvisoInstalar', false))) {
    cartoes += `
      <div class="cartao-aviso">
        <span>📲 Instala a DuoAlemão no ecrã principal para a abrires como uma app.</span>
        <div class="linha">
          <button class="btn pequeno" data-acao="ir-definicoes">Como?</button>
          <button class="btn pequeno fantasma" data-acao="fechar-aviso-instalar">Agora não</button>
        </div>
      </div>`;
  }
  const ultimaCopia = await bd.lerMeta('ultimaCopia', 0);
  if (Object.keys(feitas).length && Date.now() - ultimaCopia > DIAS_LEMBRAR_COPIA * 864e5) {
    cartoes += `
      <div class="cartao-aviso">
        <span>💾 Já não fazes uma cópia de segurança do progresso há algum tempo.</span>
        <div class="linha"><button class="btn pequeno" data-acao="exportar">Fazer cópia agora</button></div>
      </div>`;
  }

  ecra.innerHTML = `
    <header class="topo">
      <h1>DuoAlemão <span aria-hidden="true">✈</span></h1>
      <p class="sub">Lisboa → Zurique · alemão padrão</p>
    </header>
    <section class="conteudo">
      <ol class="rota" aria-label="Rota de níveis">${rota}</ol>
      ${cartoes}
      <h2>${esc(nivelAtual.id)} · ${esc(nivelAtual.escala)} <small>${esc(nivelAtual.descricao)}</small></h2>
      <div class="lista-licoes">${licoes}</div>
    </section>
    ${navegacao('inicio')}`;
}

// ======================================================================
// Ecrã: Lição
// ======================================================================
//
// Fases de uma lição:
//   gramatica  → mini-explicação de 30 segundos (se a lição tiver)
//   apresentar → mostra 4 palavras novas, uma de cada vez
//   escrever   → pede essas 4 em alemão; as erradas voltam ao fim da fila
//   (repete apresentar/escrever para o grupo seguinte)
//   fim        → resumo

async function comecarLicao(id) {
  const info = await infoLicao(id);
  if (!info) throw new Error('Lição não encontrada.');
  const licao = await carregarLicao(info.ficheiro);
  estado.sessao = {
    licao,
    grupos: emGrupos(licao.itens, TAMANHO_GRUPO),
    g: 0,                 // grupo atual
    i: 0,                 // palavra a apresentar dentro do grupo
    fase: licao.gramatica ? 'gramatica' : 'apresentar',
    fila: [],             // palavras por escrever neste grupo
    atual: null,          // palavra a ser perguntada
    respondida: null,     // resultado da resposta atual (ou null)
    primeira: {},         // id → resultado da 1.ª tentativa
    passos: 0,            // para a barra de progresso
  };
  estado.ecra = 'licao';
  mostrarLicao();
  falarPalavraApresentada();
}

function itemApresentado() {
  const s = estado.sessao;
  return s && s.fase === 'apresentar' ? s.grupos[s.g][s.i] : null;
}

function falarPalavraApresentada() {
  const item = itemApresentado();
  if (item && estado.falarAuto) falar(item.de);
}

function avancar() {
  const s = estado.sessao;
  if (s.fase === 'gramatica') {
    s.fase = 'apresentar';
    s.i = 0;
  } else if (s.fase === 'apresentar') {
    s.i++;
    s.passos++;
    if (s.i >= s.grupos[s.g].length) {
      s.fase = 'escrever';
      s.fila = baralhar(s.grupos[s.g]);
      proximaPergunta();
    }
  }
  mostrarLicao();
  falarPalavraApresentada();
}

function proximaPergunta() {
  const s = estado.sessao;
  s.respondida = null;
  if (s.fila.length) {
    s.atual = s.fila.shift();
    return;
  }
  // Grupo terminado: passa ao seguinte ou acaba.
  s.atual = null;
  s.g++;
  if (s.g < s.grupos.length) {
    s.fase = 'apresentar';
    s.i = 0;
  } else {
    s.fase = 'fim';
    terminarLicao();
  }
}

function responder(texto, naoSei = false) {
  const s = estado.sessao;
  const item = s.atual;
  const r = naoSei
    ? { resultado: 'errado', esperado: item.de, motivo: null }
    : verificarResposta(texto, item.aceites);
  s.respondida = { ...r, texto };

  if (!(item.id in s.primeira)) s.primeira[item.id] = r.resultado;
  if (r.resultado === 'errado') s.fila.push(item); // volta no fim do grupo
  else s.passos++;

  // Falar ANTES de esperar pela base de dados: o iPhone só deixa falar
  // logo a seguir a um toque do utilizador.
  falar(item.de);
  mostrarLicao();

  bd.registarTentativa(item.id, { t: Date.now(), modo: 'escrita', sentido: 'pt-de', resultado: r.resultado })
    .catch((e) => console.error('Não consegui guardar a tentativa', e));
}

function terminarLicao() {
  const s = estado.sessao;
  const total = s.licao.itens.length;
  const resultados = Object.values(s.primeira);
  const primeira = resultados.filter((r) => r === 'certo').length;
  const quase = resultados.filter((r) => r === 'quase').length;
  s.resumo = { total, primeira, quase, erradas: total - primeira - quase };

  // Guarda em segundo plano (não bloqueia o ecrã).
  bd.lerMeta('licoes', {}).then((feitas) => {
    const antes = feitas[s.licao.id];
    feitas[s.licao.id] = {
      ultimaVez: Date.now(),
      total,
      primeira: Math.max(primeira, antes?.primeira ?? 0), // melhor resultado
      vezes: (antes?.vezes ?? 0) + 1,
    };
    return bd.guardarMeta('licoes', feitas);
  }).catch((e) => console.error('Não consegui guardar a lição', e));
}

function mostrarLicao() {
  const s = estado.sessao;
  const total = s.licao.itens.length * 2; // apresentar + escrever cada palavra
  const pct = Math.min(100, Math.round((s.passos / total) * 100));

  let corpo = '';
  if (s.fase === 'gramatica') corpo = htmlGramatica(s.licao.gramatica);
  else if (s.fase === 'apresentar') corpo = htmlApresentar(s);
  else if (s.fase === 'escrever') corpo = htmlEscrever(s);
  else corpo = htmlFim(s);

  ecra.innerHTML = `
    <header class="barra-licao">
      <button class="btn-icone" data-acao="sair" aria-label="Sair da lição">✕</button>
      <div class="progresso" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
        <div style="width:${pct}%"></div><span class="aviao" style="left:${pct}%" aria-hidden="true">✈</span>
      </div>
    </header>
    <section class="conteudo licao-corpo">${corpo}</section>`;

  if (s.fase === 'escrever' && !s.respondida) {
    const campo = document.getElementById('resposta');
    campo?.focus();
  } else {
    // Depois de responder, o botão "Continuar" fica com o foco (Enter continua).
    document.querySelector('[data-foco]')?.focus();
  }
}

function htmlGramatica(g) {
  // O texto da gramática vem dos nossos JSON e pode ter <b>...</b> de propósito.
  return `
    <div class="cartao gramatica">
      <p class="etiqueta">💡 Em 30 segundos</p>
      <h2>${esc(g.titulo)}</h2>
      <p>${g.texto}</p>
    </div>
    <button class="btn principal" data-acao="seguinte" data-foco>Percebi ›</button>`;
}

function htmlApresentar(s) {
  const item = s.grupos[s.g][s.i];
  bd.marcarVista(item.id).catch(() => {});
  return `
    <p class="etiqueta">Palavra nova · ${s.i + 1} de ${s.grupos[s.g].length}</p>
    <div class="cartao palavra">
      <p class="de grande">${alemaoHTML(item)}</p>
      ${item.genero ? `<p class="genero g-${item.genero}">${GENEROS[item.genero]}</p>` : ''}
      <p class="pt">${esc(item.pt)}</p>
      ${item.plural ? `<p class="plural">Plural: <span lang="de">${esc(item.plural)}</span></p>` : ''}
      ${cognatosHTML(item.cognatos)}
      ${item.nota ? `<p class="nota">${esc(item.nota)}</p>` : ''}
      ${verificarHTML(item)}
      ${botaoOuvir(item.de)}
    </div>
    <button class="btn principal" data-acao="seguinte" data-foco>Seguinte ›</button>`;
}

function htmlEscrever(s) {
  const item = s.atual;
  const r = s.respondida;
  const teclas = ['ä', 'ö', 'ü', 'ß'].map((c) =>
    `<button type="button" class="tecla" data-acao="tecla" data-ch="${c}">${c}</button>`).join('');

  return `
    <form class="escrever" data-form="resposta" autocomplete="off">
      <p class="etiqueta">Escreve em alemão</p>
      <p class="pt grande">${esc(item.pt)}</p>
      ${item.genero ? '<p class="dica">com o artigo: der, die ou das</p>' : ''}
      <input id="resposta" class="campo ${r ? r.resultado : ''}" type="text" lang="de"
        autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
        enterkeyhint="${r ? 'next' : 'done'}" aria-label="A tua resposta em alemão"
        value="${esc(r ? r.texto : '')}" ${r ? 'readonly' : ''}>
      ${r ? '' : `<div class="teclas">${teclas}<button type="button" class="tecla" data-acao="maiusculas" aria-label="Maiúsculas">⇧</button></div>`}
      ${r ? htmlFeedback(item, r) : `
        <div class="linha">
          <button type="button" class="btn fantasma" data-acao="nao-sei">Não sei</button>
          <button type="submit" class="btn principal">Verificar</button>
        </div>`}
    </form>`;
}

function htmlDiferencas(partes) {
  const html = partes.map((p) => {
    if (p.tipo === 'igual') return esc(p.texto);
    if (p.tipo === 'aMais') return `<del>${esc(p.texto)}</del>`;
    return `<ins>${esc(p.texto)}</ins>`;
  }).join('');
  return `<p class="diff" lang="de">${html}</p><p class="legenda"><del>a mais</del> <ins>em falta</ins></p>`;
}

function htmlFeedback(item, r) {
  let topo;
  if (r.resultado === 'certo') {
    const outraForma = r.esperado !== item.de ? `<p>Também se diz: <b>${alemaoHTML(item)}</b></p>` : '';
    topo = `<div class="feedback certo"><b>✓ Certo!</b>${outraForma}</div>`;
  } else if (r.resultado === 'quase') {
    topo = `
      <div class="feedback quase">
        <b>≈ Quase certo</b>
        <p>${esc(MOTIVOS[r.motivo] || '')}</p>
        ${r.diff ? htmlDiferencas(r.diff) : ''}
        <p>Forma certa: <b lang="de">${esc(r.esperado)}</b></p>
      </div>`;
  } else {
    topo = `
      <div class="feedback errado">
        <b>✗ Ainda não</b>
        ${r.motivo ? `<p>${esc(MOTIVOS[r.motivo])}</p>` : ''}
        ${r.texto && r.diff ? htmlDiferencas(r.diff) : ''}
        <p>Resposta certa: <b>${alemaoHTML(item)}</b></p>
        ${item.nota ? `<p class="nota">${esc(item.nota)}</p>` : ''}
        <p class="pequeno">Esta volta a aparecer no fim do grupo.</p>
      </div>`;
  }
  return `
    ${topo}
    <div class="linha">
      ${botaoOuvir(item.de)}
      <button type="submit" class="btn principal" data-foco>Continuar ›</button>
    </div>`;
}

function htmlFim(s) {
  const { total, primeira, quase, erradas } = s.resumo;
  const bonus = (s.licao.bonusSuico || []).map((b) => `
    <div class="cartao suico">
      <p class="de"><span class="ch">CH</span> <span lang="gsw">${esc(b.ch)}</span></p>
      <p class="pt">${esc(b.pt)}</p>
      ${b.nota ? `<p class="nota">${esc(b.nota)}</p>` : ''}
      ${verificarHTML(b)}
    </div>`).join('');

  return `
    <div class="cartao fim">
      <p class="grande">🛬 Aterragem!</p>
      <p>Terminaste <b>${esc(s.licao.titulo)}</b>.</p>
      <ul class="numeros">
        <li><b>${primeira}</b> certas à primeira</li>
        <li><b>${quase}</b> quase certas</li>
        <li><b>${erradas}</b> precisaram de nova tentativa</li>
      </ul>
      <p class="pequeno">Isto mostra como correu hoje, de um total de ${total} palavras. Uma palavra só conta como «sei mesmo» quando acertares nela em dias diferentes (as revisões chegam na próxima versão).</p>
    </div>
    ${bonus ? `<h2>Bónus suíço 🇨🇭</h2><p class="pequeno">Não é alemão padrão: é só para saberes o que vais ouvir em Zurique.</p>${bonus}` : ''}
    <button class="btn principal" data-acao="ir-inicio" data-foco>Voltar à rota</button>`;
}

// ======================================================================
// Ecrã: Definições
// ======================================================================

async function versaoApp() {
  const sw = navigator.serviceWorker?.controller;
  if (!sw) return '—';
  return new Promise((resolve) => {
    const canal = new MessageChannel();
    canal.port1.onmessage = (e) => resolve(e.data);
    sw.postMessage('versao', [canal.port2]);
    setTimeout(() => resolve('—'), 1000);
  });
}

async function mostrarDefinicoes() {
  estado.ecra = 'definicoes';
  const modo = modoInstalacao();
  const voz = estadoVoz();
  const persistente = await bd.armazenamentoPersistente();
  const ultimaCopia = await bd.lerMeta('ultimaCopia', 0);
  const versao = await versaoApp();

  const instalarHTML = {
    instalada: '<p>✓ Estás a usar a app instalada.</p>',
    botao: '<button class="btn principal" data-acao="instalar">📲 Instalar app</button>',
    ios: `
      <ol class="passos">
        <li>Abre esta página no <b>Safari</b>.</li>
        <li>Carrega em <b>Partilhar</b> (o quadrado com uma seta para cima).</li>
        <li>Escolhe <b>Adicionar ao ecrã principal</b>.</li>
        <li>Carrega em <b>Adicionar</b>. Depois abre a app pelo ícone.</li>
      </ol>`,
    indisponivel: `
      <p>Este browser não mostrou a opção de instalar. Experimenta:</p>
      <ul class="passos">
        <li>No computador: abre no <b>Chrome</b> ou no <b>Edge</b> e usa o ícone de instalar na barra de endereço.</li>
        <li>No Android: abre no <b>Chrome</b> → menu ⋮ → <b>Instalar app</b>.</li>
        <li>Se já instalaste, abre a app pelo ícone.</li>
      </ul>`,
  }[modo];

  let vozHTML;
  if (!voz.suportado) vozHTML = '<p>Este browser não tem voz. Experimenta o Chrome, o Edge ou o Safari.</p>';
  else if (voz.temAlemao) vozHTML = `<p>Voz alemã: <b>${esc(voz.nome)}</b></p>`;
  else {
    vozHTML = `<p>⚠ Não encontrei uma voz alemã neste dispositivo.</p>
      ${eIOS() ? '<p class="pequeno">No iPhone: Definições → Acessibilidade → Conteúdo falado → Vozes → Alemão, e descarrega uma voz. Depois fecha e volta a abrir a app.</p>' : '<p class="pequeno">Instala uma voz alemã nas definições de idioma do sistema e volta a abrir a app.</p>'}`;
  }

  ecra.innerHTML = `
    <header class="topo"><h1>Definições</h1></header>
    <section class="conteudo">
      <div class="cartao">
        <h2>Instalar a app</h2>
        ${instalarHTML}
      </div>

      <div class="cartao">
        <h2>Voz</h2>
        ${vozHTML}
        <div class="linha">
          ${botaoOuvir('Guten Tag! Willkommen an Bord.', '🔊 Testar voz')}
          <button class="btn fantasma" data-acao="alternar-falar">Voz automática: <b>${estado.falarAuto ? 'Ligado' : 'Desligado'}</b></button>
        </div>
      </div>

      <div class="cartao">
        <h2>Cópia de segurança</h2>
        <p class="pequeno">O teu progresso fica só neste dispositivo. Guarda uma cópia de vez em quando, por exemplo no iCloud Drive.</p>
        <p>Última cópia: <b>${ultimaCopia ? dataCurta(ultimaCopia) : 'nunca'}</b></p>
        <div class="linha">
          <button class="btn principal" data-acao="exportar">Exportar</button>
          <button class="btn fantasma" data-acao="importar">Importar</button>
          <input type="file" id="ficheiro-copia" accept=".json,application/json" hidden>
        </div>
        <p class="pequeno">Armazenamento protegido: ${persistente ? '✓ sim' : 'não (o browser pode apagar os dados se faltar espaço; faz cópias)'}</p>
      </div>

      <div class="cartao">
        <h2>Sobre</h2>
        <p class="pequeno">Versão ${esc(versao)}. Sem contas, sem servidor e sem publicidade. O progresso nunca sai do teu dispositivo, a não ser que o exportes.</p>
      </div>
    </section>
    ${navegacao('definicoes')}`;
}

// ======================================================================
// Eventos (um único sítio trata todos os botões)
// ======================================================================

function inserirTexto(texto) {
  const campo = document.getElementById('resposta');
  if (!campo || campo.readOnly) return;
  const ini = campo.selectionStart ?? campo.value.length;
  const fim = campo.selectionEnd ?? ini;
  campo.setRangeText(texto, ini, fim, 'end');
  campo.focus();
}

async function tratarAcao(el) {
  const acao = el.dataset.acao;
  switch (acao) {
    case 'ir-inicio': return mostrarInicio();
    case 'ir-definicoes': return mostrarDefinicoes();
    case 'licao': return comecarLicao(el.dataset.id);
    case 'seguinte': return avancar();
    case 'ouvir':
      if (!falar(el.dataset.texto)) aviso('Este browser não consegue falar.');
      return;
    case 'tecla': return inserirTexto(el.dataset.ch);
    case 'maiusculas': {
      // Troca ä↔Ä, ö↔Ö, ü↔Ü (o ß não tem maiúscula de uso comum)
      document.querySelectorAll('.tecla[data-ch]').forEach((t) => {
        if (t.dataset.ch === 'ß') return;
        const c = t.dataset.ch;
        t.dataset.ch = c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase();
        t.textContent = t.dataset.ch;
      });
      el.classList.toggle('ativo');
      document.getElementById('resposta')?.focus();
      return;
    }
    case 'nao-sei': return responder('', true);
    case 'sair':
      if (confirm('Sair da lição? As respostas que já deste ficam guardadas.')) return mostrarInicio();
      return;
    case 'instalar':
      if (await instalar()) aviso('✓ App instalada! Já a podes abrir pelo ícone.');
      return mostrarDefinicoes();
    case 'fechar-aviso-instalar':
      await bd.guardarMeta('fecharAvisoInstalar', true);
      return mostrarInicio();
    case 'alternar-falar':
      estado.falarAuto = !estado.falarAuto;
      await bd.guardarMeta('falarAuto', estado.falarAuto);
      return mostrarDefinicoes();
    case 'exportar': {
      const r = await exportarProgresso();
      if (r === 'ok') aviso('💾 Cópia criada.');
      return estado.ecra === 'definicoes' ? mostrarDefinicoes() : mostrarInicio();
    }
    case 'importar':
      document.getElementById('ficheiro-copia')?.click();
      return;
    default:
      console.warn('Ação desconhecida:', acao);
  }
}

function mostrarErro(erro) {
  console.error(erro);
  ecra.innerHTML = `
    <section class="conteudo">
      <div class="cartao">
        <h2>Ups, algo correu mal</h2>
        <p>${esc(erro.message || erro)}</p>
        <button class="btn principal" data-acao="ir-inicio">Voltar ao início</button>
      </div>
    </section>`;
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-acao]');
  if (!el) return;
  Promise.resolve(tratarAcao(el)).catch(mostrarErro);
});

// As teclas ä ö ü ß não devem tirar o foco da caixa (senão o teclado fecha).
['pointerdown', 'mousedown'].forEach((tipo) => document.addEventListener(tipo, (e) => {
  if (e.target.closest('.tecla')) e.preventDefault();
}));

document.addEventListener('submit', (e) => {
  e.preventDefault();
  const s = estado.sessao;
  if (!s || s.fase !== 'escrever') return;
  if (s.respondida) {
    proximaPergunta();
    mostrarLicao();
    falarPalavraApresentada();
    return;
  }
  const texto = document.getElementById('resposta').value;
  if (!texto.trim()) {
    aviso('Escreve a tua resposta, ou carrega em «Não sei».');
    return;
  }
  responder(texto);
});

document.addEventListener('change', async (e) => {
  if (e.target.id !== 'ficheiro-copia' || !e.target.files.length) return;
  try {
    const dados = await lerCopia(e.target.files[0]);
    const quando = dados.exportadoEm ? dataCurta(Date.parse(dados.exportadoEm)) : 'data desconhecida';
    if (confirm(`Importar a cópia de ${quando}? Isto SUBSTITUI o progresso atual deste dispositivo.`)) {
      await importarProgresso(dados);
      estado.falarAuto = await bd.lerMeta('falarAuto', true);
      aviso('✓ Progresso importado.');
    }
  } catch (erro) {
    aviso(`⚠ ${esc(erro.message)}`, 6000);
  }
  e.target.value = '';
  mostrarDefinicoes();
});

// ======================================================================
// Service worker: offline e atualização automática
// ======================================================================

function registarServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const jaTinhaVersao = !!navigator.serviceWorker.controller;
  let aRecarregar = false;

  navigator.serviceWorker.register('./sw.js').then((reg) => {
    // Procura versões novas quando a app volta a ficar visível e de hora a hora.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
  }).catch((e) => console.warn('Service worker não registado:', e));

  // Uma versão nova tomou conta da app.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!jaTinhaVersao || aRecarregar) return; // 1.ª instalação: nada a fazer
    if (estado.ecra === 'licao') {
      estado.atualizacaoPendente = true; // não interromper a lição
      aviso('✨ Há uma versão nova. Vai ser usada quando acabares esta lição.');
    } else {
      aRecarregar = true;
      location.reload();
    }
  });
}

// ======================================================================
// Arranque
// ======================================================================

async function iniciar() {
  iniciarVoz();
  registarServiceWorker();
  prepararInstalacao(() => {
    if (estado.ecra === 'inicio') mostrarInicio().catch(mostrarErro);
    else if (estado.ecra === 'definicoes') mostrarDefinicoes().catch(mostrarErro);
  });
  bd.pedirArmazenamentoPersistente().catch(() => {});
  estado.falarAuto = await bd.lerMeta('falarAuto', true);
  await mostrarInicio();
}

iniciar().catch(mostrarErro);
