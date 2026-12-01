// app.js — ecrãs e fluxo da DuoAlemão.
//
// Ecrãs:
//   início      → plano de voo (adiantado/atrasado), conselho do dia, voo do dia, lições
//   lição       → palavras novas: gramática, apresentar, escrever, fim
//   voo do dia  → revisões (repetição espaçada) com escrita, ditado e o jogo dos artigos
//   exame       → o que é o exame B2 e o plano até lá
//   definições  → data do exame, limite diário, lembrete, voz, cópia de segurança
// Os botões têm data-acao="..." e são tratados num único sítio (ver "Eventos").

import * as bd from './db.js';
import { carregarIndice, carregarLicao, infoLicao, carregarConselhos, todosItens } from './content.js';
import { verificarResposta, MOTIVOS } from './check.js';
import { iniciarVoz, falar, estadoVoz } from './speech.js';
import { prepararInstalacao, modoInstalacao, instalar, eIOS } from './install.js';
import { exportarProgresso, lerCopia, importarProgresso, entregarFicheiro, criarLembreteICS } from './backup.js';
import * as srs from './srs.js';
import * as plano from './plano.js';

const ecra = document.getElementById('app');
const TAMANHO_GRUPO = 4;          // palavras novas apresentadas de cada vez
const MAX_REVISOES = 20;          // revisões por voo do dia
const DIAS_LEMBRAR_COPIA = 7;
const XP = { certo: 10, quase: 5, errado: 0 };

const estado = {
  ecra: 'inicio',
  sessao: null,             // lição ou voo em curso
  atualizacaoPendente: false,
  ultimaAcao: 0,            // para contar o tempo de estudo
  cfg: null,                // definições e contadores guardados (ver carregarCfg)
};

// ======================================================================
// Utilidades
// ======================================================================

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

const sorteio = (lista) => lista[Math.floor(Math.random() * lista.length)];

function aviso(html, ms = 4000) {
  const t = document.getElementById('toast');
  t.innerHTML = html;
  t.hidden = false;
  clearTimeout(aviso.temporizador);
  aviso.temporizador = setTimeout(() => { t.hidden = true; }, ms);
}

const dataCurta = (ms) => new Date(ms).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' });
const mesAno = (ms) => new Date(ms).toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' });
const hojeTxt = () => srs.dia(Date.now());
const ontemTxt = () => srs.somarDias(hojeTxt(), -1);

const GENEROS = { m: 'masculino', f: 'feminino', n: 'neutro' };

/** Palavra alemã com cor por género (der azul, die vermelho, das verde). */
function alemaoHTML(item) {
  if (!item.genero) return `<span lang="de">${esc(item.de)}</span>`;
  const [artigo, ...resto] = item.de.split(' ');
  return `<span lang="de" class="g-${item.genero}"><span class="artigo">${esc(artigo)}</span> ${esc(resto.join(' '))}</span>`;
}

/** Só o substantivo, sem o artigo ("das Haus" → "Haus"). */
const semArtigo = (item) => item.de.split(' ').slice(1).join(' ');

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
    <button data-acao="ir-exame" class="${ativo === 'exame' ? 'ativo' : ''}"><span>🎯</span>Exame</button>
    <button data-acao="ir-definicoes" class="${ativo === 'definicoes' ? 'ativo' : ''}"><span>⚙️</span>Definições</button>
  </nav>`;

// Frases de incentivo (alemão correto, curto) para variar o "certo".
const ELOGIOS = ['Sehr gut!', 'Super!', 'Genau!', 'Toll!', 'Perfekt!', 'Richtig!', 'Klasse!'];

// ======================================================================
// Definições e contadores (guardados no dispositivo)
// ======================================================================

async function carregarCfg() {
  estado.cfg = {
    plano: await bd.lerMeta('plano', null),            // { inicio, exame } em ms
    limiteMin: await bd.lerMeta('limiteMin', 15),
    xp: await bd.lerMeta('xp', 0),
    dias: await bd.lerMeta('diasEstudados', []),       // ['AAAA-MM-DD', ...]
    tempo: await bd.lerMeta('tempoHoje', { dia: '', segundos: 0 }),
    lembreteHora: await bd.lerMeta('lembreteHora', '18:00'),
    falarAuto: await bd.lerMeta('falarAuto', true),
  };
}

/** Segundos estudados hoje. */
function segundosHoje() {
  const t = estado.cfg.tempo;
  return t.dia === hojeTxt() ? t.segundos : 0;
}

const missaoCumprida = () => segundosHoje() >= estado.cfg.limiteMin * 60;

/**
 * Conta tempo, dias seguidos e XP depois de cada resposta.
 * Devolve o XP ganho (0 depois do limite diário: podes continuar, mas sem XP).
 */
function contarEstudo(resultado) {
  const cfg = estado.cfg;
  const agora = Date.now();
  const hoje = hojeTxt();
  const antesCumprida = missaoCumprida();

  // tempo: soma o intervalo desde a última ação (no máximo 60 s, para não contar pausas)
  const delta = estado.ultimaAcao ? Math.min(60, (agora - estado.ultimaAcao) / 1000) : 10;
  estado.ultimaAcao = agora;
  cfg.tempo = { dia: hoje, segundos: segundosHoje() + delta };

  if (!cfg.dias.includes(hoje)) cfg.dias = [...cfg.dias.slice(-400), hoje];

  const ganho = antesCumprida ? 0 : XP[resultado];
  cfg.xp += ganho;

  if (!antesCumprida && missaoCumprida()) {
    aviso('🎯 <b>Missão cumprida!</b> Já fizeste os teus minutos de hoje. Podes continuar, mas já sem XP. Até amanhã! ✈', 6000);
  }

  Promise.all([
    bd.guardarMeta('tempoHoje', cfg.tempo),
    bd.guardarMeta('diasEstudados', cfg.dias),
    bd.guardarMeta('xp', cfg.xp),
  ]).catch((e) => console.error('Não consegui guardar o progresso do dia', e));
  return ganho;
}

/** Guarda uma resposta. Escrita e ditado contam para a repetição espaçada. */
function guardarResposta(item, resultado, modo, sentido = 'pt-de') {
  const t = Date.now();
  const alterar = srs.MODOS_MEMORIA.includes(modo) ? (f) => srs.atualizar(f, resultado, t) : null;
  bd.registarTentativa(item.id, { t, modo, sentido, resultado }, alterar)
    .catch((e) => console.error('Não consegui guardar a tentativa', e));
  return contarEstudo(resultado);
}

// ======================================================================
// Ecrã: Início
// ======================================================================

/** Texto e estilo do cartão "plano de voo". */
function htmlPlano(dominadas) {
  const p = estado.cfg.plano;
  if (!p) {
    // Sugestão: daqui a 4 anos e meio
    const sugestao = new Date(Date.now() + 4.5 * 365.25 * 864e5);
    const valor = `${sugestao.getFullYear()}-${String(sugestao.getMonth() + 1).padStart(2, '0')}`;
    return `
      <div class="cartao plano">
        <p class="etiqueta">🧭 Plano de voo</p>
        <h2>Quando queres fazer o exame B2?</h2>
        <p class="pequeno">Com esta data, a app diz-te se estás adiantado ou atrasado. Fica guardada só neste dispositivo.</p>
        <div class="linha">
          <input type="month" id="data-exame" class="campo pequeno" value="${valor}" aria-label="Mês do exame">
          <button class="btn principal" data-acao="guardar-exame">Definir destino</button>
        </div>
      </div>`;
  }

  const e = plano.estadoPlano({ dominadas, inicioMs: p.inicio, exameMs: p.exame, agoraMs: Date.now() });
  const prox = e.proxima;
  const msg = {
    'adiantado': `🚀 <b>Adiantado!</b> Tens ${e.diferenca} palavras a mais do que o plano. Continua, mas sem saltar as revisões.`,
    'em-dia': '✅ <b>Em rota.</b> Estás onde devias estar. Mantém o voo do dia.',
    'atrasado': `⏳ <b>Um pouco atrasado.</b> Faltam ${-e.diferenca} palavras para estares em dia. Faz o voo do dia e uma lição nova esta semana.`,
    'muito-atrasado': `🧭 <b>Saíste da rota, mas dá para recuperar.</b> Precisas de cerca de ${e.porSemana} palavras novas por semana. Começa com 5 minutos por dia.`,
  }[e.ritmo];

  const alvo = prox ? prox.palavras : plano.ESCALAS[plano.ESCALAS.length - 1].palavras;
  const pct = Math.min(100, Math.round((dominadas / alvo) * 100));
  const pctEsperado = Math.min(100, Math.round((e.esperadas / alvo) * 100));

  return `
    <div class="cartao plano ${e.ritmo}">
      <p class="etiqueta">🧭 Plano de voo · faltam ${e.diasAteExame} dias</p>
      <p>${msg}</p>
      ${prox ? `
        <p class="pequeno">Próxima escala: <b>${prox.nivel} · ${prox.cidade}</b> até ${mesAno(prox.data)} (${prox.palavras} palavras).</p>
        <div class="barra-plano" aria-label="Palavras dominadas ${dominadas} de ${alvo}">
          <div style="width:${pct}%"></div>
          <span class="marca" style="left:${pctEsperado}%" title="Onde devias estar"></span>
        </div>
        <p class="legenda">${dominadas} dominadas · a marca é onde devias estar hoje (${e.esperadas})</p>` : '<p>🛬 Chegaste a Zurique!</p>'}
      <p class="legenda">Estimativa: mede vocabulário que sabes mesmo. O exame também mede ler, ouvir, escrever e falar.</p>
    </div>`;
}

/** Conselho do dia (muda todos os dias), ou um aviso se estiveres parado. */
async function htmlConselho() {
  const { conselhos } = await carregarConselhos();
  const n = Math.floor(Date.now() / 864e5);
  const c = conselhos[n % conselhos.length];
  return `
    <div class="cartao conselho">
      <p class="etiqueta">👨‍✈️ Conselho do comandante</p>
      <b>${esc(c.titulo)}</b>
      <p>${c.texto}</p>
    </div>`;
}

async function mostrarInicio() {
  if (estado.atualizacaoPendente) { location.reload(); return; }
  estado.ecra = 'inicio';
  estado.sessao = null;

  const [indice, feitas, fichas, itens] = await Promise.all([
    carregarIndice(), bd.lerMeta('licoes', {}), bd.todasPalavras(), todosItens(),
  ]);
  const fichasValidas = fichas.filter((f) => itens.has(f.id));
  const dominadas = fichasValidas.filter(srs.dominada).length;
  const vistas = fichasValidas.length;
  const nDevidas = srs.devidas(fichasValidas, hojeTxt()).length;
  const cfg = estado.cfg;
  const seguidos = plano.diasSeguidos(cfg.dias, hojeTxt(), ontemTxt());
  const nivelAtual = indice.niveis[0]; // por agora só há A1

  // Parado há uns dias? Aviso simpático.
  let regresso = '';
  const ultimo = cfg.dias[cfg.dias.length - 1];
  if (ultimo && ultimo < ontemTxt()) {
    const dias = Math.round((new Date(`${hojeTxt()}T12:00`) - new Date(`${ultimo}T12:00`)) / 864e5);
    regresso = `
      <div class="cartao-aviso">👋 Há ${dias} dias que não voas. Não faz mal: um voo de 5 minutos chega para voltares à rota.</div>`;
  }

  // Botão principal: revisões, ou a próxima lição, ou descanso.
  const proximaLicao = nivelAtual.licoes.find((l) => !feitas[l.id]);
  let principal;
  if (nDevidas > 0) {
    principal = `<button class="btn principal enorme" data-acao="voo">✈ Voo do dia · ${Math.min(nDevidas, MAX_REVISOES)} revisões</button>`;
  } else if (proximaLicao) {
    principal = `<button class="btn principal enorme" data-acao="licao" data-id="${esc(proximaLicao.id)}">🛫 Nova lição: ${esc(proximaLicao.titulo)}</button>`;
  } else {
    principal = '<div class="cartao-aviso">✓ Sem revisões para hoje e todas as lições feitas. Novas lições chegam em breve!</div>';
  }

  const minutos = Math.floor(segundosHoje() / 60);
  const pctMissao = Math.min(100, Math.round((segundosHoje() / (cfg.limiteMin * 60)) * 100));

  // Cartões suaves: instalar a app e cópia de segurança.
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
  if (vistas && Date.now() - ultimaCopia > DIAS_LEMBRAR_COPIA * 864e5) {
    cartoes += `
      <div class="cartao-aviso">
        <span>💾 Faz uma cópia de segurança do teu progresso.</span>
        <div class="linha"><button class="btn pequeno" data-acao="exportar">Fazer cópia agora</button></div>
      </div>`;
  }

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

  ecra.innerHTML = `
    <header class="topo">
      <div class="topo-linha">
        <h1>DuoAlemão <span aria-hidden="true">✈</span></h1>
        <div class="contadores">
          <span title="Dias seguidos">🔥 ${seguidos}</span>
          <span title="Pontos de experiência">⭐ ${cfg.xp}</span>
        </div>
      </div>
      <p class="sub">Lisboa → Zurique · rumo ao exame B2</p>
    </header>
    <section class="conteudo">
      ${regresso}
      ${htmlPlano(dominadas)}
      ${principal}
      <div class="missao">
        <span>${missaoCumprida() ? '🎯 Missão de hoje cumprida!' : `Missão de hoje: ${minutos} de ${cfg.limiteMin} min`}</span>
        <div class="barra-missao"><div style="width:${pctMissao}%"></div></div>
      </div>
      ${await htmlConselho()}
      ${cartoes}

      <div class="cartao numeros-honestos">
        <div><b>${dominadas}</b><small>sei mesmo</small></div>
        <div><b>${vistas}</b><small>vistas</small></div>
        <div><b>${nDevidas}</b><small>para rever</small></div>
      </div>
      <div class="competencias" aria-label="As 4 partes do exame">
        <span class="sim">✍️ Escrever</span>
        <span class="sim">🎧 Ouvir</span>
        <span class="breve">📖 Ler <small>em breve</small></span>
        <span class="breve">🗣 Falar <small>em breve</small></span>
      </div>

      <ol class="rota" aria-label="Rota de níveis">${rota}</ol>
      <h2>${esc(nivelAtual.id)} · ${esc(nivelAtual.escala)} <small>Lições de palavras novas</small></h2>
      <div class="lista-licoes">${licoes}</div>
    </section>
    ${navegacao('inicio')}`;
}

// ======================================================================
// Ecrã: Lição (palavras novas)
// ======================================================================
//
// Fases: gramatica → (apresentar → escrever) por cada grupo de 4 → fim

async function comecarLicao(id) {
  const info = await infoLicao(id);
  if (!info) throw new Error('Lição não encontrada.');
  const licao = await carregarLicao(info.ficheiro);
  estado.sessao = {
    tipo: 'licao',
    licao,
    grupos: emGrupos(licao.itens, TAMANHO_GRUPO),
    g: 0,
    i: 0,
    fase: licao.gramatica ? 'gramatica' : 'apresentar',
    fila: [],
    atual: null,
    modo: 'escrita',
    respondida: null,
    primeira: {},
    passos: 0,
    xp: 0,
    seguidas: 0,
  };
  estado.ecra = 'licao';
  estado.ultimaAcao = Date.now();
  mostrarLicao();
  falarPalavraApresentada();
}

function itemApresentado() {
  const s = estado.sessao;
  return s && s.tipo === 'licao' && s.fase === 'apresentar' ? s.grupos[s.g][s.i] : null;
}

function falarPalavraApresentada() {
  const item = itemApresentado();
  if (item && estado.cfg.falarAuto) falar(item.de);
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
      proximaPerguntaLicao();
    }
  }
  mostrarLicao();
  falarPalavraApresentada();
}

function proximaPerguntaLicao() {
  const s = estado.sessao;
  s.respondida = null;
  if (s.fila.length) {
    s.atual = s.fila.shift();
    return;
  }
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

/** Responde à pergunta atual (lição ou voo do dia). */
function responder(texto, naoSei = false) {
  const s = estado.sessao;
  const item = s.atual;
  const r = naoSei
    ? { resultado: 'errado', esperado: item.de, motivo: null }
    : verificarResposta(texto, item.aceites);
  s.respondida = { ...r, texto };
  s.seguidas = r.resultado === 'certo' ? s.seguidas + 1 : 0;

  if (s.tipo === 'licao') {
    if (!(item.id in s.primeira)) s.primeira[item.id] = r.resultado;
    if (r.resultado === 'errado') s.fila.push(item); // volta no fim do grupo
    else s.passos++;
  } else {
    s.resumo[r.resultado]++;
    if (r.resultado === 'errado' && !s.repetidas.has(item.id)) {
      s.repetidas.add(item.id);
      s.fila.push({ tipo: 'pergunta', item, modo: 'escrita' }); // uma nova tentativa no fim
    }
  }

  // Falar ANTES de esperar pela base de dados: o iPhone só deixa falar logo a seguir a um toque.
  falar(item.de);
  s.xp += guardarResposta(item, r.resultado, s.modo);
  mostrarSessao();
}

function terminarLicao() {
  const s = estado.sessao;
  const total = s.licao.itens.length;
  const resultados = Object.values(s.primeira);
  const primeira = resultados.filter((r) => r === 'certo').length;
  const quase = resultados.filter((r) => r === 'quase').length;
  s.resumo = { total, primeira, quase, erradas: total - primeira - quase };

  bd.lerMeta('licoes', {}).then((feitas) => {
    const antes = feitas[s.licao.id];
    feitas[s.licao.id] = {
      ultimaVez: Date.now(),
      total,
      primeira: Math.max(primeira, antes?.primeira ?? 0),
      vezes: (antes?.vezes ?? 0) + 1,
    };
    return bd.guardarMeta('licoes', feitas);
  }).catch((e) => console.error('Não consegui guardar a lição', e));
}

function barraTopo(pct) {
  return `
    <header class="barra-licao">
      <button class="btn-icone" data-acao="sair" aria-label="Sair">✕</button>
      <div class="progresso" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
        <div style="width:${pct}%"></div><span class="aviao" style="left:${pct}%" aria-hidden="true">✈</span>
      </div>
    </header>`;
}

function mostrarSessao() {
  if (estado.sessao.tipo === 'licao') mostrarLicao();
  else mostrarVoo();
}

function mostrarLicao() {
  const s = estado.sessao;
  const total = s.licao.itens.length * 2;
  const pct = Math.min(100, Math.round((s.passos / total) * 100));

  let corpo;
  if (s.fase === 'gramatica') corpo = htmlGramatica(s.licao.gramatica);
  else if (s.fase === 'apresentar') corpo = htmlApresentar(s);
  else if (s.fase === 'escrever') corpo = htmlPergunta(s);
  else corpo = htmlFimLicao(s);

  ecra.innerHTML = `${barraTopo(pct)}<section class="conteudo licao-corpo">${corpo}</section>`;
  focar(s);
}

function focar(s) {
  if (s.atual && !s.respondida && !s.atual.tipo) document.getElementById('resposta')?.focus();
  else document.querySelector('[data-foco]')?.focus();
}

function htmlGramatica(g) {
  // O texto vem dos nossos JSON e pode ter <b>...</b> de propósito.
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

/** Pergunta de escrita (PT → DE) ou ditado (ouvir → escrever). */
function htmlPergunta(s) {
  const item = s.atual;
  const r = s.respondida;
  const ditado = s.modo === 'ditado';
  const teclas = ['ä', 'ö', 'ü', 'ß'].map((c) =>
    `<button type="button" class="tecla" data-acao="tecla" data-ch="${c}">${c}</button>`).join('');

  const pedido = ditado
    ? `<p class="etiqueta">🎧 Ditado · ouve e escreve</p>
       <div class="ditado">${botaoOuvir(item.de, '🔊 Ouvir outra vez')}
       <button type="button" class="btn-ouvir" data-acao="ouvir-devagar" data-texto="${esc(item.de)}">🐢 Devagar</button></div>
       ${r ? `<p class="pt">${esc(item.pt)}</p>` : ''}`
    : `<p class="etiqueta">✍️ Escreve em alemão</p>
       <p class="pt grande">${esc(item.pt)}</p>
       ${item.genero ? '<p class="dica">com o artigo: der, die ou das</p>' : ''}`;

  return `
    <form class="escrever" data-form="resposta" autocomplete="off">
      ${pedido}
      <input id="resposta" class="campo ${r ? r.resultado : ''}" type="text" lang="de"
        autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
        enterkeyhint="${r ? 'next' : 'done'}" aria-label="A tua resposta em alemão"
        value="${esc(r ? r.texto : '')}" ${r ? 'readonly' : ''}>
      ${r ? '' : `<div class="teclas">${teclas}<button type="button" class="tecla" data-acao="maiusculas" aria-label="Maiúsculas">⇧</button></div>`}
      ${r ? htmlFeedback(item, r, s) : `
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

/** Dica de género para um substantivo (regras de terminação), ou ''. */
function dicaGenero(item) {
  const regras = estado.regrasGenero || [];
  const palavra = semArtigo(item).toLowerCase();
  const r = regras.find((x) => x.fim.some((f) => palavra.endsWith(f)));
  if (r) return `💡 ${r.texto}`;
  return '💡 Truque: imagina a palavra com a cor do género. Azul = der, vermelho = die, verde = das.';
}

function htmlFeedback(item, r, s) {
  let topo;
  if (r.resultado === 'certo') {
    const outraForma = r.esperado !== item.de ? `<p>Também se diz: <b>${alemaoHTML(item)}</b></p>` : '';
    const serie = s.seguidas >= 5 ? ' 🚀 5 seguidas! Velocidade de cruzeiro.'
      : s.seguidas >= 3 ? ` 🔥 ${s.seguidas} seguidas!` : '';
    topo = `<div class="feedback certo"><b>✓ ${sorteio(ELOGIOS)}</b>${serie}${outraForma}</div>`;
  } else if (r.resultado === 'quase') {
    topo = `
      <div class="feedback quase">
        <b>≈ Quase certo</b>
        <p>${esc(MOTIVOS[r.motivo] || '')}</p>
        ${r.diff ? htmlDiferencas(r.diff) : ''}
        <p>Forma certa: <b lang="de">${esc(r.esperado)}</b></p>
      </div>`;
  } else {
    const problemaArtigo = r.motivo === 'artigo-errado' || r.motivo === 'falta-artigo';
    topo = `
      <div class="feedback errado">
        <b>✗ Ainda não</b>
        ${r.motivo ? `<p>${esc(MOTIVOS[r.motivo])}</p>` : ''}
        ${r.texto && r.diff ? htmlDiferencas(r.diff) : ''}
        <p>Resposta certa: <b>${alemaoHTML(item)}</b></p>
        ${problemaArtigo && item.genero ? `<p class="nota">${esc(dicaGenero(item))}</p>` : ''}
        ${item.nota ? `<p class="nota">${esc(item.nota)}</p>` : ''}
        <p class="pequeno">Vais vê-la outra vez daqui a pouco.</p>
      </div>`;
  }
  return `
    ${topo}
    <div class="linha">
      ${botaoOuvir(item.de)}
      <button type="submit" class="btn principal" data-foco>Continuar ›</button>
    </div>`;
}

function htmlFimLicao(s) {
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
      <p>Terminaste <b>${esc(s.licao.titulo)}</b>. ${s.xp ? `+${s.xp} ⭐` : ''}</p>
      <ul class="numeros">
        <li><b>${primeira}</b> certas à primeira</li>
        <li><b>${quase}</b> quase certas</li>
        <li><b>${erradas}</b> precisaram de nova tentativa</li>
      </ul>
      <p class="pequeno">Estas ${total} palavras voltam no «voo do dia» a partir de amanhã. Só contam como «sei mesmo» quando acertares em 3 dias diferentes, a escrever e de ouvido.</p>
    </div>
    ${bonus ? `<h2>Bónus suíço 🇨🇭</h2><p class="pequeno">Não é alemão padrão: é só para saberes o que vais ouvir em Zurique.</p>${bonus}` : ''}
    <button class="btn principal" data-acao="ir-inicio" data-foco>Voltar à rota</button>`;
}

// ======================================================================
// Ecrã: Voo do dia (revisões variadas)
// ======================================================================

async function comecarVoo() {
  const [itens, fichas] = await Promise.all([todosItens(), bd.todasPalavras()]);
  const validas = fichas.filter((f) => itens.has(f.id));
  const lista = srs.devidas(validas, hojeTxt()).slice(0, MAX_REVISOES);
  if (!lista.length) {
    aviso('✓ Não tens revisões para hoje.');
    return mostrarInicio();
  }
  const temVoz = estadoVoz().suportado;
  const fila = baralhar(lista).map((f) => ({ tipo: 'pergunta', item: itens.get(f.id), modo: srs.proximoModo(f, temVoz) }));

  // Mini-jogo "Apanha o artigo" a cada 5 perguntas, com substantivos que já viste.
  const vistos = new Set(validas.map((f) => f.id));
  const nomes = baralhar([...itens.values()].filter((i) => i.genero && vistos.has(i.id)));
  if (nomes.length >= 3) {
    for (let pos = 5, k = 0; pos <= fila.length; pos += 6, k += 3) {
      const tres = [0, 1, 2].map((j) => nomes[(k + j) % nomes.length]);
      fila.splice(pos, 0, { tipo: 'artigo', itens: tres, i: 0, acertos: 0, escolha: null });
    }
  }

  estado.sessao = {
    tipo: 'voo',
    fila,
    total: fila.length,
    feitos: 0,
    atual: null,
    entrada: null,
    modo: 'escrita',
    respondida: null,
    resumo: { certo: 0, quase: 0, errado: 0 },
    repetidas: new Set(),
    xp: 0,
    seguidas: 0,
    fim: false,
  };
  estado.ecra = 'licao';
  estado.ultimaAcao = Date.now();
  proximaVoo();
  mostrarVoo();
  falarSeDitado();
}

function proximaVoo() {
  const s = estado.sessao;
  s.respondida = null;
  if (s.entrada) s.feitos++;
  s.entrada = s.fila.shift() || null;
  if (!s.entrada) { s.fim = true; s.atual = null; return; }
  if (s.entrada.tipo === 'pergunta') {
    s.atual = s.entrada.item;
    s.modo = s.entrada.modo;
  } else {
    s.atual = null; // mini-jogo
  }
}

function falarSeDitado() {
  const s = estado.sessao;
  if (s && s.tipo === 'voo' && s.atual && s.modo === 'ditado' && !s.respondida) falar(s.atual.de);
}

function mostrarVoo() {
  const s = estado.sessao;
  const pct = Math.min(100, Math.round((s.feitos / Math.max(1, s.total + s.repetidas.size)) * 100));
  let corpo;
  if (s.fim) corpo = htmlFimVoo(s);
  else if (s.entrada.tipo === 'artigo') corpo = htmlJogoArtigo(s.entrada);
  else corpo = htmlPergunta(s);
  ecra.innerHTML = `${barraTopo(s.fim ? 100 : pct)}<section class="conteudo licao-corpo">${corpo}</section>`;
  focar(s);
}

/** Mini-jogo: aparece o substantivo, escolhes der, die ou das. */
function htmlJogoArtigo(j) {
  const item = j.itens[j.i];
  const escolhido = j.escolha;
  const botoes = ['der', 'die', 'das'].map((a) => {
    let cls = 'artigo-btn';
    if (escolhido) {
      if (a === item.de.split(' ')[0]) cls += ` certo g-${item.genero}`;
      else if (a === escolhido) cls += ' errado';
    }
    return `<button class="${cls}" data-acao="artigo" data-artigo="${a}" ${escolhido ? 'disabled' : ''}>${a}</button>`;
  }).join('');
  const acertou = escolhido && escolhido === item.de.split(' ')[0];
  return `
    <p class="etiqueta">🎮 Mini-jogo · Apanha o artigo · ${j.i + 1} de ${j.itens.length}</p>
    <div class="cartao palavra">
      <p class="de grande" lang="de">${escolhido ? alemaoHTML(item) : esc(semArtigo(item))}</p>
      <p class="pt">${esc(item.pt)}</p>
    </div>
    <div class="artigos">${botoes}</div>
    ${escolhido ? `
      <div class="feedback ${acertou ? 'certo' : 'errado'}">
        <b>${acertou ? `✓ ${sorteio(ELOGIOS)}` : '✗ Não é esse'}</b>
        ${acertou ? '' : `<p class="nota">${esc(dicaGenero(item))}</p>`}
      </div>
      <button class="btn principal" data-acao="artigo-seguinte" data-foco>Continuar ›</button>` : ''}`;
}

function htmlFimVoo(s) {
  const { certo, quase, errado } = s.resumo;
  return `
    <div class="cartao fim">
      <p class="grande">🛬 Voo do dia concluído!</p>
      <p>${s.xp ? `+${s.xp} ⭐` : 'Sem XP extra hoje (missão já cumprida), mas o treino conta na mesma!'}</p>
      <ul class="numeros">
        <li><b>${certo}</b> certas</li>
        <li><b>${quase}</b> quase certas</li>
        <li><b>${errado}</b> para rever amanhã</li>
      </ul>
      <p class="pequeno">As que acertaste só voltam daqui a uns dias. As que falhaste voltam amanhã.</p>
    </div>
    <button class="btn principal" data-acao="ir-inicio" data-foco>Voltar à rota</button>`;
}

// ======================================================================
// Ecrã: Exame
// ======================================================================

function mostrarExame() {
  estado.ecra = 'exame';
  const p = estado.cfg.plano;
  const escalas = p ? plano.datasEscalas(p.inicio, p.exame) : null;
  const linhaTempo = escalas ? escalas.map((e) => `
      <li><b>${e.nivel} · ${e.cidade}</b> até ${mesAno(e.data)} <small>(~${e.palavras} palavras)</small></li>`).join('')
    : '<li>Define a data do exame no início (Rota) para veres as tuas datas.</li>';

  ecra.innerHTML = `
    <header class="topo"><h1>O exame B2 🎯</h1><p class="sub">O que tens de passar e como lá chegar</p></header>
    <section class="conteudo">
      <div class="cartao">
        <h2>O que a SWISS pede</h2>
        <p>Para o curso de piloto da SWISS (European Flight Academy), a página oficial pede <b>alemão pelo menos B2</b> e <b>inglês B2</b>.</p>
        <div class="verificar">⚠ A página não diz que certificado de alemão aceitam. Antes de te inscreveres num exame, pergunta à European Flight Academy se aceitam o Goethe-Zertifikat B2 (ou telc/ÖSD).</div>
      </div>

      <div class="cartao">
        <h2>Goethe-Zertifikat B2: as 4 partes</h2>
        <ul class="partes">
          <li><b>📖 Lesen (ler)</b>: artigos, comentários, fóruns e regras. Tens de encontrar a ideia principal e os pormenores.</li>
          <li><b>🎧 Hören (ouvir), cerca de 40 min</b>: entrevistas, palestras, conversas, rádio.</li>
          <li><b>✍️ Schreiben (escrever), 75 min</b>: um texto de opinião num fórum e uma mensagem formal.</li>
          <li><b>🗣 Sprechen (falar), cerca de 15 min, a pares</b>: uma apresentação curta e uma discussão com outro candidato.</li>
        </ul>
        <p class="pequeno">Podes fazer as 4 partes juntas ou em separado. ⚠ Não encontrei a nota mínima oficial; confirma no site do Goethe-Institut.</p>
      </div>

      <div class="cartao">
        <h2>A tua rota até ao exame</h2>
        <ol class="passos">${linhaTempo}</ol>
        <p class="pequeno">Estimativa. O Goethe-Institut fala em cerca de 450 a 600 horas de estudo até ao B2, com professor.</p>
      </div>

      <div class="cartao">
        <h2>O que a app treina (e o que não)</h2>
        <ul class="passos">
          <li>✅ <b>Vocabulário e escrita</b> de palavras e frases, com repetição espaçada.</li>
          <li>✅ <b>Ouvir</b> com ditado (voz do telemóvel).</li>
          <li>🔜 <b>Ler e escrever textos</b> como no exame (próximas versões).</li>
          <li>❌ <b>Falar com pessoas</b>: a app não substitui isso.</li>
        </ul>
      </div>

      <div class="cartao">
        <h2>Fora da app (muito importante)</h2>
        <ul class="passos">
          <li>🎧 Áudio de pessoas reais: o curso grátis <b>«Nicos Weg»</b> da Deutsche Welle (dw.com), do A1 ao B1.</li>
          <li>🗣 Mais tarde, um curso com professor ou um parceiro de conversa (tandem).</li>
          <li>📝 No último ano: modelos de exame (o Goethe-Institut tem materiais de treino no site).</li>
          <li>✈ Não te esqueças do <b>inglês</b>: a SWISS também pede B2.</li>
        </ul>
      </div>
    </section>
    ${navegacao('exame')}`;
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

const valorMes = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

async function mostrarDefinicoes() {
  estado.ecra = 'definicoes';
  const cfg = estado.cfg;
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
      ${eIOS() ? '<p class="pequeno">No iPhone: Definições → Acessibilidade → Conteúdo falado → Vozes → Alemão, e descarrega uma voz. Depois fecha e volta a abrir a app.</p>'
        : '<p class="pequeno">No Windows: Definições → Hora e idioma → Idioma e região → Adicionar idioma → Deutsch (Deutschland), com «Voz» ligada. Depois fecha e volta a abrir o browser.</p>'}`;
  }

  const limites = [10, 15, 20, 30].map((m) =>
    `<option value="${m}" ${m === cfg.limiteMin ? 'selected' : ''}>${m} minutos</option>`).join('');

  ecra.innerHTML = `
    <header class="topo"><h1>Definições</h1></header>
    <section class="conteudo">
      <div class="cartao">
        <h2>🧭 Plano de voo</h2>
        <label class="pequeno" for="data-exame">Mês em que queres fazer o exame B2</label>
        <div class="linha">
          <input type="month" id="data-exame" class="campo pequeno" value="${cfg.plano ? valorMes(cfg.plano.exame) : ''}">
          <button class="btn principal" data-acao="guardar-exame">Guardar</button>
        </div>
        ${cfg.plano ? `<p class="pequeno">Plano começado em ${dataCurta(cfg.plano.inicio)}.</p>` : ''}
        <label class="pequeno" for="limite">Missão diária</label>
        <select id="limite" class="campo pequeno" data-mudar="limite">${limites}</select>
      </div>

      <div class="cartao">
        <h2>⏰ Lembrete diário</h2>
        <p class="pequeno">Sem servidor, a app não consegue mandar notificações sozinha. Em vez disso, cria um lembrete no calendário do telemóvel. Toca todos os dias à hora que escolheres.</p>
        <div class="linha">
          <input type="time" id="hora-lembrete" class="campo pequeno" value="${esc(cfg.lembreteHora)}">
          <button class="btn principal" data-acao="lembrete">📅 Pôr no calendário</button>
        </div>
        <details class="pequeno">
          <summary>No iPhone também dá com a app Atalhos</summary>
          <ol class="passos">
            <li>Abre a app <b>Atalhos</b> → <b>Automação</b> → <b>Nova automação</b>.</li>
            <li>Escolhe <b>Hora do dia</b>, põe a hora e <b>Executar imediatamente</b>.</li>
            <li>Adiciona a ação <b>Mostrar notificação</b> com o texto «✈ Hora do voo de alemão».</li>
          </ol>
          <p>⚠ Os nomes dos menus podem variar com a versão do iOS.</p>
        </details>
      </div>

      <div class="cartao">
        <h2>Instalar a app</h2>
        ${instalarHTML}
      </div>

      <div class="cartao">
        <h2>Voz</h2>
        ${vozHTML}
        <div class="linha">
          ${botaoOuvir('Guten Tag! Willkommen an Bord.', '🔊 Testar voz')}
          <button class="btn fantasma" data-acao="alternar-falar">Voz automática: <b>${cfg.falarAuto ? 'Ligada' : 'Desligada'}</b></button>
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

async function guardarDataExame() {
  const v = document.getElementById('data-exame')?.value;
  if (!v) { aviso('Escolhe o mês do exame.'); return; }
  const [a, m] = v.split('-').map(Number);
  const exame = new Date(a, m - 1, 15).getTime();
  if (exame < Date.now() + 30 * 864e5) { aviso('Escolhe uma data com pelo menos um mês de distância.'); return; }
  // O início é o dia em que começaste a usar a app (ou hoje).
  const fichas = await bd.todasPalavras();
  const primeira = fichas.reduce((min, f) => Math.min(min, f.primeiraVez || Infinity), Infinity);
  const inicio = estado.cfg.plano?.inicio ?? (Number.isFinite(primeira) ? primeira : Date.now());
  estado.cfg.plano = { inicio, exame };
  await bd.guardarMeta('plano', estado.cfg.plano);
  aviso(`🧭 Destino definido: exame em ${mesAno(exame)}.`);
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

function escolherArtigo(artigo) {
  const s = estado.sessao;
  const j = s.entrada;
  const item = j.itens[j.i];
  j.escolha = artigo;
  const certo = artigo === item.de.split(' ')[0];
  if (certo) j.acertos++;
  falar(item.de);
  s.xp += guardarResposta(item, certo ? 'certo' : 'errado', 'artigo');
  mostrarVoo();
}

function artigoSeguinte() {
  const s = estado.sessao;
  const j = s.entrada;
  j.i++;
  j.escolha = null;
  if (j.i >= j.itens.length) {
    aviso(`🎮 ${j.acertos} de ${j.itens.length} artigos certos!`, 2500);
    proximaVoo();
  }
  mostrarVoo();
  falarSeDitado();
}

async function tratarAcao(el) {
  const acao = el.dataset.acao;
  switch (acao) {
    case 'ir-inicio': return mostrarInicio();
    case 'ir-exame': return mostrarExame();
    case 'ir-definicoes': return mostrarDefinicoes();
    case 'licao': return comecarLicao(el.dataset.id);
    case 'voo': return comecarVoo();
    case 'seguinte': return avancar();
    case 'ouvir':
      if (!falar(el.dataset.texto)) aviso('Este browser não consegue falar.');
      document.getElementById('resposta')?.focus();
      return;
    case 'ouvir-devagar':
      falar(el.dataset.texto, { velocidade: 0.6 });
      document.getElementById('resposta')?.focus();
      return;
    case 'tecla': return inserirTexto(el.dataset.ch);
    case 'maiusculas': {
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
    case 'artigo': return escolherArtigo(el.dataset.artigo);
    case 'artigo-seguinte': return artigoSeguinte();
    case 'sair':
      if (confirm('Sair? As respostas que já deste ficam guardadas.')) return mostrarInicio();
      return;
    case 'guardar-exame':
      await guardarDataExame();
      return estado.ecra === 'definicoes' ? mostrarDefinicoes() : mostrarInicio();
    case 'lembrete': {
      const hora = document.getElementById('hora-lembrete')?.value || '18:00';
      estado.cfg.lembreteHora = hora;
      await bd.guardarMeta('lembreteHora', hora);
      const url = new URL('./', location.href).href;
      const r = await entregarFicheiro(criarLembreteICS(hora, estado.cfg.limiteMin, url), 'Lembrete DuoAlemão');
      if (r === 'ok') aviso(eIOS() ? '📅 Escolhe «Calendário» (ou abre o ficheiro) e carrega em «Adicionar».' : '📅 Abre o ficheiro descarregado para o pôr no teu calendário.', 7000);
      return;
    }
    case 'instalar':
      if (await instalar()) aviso('✓ App instalada! Já a podes abrir pelo ícone.');
      return mostrarDefinicoes();
    case 'fechar-aviso-instalar':
      await bd.guardarMeta('fecharAvisoInstalar', true);
      return mostrarInicio();
    case 'alternar-falar':
      estado.cfg.falarAuto = !estado.cfg.falarAuto;
      await bd.guardarMeta('falarAuto', estado.cfg.falarAuto);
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
  if (!el || el.disabled) return;
  Promise.resolve(tratarAcao(el)).catch(mostrarErro);
});

// As teclas ä ö ü ß não devem tirar o foco da caixa (senão o teclado fecha).
['pointerdown', 'mousedown'].forEach((tipo) => document.addEventListener(tipo, (e) => {
  if (e.target.closest('.tecla, .btn-ouvir')) e.preventDefault();
}));

document.addEventListener('submit', (e) => {
  e.preventDefault();
  const s = estado.sessao;
  if (!s || !s.atual) return;
  if (s.respondida) {
    if (s.tipo === 'licao') {
      proximaPerguntaLicao();
      mostrarLicao();
      falarPalavraApresentada();
    } else {
      proximaVoo();
      mostrarVoo();
      falarSeDitado();
    }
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
  if (e.target.dataset.mudar === 'limite') {
    estado.cfg.limiteMin = Number(e.target.value);
    await bd.guardarMeta('limiteMin', estado.cfg.limiteMin);
    aviso(`Missão diária: ${estado.cfg.limiteMin} minutos.`);
    return;
  }
  if (e.target.id !== 'ficheiro-copia' || !e.target.files.length) return;
  try {
    const dados = await lerCopia(e.target.files[0]);
    const quando = dados.exportadoEm ? dataCurta(Date.parse(dados.exportadoEm)) : 'data desconhecida';
    if (confirm(`Importar a cópia de ${quando}? Isto SUBSTITUI o progresso atual deste dispositivo.`)) {
      await importarProgresso(dados);
      await carregarCfg();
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
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
  }).catch((e) => console.warn('Service worker não registado:', e));

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!jaTinhaVersao || aRecarregar) return;
    if (estado.ecra === 'licao') {
      estado.atualizacaoPendente = true;
      aviso('✨ Há uma versão nova. Vai ser usada quando acabares.');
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
  await carregarCfg();
  estado.regrasGenero = (await carregarConselhos()).regrasGenero;
  await mostrarInicio();
}

iniciar().catch(mostrarErro);
