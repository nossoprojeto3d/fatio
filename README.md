# Fatiô (antes Ajuste 3MF)

Versão 1.0 · Nosso Projeto 3D

App web que ajusta o projeto do Bambu Studio ou do Creality Print. Você envia o `.3mf`, consulta a sua própria IA com o pedido que o app monta, escolhe o que fica e baixa o arquivo ajustado. Sem custo, sem chave de API e sem cadastro. O arquivo é processado no navegador e não é enviado para nenhum servidor.

## Como funciona

1. **Arquivo:** o app lê o `.3mf` e mede cada peça na posição em que está na mesa: altura, apoio, partes no ar e curvas.
2. **Sua peça:** você confere a impressora e diz para que ela serve (decorar, chaveiro, dia a dia, aguentar força, sol ou calor, ou outro uso, escrito por você).
3. **Pedir à IA e Colar resposta:** um toque copia o pedido (medidas, ajustes do Fatiô, regras dele e limites de cada configuração) e abre o Claude, o ChatGPT ou o Gemini. Outro toque cola a resposta.
4. **Baixar:** uma lista só, com o que veio do Fatiô e da IA. Você marca o que fica e baixa o `-ajustado.3mf`.

As mudanças só aparecem depois da resposta da IA: quem vê uma edição pronta acha que acabou e pula essa parte.

Só entram configurações conhecidas e dentro de faixas seguras para aquele projeto (cerca de 55 chaves): a temperatura segue a faixa do filamento e a altura de camada segue o bico, lidas do próprio arquivo. O app não vira a peça nem conserta modelo com defeito: nesses casos, avisa.

## Stack

React 19, Vite 6, Tailwind v4 e componentes do shadcn/ui (new-york v4). Motion para as animações, Three.js para a cena 3D e ícones do Phosphor. Visual "oficina técnica": sempre escuro, grafite com um acento laranja-filamento, Geist no texto e Geist Mono nos dados.

## Rodar

```bash
npm install
npm run dev        # http://localhost:5173
```

Mantenha o projeto fora de pastas sincronizadas (iCloud, Dropbox). Elas travam o servidor de desenvolvimento.

## Testes

```bash
npm test           # lógica do 3MF: leitura, validação e gravação
npm run typecheck
```

## Medição de uso

O ID do Google Analytics fica no arquivo `.env`, que vai junto com o código. Ele é público (aparece no site publicado), então não há problema em subir.

```
VITE_GA_ID=G-PNRZ6JQWLP
VITE_META_PIXEL_ID=
```

Para trocar o ID ou ligar o Meta Pixel, edite o `.env` e envie. A publicação automática já usa esse arquivo. Deixe os campos vazios para desligar a medição.

Segredos de verdade (senhas, chaves privadas), se um dia existirem, não vão no `.env`: use `.env.local`, que o `.gitignore` bloqueia.

Com ID configurado, aparece um aviso de cookies e os scripts só carregam depois do "Aceitar". Quem usa "Não rastrear" no navegador não é medido e não vê o aviso.

Eventos enviados: `arquivo_lido`, `resumo_copiado`, `resposta_conferida`, `uso_escolhido`, `refinar_com_ia`, `3mf_baixado` (com `modo`: ia), `clique_instagram` (mesmo nome dos outros sites) e `clique_externo` (links das IAs). Nunca vão para a medição o arquivo, o nome dele, o resumo ou a resposta da IA.

## Publicar (GitHub Pages)

A publicação é automática: a cada envio para a branch `main` (ou `master`), o GitHub roda os testes, faz o build e publica. O arquivo está em `.github/workflows/deploy.yml`.

Configuração, uma vez só: no repositório `fatio`, vá em **Settings > Pages** e em **Source** escolha **GitHub Actions**. O site fica em `nossoprojeto3d.com.br/fatio/` (repositório `fatio`; o antigo `/ajustes/` redireciona pelo site principal).

Para publicar na mão, rode `npm run build` e publique o conteúdo de `dist`. O `base: './'` do Vite faz o site funcionar em qualquer subcaminho.

## Estrutura

- `src/App.tsx`: a home e a ferramenta.
- `src/lib/analise.js`: mede a peça (roda em `analise.worker.js`).
- `src/lib/automatico.js`: regras do modo automático.
- `src/lib/threemf.js`: lógica do 3MF, sem dependências (leitor e gravador de ZIP próprios).
- `src/lib/analytics.ts`: medição com consentimento.
- `src/components/consent-banner.tsx`: aviso de cookies.
- `src/components/ui/`: componentes do shadcn. Só `native-select.tsx` e `sonner.tsx` têm mudanças.
- `src/index.css`: cores da marca, fontes e o traço de camadas do título.
- `tests/`: testes da lógica do 3MF.
- `.github/workflows/deploy.yml`: publicação automática.

## Limitações conhecidas

- A prévia do link no WhatsApp só aparece depois de publicado, e o WhatsApp guarda a prévia antiga (use `?v=2` no link para atualizar).
