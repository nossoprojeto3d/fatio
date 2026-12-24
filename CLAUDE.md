# Fatiô (antes Ajuste 3MF)

A versão anterior ao redesenho (Ajuste 3MF, página única) é o commit `4d1bf3c`; o backup oficial aponta para a versão Fatiô.

O nome do app é **Fatiô** (com acento, como o Respondê). O repositório e a pasta local são `fatio` (antes `ajustes` e `ajuste-3mf`); a chave `ajuste3mf.prefs` do navegador não muda, para não perder as preferências de quem já usa.

App web que ajusta projetos do Bambu Studio sozinho: lê o `.3mf`, mede a peça, escolhe os ajustes pelo formato e pelo uso e devolve um `-ajustado.3mf`. Quem quiser refina com a própria IA (resumo para copiar, resposta em JSON para colar). Tudo no navegador, sem servidor e sem chave de API.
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

- `src/App.tsx`: duas telas. A home (nome "Fatiô" grande em laranja, a frase "Seu arquivo pronto para imprimir.", cena 3D, "Começar", "Ver um exemplo" e os 3 passos; ocupa exatamente a altura da tela, sem rolar) e a ferramenta em `#ferramenta`, também na altura da tela. Na ferramenta, a pessoa escolhe o arquivo e já vê "Pronto. Fizemos N ajustes": à esquerda a miniatura que vem no 3MF e "Para que serve a peça?"; à direita os ajustes em português simples e o botão de baixar, preso embaixo. "Refinar com a minha IA" troca só o lado direito, e "Otimizar outro arquivo" fica sempre embaixo do botão de baixar. No celular é tudo numa coluna que rola por dentro. O voltar do navegador e o ‹ andam um passo por vez (conferir, IA, ajustes, escolher arquivo, home); cada passo é uma entrada numerada no histórico (`passo`). O logo leva direto à home. Ler um arquivo (arrastar, exemplo) abre a ferramenta.
- `src/lib/analise.js` (roda em `analise.worker.js`, fora da tela principal): mede cada peça na posição em que está na mesa (altura, apoio, partes no ar, topo plano, curvas). Lê o XML direto dos bytes para caber na memória do celular.
- `src/lib/automatico.js`: as regras que viram ajuste, com título e motivo. Testes em `tests/automatico.test.mjs`.
- `src/components/print-scene.tsx`: vaso sendo impresso camada por camada (Three.js). Pausa fora da tela e fica parado com movimento reduzido.
- `src/components/faq.tsx`: dúvidas numa gaveta lateral (botão "Dúvidas" do cabeçalho), cada uma recolhida, e o rodapé. O rodapé existe só na home e não repete o topo (logo, nome e Instagram ficam só no cabeçalho): "Seu arquivo não sai do navegador" e links para Calculadora 3D e Dicas (`clique_externo`). No celular mostra só a frase e some em telas baixas (iPhone SE). A ferramenta não tem rodapé.
- `src/lib/threemf.js`: leitura, validação e gravação do 3MF, **sem dependências** (ZIP próprio). Toda mudança aqui precisa de teste em `tests/threemf.test.mjs`.
- `src/lib/analytics.ts` + `src/components/consent-banner.tsx`: medição com consentimento.
- `src/components/parceiro.tsx`: cupom da Voolt3D (link de afiliado e cupom iguais aos da calculadora). Só no computador e só embaixo de "Para que serve a peça?"; saiu da tela de escolher o arquivo em 23/12/2026, a pedido do Junior, e a faixa depois de baixar o arquivo saiu em 23/nov/2026 a pedido do Junior (poluía a tela). O clique vai ao GA como `clique_afiliado` com `parceiro: voolt3d`, igual à calculadora (o usuário só quer contar os cliques no banner, sem separar por app; o `local` vai junto mas não precisa de dimensão no GA).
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
- Bico e filamento do resumo são os do arquivo, mesmo fora das listas da tela.
- **"Sua impressora"** (campo fixo, escolhido pelo Junior em 23/12/2026) vem com a do arquivo e, depois que a pessoa escolhe, fica guardada em `minhaImpressora` dentro de `ajuste3mf.prefs`. O `printer` antigo das preferências não vale: era gravado sem ninguém escolher, e a IA recebia a impressora errada. Descartadas: tocar no nome (quem não sabe não descobre) e perguntar antes do primeiro arquivo.
  - Se for diferente da do arquivo, só avisa, não converte: o 3MF traz os comandos da máquina. O aviso ocupa o lugar de "clique em fatiar".
  - Ao trocar a impressora, o Bambu Studio abre uma janela e "Descartar valor modificado" apaga os ajustes; por isso o aviso manda escolher "Usar valor modificado" (visto no código dele, `Tab.cpp` e `UnsavedChangesDialog.cpp`, e na tradução da versão 2.9; falta ver na tela).
  - O nome aparece sempre completo, com a marca ("Bambu Lab A1"): o Junior quer abrir para outras marcas depois de fechar esta fase (23/12/2026).
  - Impressora nova da Bambu: acrescente em `IMPRESSORAS` no `App.tsx`, com o nome de `printer_model`.
- O input de arquivo não tem `accept` de propósito (o iPhone poderia bloquear o .3mf), e os campos têm 16px até 1024px (senão o iPhone dá zoom).
- Objetivo do app (Junior, 23/12/2026): quem não sabe fatiar entra com o arquivo e sai com ele pronto, sem sair do Fatiô e **sem nenhum custo para nós** (nada de IA paga por nós nem servidor).
- **Modo automático** (direção A "Já sai pronto", escolhida pelo Junior em 23/12/2026). Descartadas: B, três perguntas em telas separadas (cansa quem volta sempre); C, peça em 3D com pontos (pesa no celular simples).
  - Tudo que o automático sugere passa pelo `evaluateChanges`, com os mesmos limites da resposta da IA.
  - Só melhora: nunca diminui parede, nem desliga suporte, nem mexe em quem já está melhor que a regra. Rodar duas vezes não muda mais nada.
  - Sem conseguir medir a peça, não mexe no suporte e avisa.
  - Suporte: conta como "no ar" o que passa de 30° sem apoio, fora vão de até 10 mm entre dois apoios e bolso fechado por dentro. Conferido com o Bambu Studio 2.9 em 6 arquivos: onde acusou, ele gerou suporte. O `analise.js` pode deixar passar partes muito pequenas.
  - Pausa, troca de cor por altura ou camada variável travam a altura de camada (vale para a IA também): mudar tiraria a troca do lugar.
  - Os números das regras (paredes 2/3/4/3, preenchimento 15% e 25%, topo de 0,8 mm, borda de 5 mm, primeira camada a 30 mm/s) são escolha nossa, não são da Bambu.
  - Cada ajuste tem um ✓ e a linha toda é tocável (escolhido em 23/12/2026). Descartadas: chave liga/desliga (disputa com o botão de baixar e convida o iniciante a mexer) e link "Escolher o que muda" (um toque a mais). Trocar o uso ou o arquivo marca tudo de novo.
  - Posição da peça (`betterSide` em `analise.js`): só avisa, não vira, porque virar muda a face que fica bonita e tira do lugar as pausas. Avisa quando outro lado apoia no mínimo 4 cm² e não menos que hoje, e deixa no máximo 30% da área no ar. Fica calado se o projeto tem pausa ou troca de cor por altura. Nos 101 projetos do Mac avisou em 2, e nos 2 o Bambu Studio escolheu a mesma posição. Não copie a orientação automática dele sem esse filtro: ela pôs a varinha em pé com 265 mm, acima do que a A1 imprime.
  - A busca de posição demora mais, então o worker manda as medidas primeiro e a posição depois.
  - Não conserta malha: só avisa. Por isso a tela nunca promete resultado perfeito.
- **Fatiô mais IA** (Junior, 23/12/2026): a IA soma, não recomeça. O resumo leva as medidas das peças, os ajustes feitos com o motivo, os que a pessoa recusou e os avisos, e pede para a IA pesquisar a recomendação atual do fabricante e dizer a fonte. O arquivo sai com o automático mais o que a IA mudou.
  - Se a IA tirar uma proteção que a medida pede (suporte com parte no ar, borda de peça alta), a mudança chega desmarcada e com aviso (`guardAi` em `automatico.js`).
  - Teste com IA real no presépio: 2 ajustes do Fatiô mantidos e 11 somados, todos dentro dos limites. A resposta varia, e algumas fontes foram anúncios de loja: por isso a pessoa confere antes de baixar.
  - Conexão automática com a IA descartada: chave de API é cobrada à parte e difícil para iniciante, e IA paga por nós tem custo.
- Tela enxuta (23/12/2026): saíram a barra de etapas e os campos bico, AMS, filamento e prioridade: o que importa vem do arquivo. Marca e "O que você quer melhorar?" ficam só na tela da IA. A preferência antiga guardada no navegador é mantida inteira; só `brand` e `minhaImpressora` são gravadas.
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
2. "Ver um exemplo" mostra 3 ajustes e o botão "Agora com o meu arquivo".
3. Enviar um `.3mf` de teste. Se não houver na máquina, pergunte ao usuário qual usar. Aparecem miniatura, impressora, bico, filamento e os ajustes.
4. Trocar "Sua impressora" mostra o aviso embaixo do título, e voltar para a do arquivo tira. Trocar "Para que serve a peça?" refaz a lista na hora. Desmarcar um ajuste muda a contagem, e o arquivo baixado mantém o valor original dele; sem nenhum marcado, o botão trava.
5. Baixar: o título vira "Arquivo baixado." e o `-ajustado.3mf` abre com os valores mostrados.
6. "Refinar com a minha IA": copiar o resumo, colar um JSON com uma chave fora da faixa (aparece ignorada), desmarcar um ajuste e baixar. O arquivo sai com o automático mais o que foi marcado.
7. Enviar um arquivo que não é 3MF mostra o erro na tela.
