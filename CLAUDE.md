# Fatiô (antes Ajuste 3MF)

A versão anterior ao redesenho (Ajuste 3MF, página única) é o commit `4d1bf3c`; o backup oficial aponta para a versão Fatiô.

O nome do app é **Fatiô** (com acento, como o Respondê). O repositório e a pasta local são `fatio` (antes `ajustes` e `ajuste-3mf`); a chave `ajuste3mf.prefs` do navegador não muda, para não perder as preferências de quem já usa.

App web que ajusta projetos do Bambu Studio e do Creality Print: lê o `.3mf`, mede a peça, monta um pedido para a IA da própria pessoa, junta a resposta com os ajustes dele e devolve um `-ajustado.3mf`. Tudo no navegador, sem servidor e sem chave de API.
Publicado em https://nossoprojeto3d.com.br/fatio/ (repositório `fatio`; os antigos `/ajustes/` e `/ajuste-3mf/` redirecionam pelo site principal, com `public/ajustes`, `public/ajuste-3mf` e o `404.astro` de lá). O README.md explica o fluxo completo.

## Stack

React 19, Vite 6, TypeScript, Tailwind v4 e shadcn/ui (new-york v4). É o único projeto com build. Animações com Motion (`motion/react`), cena 3D com Three.js (carregada à parte) e ícones do Phosphor.

Visual "oficina técnica", diferente do catálogo de propósito: sempre escuro, grafite quase preto, um único acento laranja-filamento (`--primary`), Geist no texto e Geist Mono nos dados (fontes do `@fontsource-variable`, sem Google Fonts). O logo é o da marca, em versão laranja só neste app.

```bash
npm run dev        # http://localhost:5173
npm test           # lógica do 3MF
npm run typecheck
npm run build
```

Antes de cada commit, rode `npm test` e `npm run typecheck`. A publicação roda os testes e não sobe se falharem.

## Publicação

Todo push na `main` dispara o `.github/workflows/deploy.yml`, que roda os testes e o build e publica no GitHub Pages pelo Actions. A pasta `dist/` não é versionada. O `base: './'` do Vite precisa continuar assim.

## Arquivos

- `src/App.tsx`: duas telas. A home (nome "Fatiô" grande em laranja, a frase "Seu arquivo pronto para imprimir.", cena 3D, "Começar", "Ver um exemplo" e os 3 passos; ocupa exatamente a altura da tela, sem rolar) e a ferramenta em `#ferramenta`, também na altura da tela. São 4 passos (Sua peça, Pedir à IA, Colar resposta, Baixar; nomes escolhidos pelo Junior em 24/12/2026, antes eram Sua IA, Resposta e Conferir, e este arquivo ainda chama o último de "Conferir"), e o arquivo é escolhido dentro do primeiro, na caixa que fica no lugar da peça: no computador, meio a meio, com a peça, o nome e o cupom à esquerda e as etapas e a tarefa à direita; no celular, a peça fica em cima e o painel sobe por cima dela, com a barra de 4 partes. O voltar do navegador e o ‹ (dentro do cartão, antes das etapas; no celular a linha fica presa no alto do painel ao rolar; o Junior não quis na barra do alto, 24/12/2026) andam um passo por vez (conferir, resposta, IA, peça, home); cada passo é uma entrada numerada no histórico (`passo`). O logo leva direto à home, com o nome "Fatiô por Nosso Projeto 3D", Fatiô em destaque (pedido do Junior, 24/12/2026). Ler um arquivo (arrastar, exemplo) abre a ferramenta.
- `src/lib/analise.js` (roda em `analise.worker.js`, fora da tela principal): mede cada peça na posição em que está na mesa (altura, apoio, partes no ar, topo plano, curvas). Lê o XML direto dos bytes para caber na memória do celular.
- `src/lib/automatico.js`: as regras que viram ajuste, com título e motivo. Testes em `tests/automatico.test.mjs`.
- `src/components/print-scene.tsx`: vaso sendo impresso camada por camada (Three.js). Pausa fora da tela e fica parado com movimento reduzido.
- `src/components/faq.tsx`: dúvidas numa gaveta lateral (botão "Dúvidas" do cabeçalho), cada uma recolhida, e o rodapé. O rodapé existe só na home e não repete o topo (logo, nome e Instagram ficam só no cabeçalho): só "Seu arquivo não sai do navegador". Calculadora, Malha (`/stl/`) e Dicas (`clique_externo`) ficam na barra do alto, só a partir de 768px e em outra aba (pedido do Junior, 24/12/2026). Some em telas baixas (iPhone SE). A ferramenta não tem rodapé.
- `src/lib/threemf.js`: leitura, validação e gravação do 3MF, **sem dependências** (ZIP próprio). Toda mudança aqui precisa de teste em `tests/threemf.test.mjs`.
- `src/lib/analytics.ts` + `src/components/consent-banner.tsx`: medição com consentimento.
- `src/components/parceiro.tsx`: cupom da Voolt3D (link de afiliado e cupom iguais aos da calculadora). Só no passo Sua peça, em faixa fina: embaixo da peça no computador e no fim das perguntas no celular (layout B, escolhido pelo Junior em 23/12/2026; em celular pequeno só aparece rolando). A faixa depois de baixar o arquivo saiu em 23/nov/2026 a pedido do Junior (poluía a tela). O clique vai ao GA como `clique_afiliado` com `parceiro: voolt3d`, igual à calculadora (o usuário só quer contar os cliques no banner, sem separar por app; o `local` vai junto mas não precisa de dimensão no GA).
- `src/components/ui/`: componentes do shadcn. Só `native-select.tsx`, `sonner.tsx` e `sheet.tsx` (import do `cn` corrigido para `@/lib/utils`; o CLI tentou instalar o pacote `cn` do npm) foram modificados (ícones do Phosphor); não edite os outros, prefira compor por fora.
- `src/index.css`: tokens de cor, fontes, grão do fundo, borda que acende sob o cursor e brilho do título.

## Regras

- O arquivo do usuário nunca sai do navegador. Não adicione chamada a servidor nem envie o 3MF, o nome dele, o resumo ou a resposta para a medição.
- Só entram ajustes da lista de chaves conhecidas, dentro de faixas seguras (~55 chaves). Ao adicionar uma chave, defina a faixa e escreva o teste.
- **Ponto crítico: os valores gravados no 3MF** (23/12/2026). Na dúvida, recuse: um valor errado estraga a peça ou força a impressora. Os limites saem do próprio projeto (`limitsFor` em `threemf.js`):
  - Temperatura do bico: `nozzle_temperature_range_low/high` do filamento; sem a faixa no arquivo, 20 °C para cada lado do valor atual.
  - Mesa: 15 °C para cada lado do valor atual, com teto de 80 °C na A1 mini e 100 °C nas outras (ficha da Bambu; a P2S vai a 110, mas ficamos no menor). Mesa em 0 quer dizer não indicada para o filamento: não altera.
  - Altura de camada: `min_layer_height`/`max_layer_height` do arquivo; sem eles, 20% a 70% do bico. O limite fixo antigo (0,32) deixava passar 0,32 no bico 0.2 e barrava 0,4 no 0.8.
  - Vazão: até 25% acima do perfil (margem nossa, não é número da Bambu).
  - Valor igual ao que já está no arquivo nunca é recusado.
- Projeto com materiais misturados exige um valor por filamento. Um valor único levava o PETG para a temperatura do PLA.
- Impressora de dois bicos tem mais de uma posição por filamento; `filament_self_index` diz de quem é cada uma. Testado só com projeto simulado, falta um arquivo real de H2D ou X2D.
- `rectilinear` não existe no preenchimento do Bambu Studio (ele fatia como cubic, sem avisar): gravamos `zig-zag`. Antes de aceitar um nome novo, confira em `PrintConfig.cpp` do BambuStudio.
- O fatiamento antigo (G-code, md5, relação e dados em `slice_info.config`) sai do arquivo ajustado, para ninguém imprimir a versão velha. O `custom_gcode_per_layer.xml` fica: são as pausas e trocas de cor da pessoa.
- **O Fatiô pergunta tudo** (Junior, 24/12/2026: "imagina o cara que nem abriu o 3MF ainda"): impressora, bico, placa, uso, marca e material começam em "Selecione", nada vem preenchido pelo arquivo, e só dá para continuar com tudo respondido. O botão do rodapé diz o que falta e, tocado, abre esse campo (`falta` no `App.tsx`). O exemplo não pergunta nada, só o uso.
  - Descartados no mesmo dia: vir com o valor do arquivo, "A mesma do arquivo" e "Auto".
- Textos das etapas (revisados em 24/12/2026): cordiais e na voz "nós" ("Não conseguimos ler", nunca "não consegui"), sem termo técnico nos erros, e dizendo o que fazer em seguida.
- **"Material"** (tipo do filamento, pedido do Junior, 24/12/2026) não fica guardado: muda de peça para peça.
  - Material diferente do arquivo: o Fatiô troca dentro do arquivo (`swapFilament` em `threemf.js`, autorizado em 24/12/2026), pondo o perfil "Generic" oficial da Bambu para a impressora e o bico **do arquivo**. A temperatura já sai certa, e a IA pode ajustá-la na faixa do material novo. O Conferir diz "Já trocamos o material", e dá para baixar mesmo sem nenhum item marcado.
  - Não troca, e volta o aviso de trocar no Bambu Studio (com `FILAMENT_KEYS` recusadas): materiais misturados ou de suporte, impressora de dois bicos, bico de alto fluxo, impressora fora da tabela. Se a Bambu não tem perfil para a impressora e o bico escolhidos (TPU no 0.2, ABS na A1 mini), diz isso.
  - A tabela `src/lib/materiais.json` é gerada por `python3 scripts/materiais.py` a partir do Bambu Studio instalado (2.9); rode de novo quando sair impressora nova. Não edite à mão. O gerador para se alguma chave existir só em parte dos perfis, porque sobraria o valor do material antigo.
  - Conferido em 24/12/2026 contra projetos gerados pelo próprio Bambu Studio (linha de comando: `--load-settings`, `--load-filaments`, `--export-3mf`): 724 trocas, em 10 impressoras, 4 bicos e 9 materiais, com todos os valores iguais. E fatiando arquivos reais convertidos.
- **"Bico"** (pedido do Junior, 24/12/2026): não fica guardado, igual à impressora.
  - Bico diferente do arquivo: camada, paredes, topo, base, velocidades e vazão não entram, nem do Fatiô nem da IA (`NOZZLE_KEYS` em `threemf.js`), porque nos perfis da Bambu esses números mudam com o bico (o 0.2 usa 4 paredes, topo de 7 camadas e camada de até 0,14). Vale o perfil que o Bambu Studio põe ao trocar o bico. O Conferir avisa para trocar e diz a faixa de camada.
  - A faixa de 20% a 70% do bico é a dos perfis de máquina da Bambu, conferida em 12 impressoras no Bambu Studio instalado.
  - Embaixo do nome do arquivo não aparece nada: impressora, bico e material estão nos campos.
- **"Placa da mesa"** (autorizado pelo Junior, 24/12/2026): começa em "Selecione" e não fica guardada. `swapPlate` em `threemf.js` grava `curr_bed_type` e tira o `bed_type` próprio de cada placa do projeto, que valeria mais que a escolha. A temperatura é a que o filamento do arquivo já traz para aquela placa.
  - Só aparecem as placas que a Bambu aceita na impressora (`semPlaca` em `materiais.json`, de `not_support_bed_type`). Trocar para uma impressora que não aceita a placa volta o campo para "Selecione".
  - Não troca e manda escolher no Bambu Studio: a impressora do arquivo não aceita a placa ou está fora da tabela, ou o arquivo não traz a temperatura dela.
  - Temperatura 0 é placa não indicada (PETG na fria): grava mesmo assim, porque o Bambu Studio se recusa a fatiar, e o Conferir diz quais placas servem.
  - Conferido fatiando pela linha de comando, com a mesa lida no G-code: as 5 placas em PLA, e PETG, TPU, ABS e PLA-CF depois da troca de material.
- **"Para que serve a peça?"** (Junior, 24/12/2026): Decorar, Chaveiro, Usar no dia a dia, Aguentar força, Ficar no sol ou calor e Outro. São 6 para fechar 3 + 3 no computador (cabe em 1440×730 sem rolar). No celular (até 640px) é uma lista de selecionar, e "Outro" abre o campo de escrever embaixo: os botões apertavam a tela (Junior, 24/12/2026). "Vender" saiu porque não dizia como a peça será usada; o topo alisado dele passou para Decorar.
  - Chaveiro: 4 paredes (a argola quebra primeiro) e camada fina em peça com curvas. Sol ou calor: regras do dia a dia e aviso quando é PLA. Os números são escolha nossa.
- **"Sua impressora"** (campo fixo, escolhido pelo Junior em 23/12/2026): começa sempre em "Selecione" e não fica guardada, nem ao otimizar outro arquivo (Junior, 24/12/2026: ele abriu e achou que A1 e 0,4 eram o padrão). Descartados: lembrar a última escolha e já vir A1 com 0,4. `minhaImpressora` e `meuBico` nas preferências de quem já usou não são mais lidos. O `printer` antigo das preferências não vale: era gravado sem ninguém escolher, e a IA recebia a impressora errada. Descartadas: tocar no nome (quem não sabe não descobre) e perguntar antes do primeiro arquivo.
  - Se for diferente da do arquivo, só avisa, não converte: o 3MF traz os comandos da máquina. No Conferir, o aviso vem no lugar de "clique em fatiar". **Nem impressora nem bico são trocados no arquivo** (Junior, 24/12/2026: "se tiver chance de acontecer alguma falha, a gente não troca"): a escolha vai para a IA, em `buildSummary`. Não proponha de novo sem um jeito de testar em impressora real.
  - A mesa respeita a menor entre a impressora do arquivo e a escolhida (`p.printer`): arquivo da A1 aberto por quem tem A1 mini fica em 80 °C.
  - Ao trocar a impressora, o Bambu Studio abre uma janela e "Descartar valor modificado" apaga os ajustes; por isso o aviso manda escolher "Usar valor modificado" (visto no código dele, `Tab.cpp` e `UnsavedChangesDialog.cpp`, e na tradução da versão 2.9; falta ver na tela).
  - O nome aparece sempre completo, com a marca ("Bambu Lab A1"): o Junior quer abrir para outras marcas depois de fechar esta fase (23/12/2026).
  - Impressora nova: acrescente em `IMPRESSORAS` no `App.tsx`, na marca dela, com o nome de `printer_model` sem a marca.
- **Creality** (24/12/2026, primeira marca além da Bambu): uma lista só em "Sua impressora", separada por marca (opção A, escolhida pelo Junior). Descartados: campo "Marca da impressora" e dois botões de marca, que faziam rolar em 1440×730.
  - A marca vem do nome da impressora (`brandOf`). `slicer(p)` diz o programa (Bambu Studio ou Creality Print) e entra em todo aviso, no pedido e na tela: não escreva "Bambu Studio" fixo em texto que depende do arquivo.
  - **Arquivo de uma marca com impressora de outra não passa do primeiro passo** (`otherBrand`): a pessoa abre no programa da impressora dela, salva como projeto e envia de novo. Não sabemos se os ajustes sobreviveriam à troca de marca. Vale também para arquivo de marca não atendida.
  - Só entra modelo com temperatura máxima publicada pela Creality (ficha, comparativo ou, na mesa da SE, KE e K1, o blog da loja dela). A Ender-3 V3 SE para em 260 °C no bico (`limitsFor`); as outras chegam a 300 ou mais. A mesa fica no teto de 100 °C, mesmo nas que vão além (Ender-3 V3 e K2 Pro 110, K2 Plus 120).
  - SparkX i7 e i8 (pedido de um seguidor, 24/12/2026): o programa grava "SPARKX i7", sem a marca, e `detect` põe "Creality" na frente. Use `detect(p).printer`, nunca `cfg.printer_model`, para comparar impressora.
  - `tree_organic` lá se chama `organic`, e com o nome errado ela usa o padrão sem avisar (`optionsOf`). Os outros valores foram conferidos no `PrintConfig.cpp` da CrealityPrint. Não existe `top_one_wall_type`.
  - Placas: sem SuperTack, com Epóxi (`epoxy_resin_plate_temp`). "Customized Plate" ficou de fora, porque quase nenhum filamento traz a temperatura dela. Bicos por modelo em `bicosDe`, dos perfis do programa.
  - Material: o Fatiô não troca dentro do arquivo, só avisa (a tabela `materiais.json` é da Bambu). Botões do programa: "Transferir" mantém os ajustes e "Descartar" apaga (da tradução dele; falta ver na tela).
  - Conferido fatiando no Creality Print 7.3.3 pela linha de comando (`CrealityPrint --cli --slice 0 --need-gcode-file --outputdir DIR arquivo.3mf`; sem `--cli` ele abre a janela): K1C, Ender-3 V3 KE e Hi, com valores, suporte orgânico e a mesa das 5 placas lidos no G-code. Os projetos foram montados com os perfis oficiais: falta um arquivo real de cliente e uma impressão.
- O input de arquivo não tem `accept` de propósito (o iPhone poderia bloquear o .3mf), e os campos têm 16px até 1024px (senão o iPhone dá zoom).
- Objetivo do app (Junior, 23/12/2026): quem não sabe fatiar entra com o arquivo e sai com ele pronto, sem sair do Fatiô e **sem nenhum custo para nós** (nada de IA paga por nós nem servidor).
- **A IA é obrigatória antes de ver qualquer ajuste** (Junior, 23/12/2026: "se ver a edição pronta vai ignorar e achar que tá pronto"). Os passos 1 a 3 não mostram ajuste, contagem nem botão de baixar, e nenhum texto diz que já está pronto. Substitui a direção "Já sai pronto" do mesmo dia.
  - Layout "meio a meio" (B), escolhido pelo Junior entre três em 23/12/2026: ele achou a versão anterior esticada e vazia no monitor, e sem sentido a tela só para escolher o arquivo. Descartados: A, tudo cresce junto; C, peça no alto. O que a pessoa responde antes de escolher o arquivo continua valendo depois.
  - No computador, só a barra do alto ocupa a largura toda, igual no início e na ferramenta; o cartão da experiência fica centralizado, com no máximo 72rem por 46rem (pedido do Junior, 24/12/2026, depois de ver o cartão na janela inteira). O texto e o rodapé do início começam na mesma linha do cartão (75rem com a margem). Na troca de tela só a opacidade anima: deslocar na vertical fazia a barra de rolagem piscar e tudo andar para o lado.
  - As etapas já feitas são clicáveis e levam de volta (pedido do Junior, 24/12/2026); no celular, são as barrinhas. Para a frente só pelos botões.
  - A partir de 1024px, a base de tudo (`rem`) cresce de leve com a janela (`html` no `index.css`: 16px no MacBook, 17 em 1692px, 20 em 2560px). A primeira versão ia até 28px e o Junior achou exagerada (23/12/2026): o conteúdo fica numa coluna de no máximo 34rem no meio da metade (`COLUNA`), em vez de esticar ou aumentar tudo. Por isso use `rem` e as classes do Tailwind, nunca `px`, em letra, campo e botão.
  - Antes dele, o layout A1, "peça à vista", tinha sido escolhido entre três. Descartados: A2, etapas que abrem uma embaixo da outra; A3, tela cheia. Antes deles: coluna central, tudo numa tela só, conversa, e caixa da IA ao lado dos ajustes prontos.
  - O botão principal fica sempre no rodapé, igual em todos os passos; colar a resposta é uma etapa própria, "cada um com seu foco" (pedido do Junior; antes ficava na tela da IA). Copiar o pedido não muda de etapa: aparece "Já tenho a resposta", e só esse botão leva para ela (pedido do Junior, 24/12/2026). O link "Abrir o Claude de novo" só abre, sem copiar, para não apagar a resposta copiada. O pedido aparece aberto em parte, sem os ajustes do Fatiô, para não mostrá-los antes da IA; "Ver inteiro" mostra tudo. As logos das IAs ficam em `public/ia/` (vieram do svgl.app).
  - Um toque copia o pedido e abre a IA; outro cola a resposta. Se o navegador não deixar colar, o campo da etapa Resposta recebe o texto. Colar o próprio pedido é barrado em `extractJson`: o exemplo de JSON dentro dele viraria resposta.
  - Conferir é uma lista só (`joinChanges` em `automatico.js`), uma linha por chave, com "Fatiô" ou "Sua IA". Se os dois mexem na mesma chave, vale a da IA, menos quando ela tira uma proteção (fica a do Fatiô, com aviso) ou quer deixar como estava (chega desmarcada). Desmarcar volta ao valor do arquivo.
  - O aviso de outra impressora e os da peça aparecem só no Conferir.
  - "Otimizar outro arquivo" e "Agora com o meu arquivo" voltam para Sua peça com tudo limpo (pedido do Junior, 24/12/2026); só a IA escolhida fica. "Trocar", no primeiro passo, continua abrindo a escolha do arquivo e mantém as respostas.
  - O exemplo usa uma resposta pronta (`RESPOSTA_EXEMPLO`), porque ali não há o que mandar para a IA.
- **Andamento guardado no aparelho** (`src/lib/andamento.ts`, pedido do Junior, 24/12/2026): se o celular recarregar a página na ida à IA, a pessoa volta para o mesmo passo. O arquivo e as respostas ficam no IndexedDB (`fatio`), por 2 horas, sem ir para servidor nenhum.
  - Só guarda com o primeiro passo todo respondido, e apaga ao começar outro ou (as etapas) ao baixar. Assim, os campos continuam começando em "Selecione" para uma peça nova.
  - Estado novo das etapas precisa entrar em `Andamento`, na volta e no `guardarPassos` do `App.tsx`.
- **"Otimizar outro arquivo" sem ter baixado** (pedido do Junior, 24/12/2026): o primeiro toque só avisa, no lugar do link ("Você ainda não baixou. Descartar"); o segundo descarta.
- **Imagem da peça** (23/12/2026): projeto com várias placas ou objetos mostra a capa (`Auxiliaries/.thumbnails/thumbnail_middle.png`, comum nos baixados do MakerWorld), a única imagem da peça montada; sem capa, mostra uma placa por vez, com setas, "Placa 1 de 4" e arrastar no celular. Descartado: todas as placas num quadriculado (o Junior não gostou, e esticava em monitor alto). Montar as partes sozinho não dá: o 3MF guarda onde cada uma está na mesa, não como se encaixam.
- **Ajustes do Fatiô** (`autoAdjust`): entram na lista do Conferir e no pedido para a IA.
  - Tudo que o automático sugere passa pelo `evaluateChanges`, com os mesmos limites da resposta da IA.
  - Só melhora: nunca diminui parede, nem desliga suporte, nem mexe em quem já está melhor que a regra. Rodar duas vezes não muda mais nada.
  - Sem conseguir medir a peça, não mexe no suporte e avisa.
  - Suporte: conta como "no ar" o que passa de 30° sem apoio, fora vão de até 10 mm entre dois apoios e bolso fechado por dentro. Conferido com o Bambu Studio 2.9 em 6 arquivos: onde acusou, ele gerou suporte. O `analise.js` pode deixar passar partes muito pequenas.
  - Pausa, troca de cor por altura ou camada variável travam a altura de camada (vale para a IA também): mudar tiraria a troca do lugar.
  - Os números das regras (paredes 2/3/4/3, preenchimento 15% e 25%, topo de 0,8 mm, borda de 5 mm, primeira camada a 30 mm/s) são escolha nossa, não são da Bambu.
  - Cada ajuste tem um ✓ e a linha toda é tocável (escolhido em 23/12/2026). Descartadas: chave liga/desliga (disputa com o botão de baixar) e link "Escolher o que muda" (um toque a mais). Mudar algo no passo Sua peça apaga a resposta da IA, porque ela foi dada para outro pedido.
  - Posição da peça (`betterSide` em `analise.js`): só avisa, não vira, porque virar muda a face que fica bonita e tira do lugar as pausas. Avisa quando outro lado apoia no mínimo 4 cm² e não menos que hoje, e deixa no máximo 30% da área no ar. Fica calado se o projeto tem pausa ou troca de cor por altura. Nos 101 projetos do Mac avisou em 2, e nos 2 o Bambu Studio escolheu a mesma posição. Não copie a orientação automática dele sem esse filtro: ela pôs a varinha em pé com 265 mm, acima do que a A1 imprime.
  - A busca de posição demora mais, então o worker manda as medidas primeiro e a posição depois.
  - Não conserta malha: só avisa. Por isso a tela nunca promete resultado perfeito.
- **Fatiô mais IA** (Junior, 23/12/2026): a IA soma, não recomeça. O pedido leva as medidas das peças, os ajustes feitos com o motivo, os avisos, as regras do Fatiô (`RULES` em `automatico.js`, atualize junto com `autoAdjust`) e o que o app aceita em cada chave naquele projeto. Pede para a IA pesquisar a recomendação atual do fabricante e dizer a fonte.
  - Se a IA tirar uma proteção que a medida pede (suporte com parte no ar, borda de peça alta), ela não entra ou chega desmarcada, com aviso (`guardAi` e `joinChanges`).
  - Teste com IA real no presépio: 2 ajustes do Fatiô mantidos e 11 somados, todos dentro dos limites. A resposta varia, e algumas fontes foram anúncios de loja: por isso a pessoa confere antes de baixar.
  - Conexão automática com a IA descartada: chave de API é cobrada à parte e difícil para iniciante, e IA paga por nós tem custo.
- Tela enxuta (23/12/2026): saíram os campos bico e filamento (voltaram em 24/12), AMS e prioridade: o que importa vem do arquivo. A marca fica no passo Sua peça. O campo "O que você quer nessa peça?" saiu no mesmo dia porque não dava para entender o que ele pedia; no lugar, "Para que serve a peça?" tem "Outro", que vira o próprio campo de escrever quando tocado (pedido do Junior). O texto vai para a IA; o Fatiô usa as regras do dia a dia. A preferência antiga guardada no navegador é mantida inteira; só `ia` é gravada (a marca também começa sempre em "Selecione", 24/12/2026).
- Aviso flutuante só para erro. O resto aparece no próprio título, porque o aviso cobria o topo no celular.
- No navegador de dentro do Instagram e do Facebook aparece um aviso para abrir no navegador, porque o download pode falhar lá. Falta testar num celular de verdade.
- Toda chave alterada precisa entrar em `different_settings_to_system` (posição 0 para processo, uma por filamento, última para impressora). Sem isso, o Bambu Studio volta a chave para o valor do perfil do sistema ao abrir o projeto. Ao adicionar uma chave de filamento, inclua em `FILAMENT_KEYS` no `threemf.js`.
- O `.env` vai para o repositório de propósito, porque o ID do Analytics é público. Segredo de verdade vai em `.env.local`.
- Componente novo do shadcn: `npx shadcn@latest add <nome>` (o MCP do shadcn está instalado). O `components.json` existe (new-york, Tailwind v4, alias `@`). Depois de adicionar, confira o import do `cn` no arquivo novo.
- Mantenha o projeto fora de pastas sincronizadas (iCloud, Dropbox), porque travam o servidor de desenvolvimento.

## Imagens

O logo, o favicon e o ícone do iPhone ficam em `public/`, numa versão em cor única no laranja da página (`#ff6b2c`), gerada a partir do logo dourado do catálogo. Se o logo mudar, gere de novo: mesma forma, pintada com o laranja. A prévia do link no WhatsApp e nas redes é `public/og.jpg` (1200×630, captura do topo da página com o vaso no meio da impressão). Se o topo mudar, gere de novo. O app não usa fotos: o visual do topo é a cena 3D. Imagens próprias vão em `public/`.

## Roteiro de teste

Usado pelo `/conferir-site` com `npm run dev`, no celular (390px) e no desktop (1366px):

1. O app abre sem erros no console e a cena 3D da home anima.
2. "Ver um exemplo", "Continuar", "Ver a resposta de exemplo", "Conferir resposta": lista com itens do Fatiô e da IA, e o botão "Agora com o meu arquivo".
3. Enviar um `.3mf` de teste. Se não houver na máquina, pergunte ao usuário qual usar. Aparecem a peça (a capa, ou uma placa por vez com setas), e os campos continuam em "Selecione" até a pessoa responder; o botão do rodapé aponta o que falta. Trocar o material mostra "Já trocamos o material" no Conferir, e o arquivo baixado sai com o perfil e a temperatura do novo; ABS com a A1 mini mostra que a Bambu não tem esse perfil. A placa escolhida sai no arquivo baixado, e PETG na placa Fria mostra o aviso com as que servem. Trocar o bico tira paredes e camadas da lista do Conferir e mostra o aviso. Nenhum ajuste, contagem ou botão de baixar antes da resposta da IA.
4. "Copiar pedido e abrir": abre a IA escolhida, a tela continua na mesma etapa com "Já tenho a resposta", e o pedido copiado tem medidas, regras e limites. Colar o próprio pedido dá erro.
5. Colar um JSON com uma chave fora da faixa (fica em "não entrou"), uma igual à do Fatiô com outro valor (uma linha só, "Sua IA") e `enable_support` 0 numa peça com parte no ar (fica o suporte). Com outra impressora escolhida, o aviso aparece em cima da lista.
6. Desmarcar um item muda a contagem, e o arquivo baixado mantém o valor original dele; sem nenhum marcado, o botão trava (menos quando o material foi trocado: "Baixar em PETG"). Baixar troca o título para "Arquivo baixado.".
7. Enviar um arquivo que não é 3MF mostra o erro embaixo da caixa de escolher o arquivo.
8. Antes de escolher o arquivo, responder a impressora e "Outro": depois de escolher, as respostas continuam lá. Conferir também em janela alta (1692×1290) e em 1920×1080: o cartão fica no centro, sem encostar nas bordas, e só a barra do alto vai de ponta a ponta.
9. Creality: arquivo da Bambu com a K1C escolhida mostra o aviso e o botão "Enviar outro arquivo"; trocar de marca limpa o bico e a placa que não servem; com arquivo da Creality, nenhum texto fala do Bambu Studio.
10. Recarregar a página em cada passo, com o primeiro todo respondido: volta para o mesmo passo, com a mesma lista e o que foi desmarcado. Depois de baixar ou descartar, recarregar começa do zero.

## A fazer

Levantado em 28/12/2026. Ao concluir um item, apague a linha daqui.

- [ ] **Junior:** testar o download num celular de verdade, abrindo pelo Instagram e pelo Facebook: o aviso para abrir no navegador existe, mas nunca foi visto num aparelho real.
- [ ] **Junior:** conseguir um 3MF real de H2D ou X2D. Impressora de dois bicos só foi testada com projeto simulado.
- [ ] Ver na tela do Creality Print os botões "Transferir" e "Descartar" (hoje o texto vem só da tradução do programa).
- [ ] Criar um teste de tela do caminho enviar 3MF → responder → baixar. Só a lógica tem teste. Roda no computador e a pedido, fora do CI.
- [ ] **A partir de 25/01/2027:** ler os números no Google Analytics antes de mexer no layout.
