# DuoAlemão: regras do projeto

App web instalável (PWA) para aprender **alemão padrão (Hochdeutsch)** de A1 a B2. A viagem vai de Lisboa a Zurique. Público: falantes de português de Portugal (que também sabem francês e inglês), com vocabulário de aviação mais tarde.

## Regras de conteúdo
- Ensinar sempre **alemão padrão**. O suíço-alemão aparece só como bónus (`bonusSuico`), nunca nos exercícios.
- Os substantivos aprendem-se **sempre com o artigo** (`"de": "das Haus"`, `"genero": "n"`).
- Interface e explicações em **português de Portugal** (telemóvel, ecrã, ficheiro…).
- Se não houver certeza absoluta sobre uma frase ou regra, marcar com `"verificar": true`. A app mostra ⚠.
- Mostrar cognatos com inglês e francês quando ajudam (`"cognatos": { "en": "...", "fr": "..." }`).
- A gramática é uma mini-explicação de 30 segundos (`gramatica.texto`). Pode ter `<b>` e `<b class="g-m|g-f|g-n">`.

## Regras técnicas
- HTML, CSS e JavaScript simples (módulos ES). **Sem compilação, sem dependências, sem serviços pagos, sem chaves de API.**
- Nada de dados pessoais no código: o repositório é público.
- Progresso só no dispositivo (IndexedDB, `js/db.js`), com exportar e importar em JSON (`js/backup.js`).
- Pensada primeiro para telemóvel. Sempre em modo escuro. Código comentado em português.
- Caminhos sempre relativos (`./`), porque o site vive em `utilizador.github.io/duoalemao/`.

## Ao publicar uma versão nova
1. Subir `VERSAO` em `sw.js` (por exemplo de 0.1.0 para 0.1.1). **Sem isto os telemóveis não atualizam.**
2. Se criares um ficheiro JS/CSS novo, acrescentá-lo a `FICHEIROS` em `sw.js`. As lições novas só precisam de entrar em `content/index.json`.
3. Correr os testes: abrir `tests/testes.html`, ou `node tests/correr-node.mjs`.

## Estrutura
- `index.html`, `css/styles.css`, `js/app.js` (ecrãs e fluxo)
- `js/check.js`: verificação de respostas (certo / quase / errado). É código puro e tem testes.
- `js/db.js`: IndexedDB. Em `progress` fica uma ficha por palavra com `tentativas: [{ t, modo, sentido, resultado }]`. Em `meta` ficam as lições feitas, as definições e a data da última cópia.
- `content/index.json`: níveis e lições. `content/a1/*.json`: as lições.
- `sw.js`: offline e atualização automática. `manifest.webmanifest` e `icons/`: instalação.

## Regras de avaliação (a parte mais importante)
- Escolha múltipla serve só de aquecimento. O método principal é a recordação ativa: escrever, ditado, falar e traduzir.
- Uma resposta "quase" (tremas escritos como ae/oe/ue, ss em vez de ß, maiúsculas) é aceite na lição, mas **não conta para "dominada"**.
- "Dominada" = acertar de memória em 3 dias diferentes e em pelo menos 2 modos (escrita e áudio). Se falhar, desce de nível.
- Para passar de nível é preciso pelo menos 85% no teste final. Nunca se avança só por tempo de uso.
- Estatísticas honestas: separar "palavras que sei mesmo" de "palavras vistas".

## Objetivo principal: PASSAR O EXAME B2
O foco é o exame (Goethe-Zertifikat B2 ou equivalente: Lesen, Hören, Schreiben, Sprechen).
O vocabulário de aviação fica para depois. A app deve ser variada, dar conselhos e dizer
se o utilizador está adiantado ou atrasado em relação à data do exame (`js/plano.js`).
Os lembretes são feitos com um evento de calendário (.ics) e a app Atalhos, porque sem servidor não há push.

## Fases
1. ✅ Estrutura, lição A1, modo de escrita, PWA instalável
2. ✅ Repetição espaçada (`js/srs.js`), ditado, voo do dia, mini-jogo dos artigos, plano de voo, conselhos, ecrã do exame, limite diário, XP e dias seguidos, lembrete .ics
3. Muito mais conteúdo A1 (~25 lições), frases e montar frases, tradução DE→PT, falar (no iPhone com o ditado do teclado), teste de colocação, medalhas
4. Treino ao estilo do exame: Lesen (textos curtos), Schreiben (modelos e lista de verificação), Hören com áudio real, teste por nível com 85%
