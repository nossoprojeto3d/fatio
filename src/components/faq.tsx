import { ArrowUpRight, ShieldCheck } from "@phosphor-icons/react"

import { track } from "@/lib/analytics"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"

const QA: [string, string][] = [
  [
    "Como o Fatiô decide os ajustes?",
    "Ele mede a peça na posição em que ela está na mesa: o que fica no ar, quanto ela apoia, a altura e as curvas. Junta isso com o uso que você escolheu e monta um pedido para a sua IA, que completa com o que ela sabe do filamento e da impressora. No fim você vê tudo numa lista e escolhe o que fica.",
  ],
  [
    "O resultado é garantido?",
    "Não. O Fatiô cuida das configurações, mas não vira a peça, não conserta modelo com defeito e não conhece o estado da sua impressora. A IA também pode errar: o app recusa valores fora do limite seguro, mas olhe a prévia no Bambu Studio antes de imprimir.",
  ],
  [
    "O que faço com o arquivo baixado?",
    "Abra no Bambu Studio, clique em fatiar e mande imprimir. O fatiamento antigo sai do arquivo, para ninguém imprimir a versão sem os ajustes.",
  ],
  [
    "Meu arquivo vai para algum servidor?",
    "Não. Ele é lido e ajustado dentro do seu navegador. Só um texto com o nome do arquivo, as medidas e as configurações vai para a sua IA, e é você quem copia e cola.",
  ],
  [
    "Tem custo?",
    "Não. O Fatiô não cobra nada. Você usa a sua conta do Claude, do ChatGPT ou do Gemini, e a versão sem custo deles já serve.",
  ],
  [
    "O 3MF não abriu ou faltou configuração.",
    "O Fatiô só aceita projetos salvos pelo Bambu Studio (Arquivo, Salvar projeto como), porque é lá que ficam as configurações. Um 3MF só com o modelo não serve: abra no Bambu Studio e salve como projeto.",
  ],
]

/** Dúvidas numa gaveta lateral, aberta pelo botão "Dúvidas" do cabeçalho; cada pergunta abre ao clicar. */
export function Duvidas({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto border-hairline-strong bg-background sm:max-w-md">
        <SheetHeader className="px-5 pt-6 pb-2 sm:px-6">
          <SheetTitle className="text-2xl font-semibold tracking-[-0.03em]">Dúvidas comuns</SheetTitle>
          <SheetDescription className="sr-only">Como o Fatiô decide, garantia, privacidade e custo.</SheetDescription>
        </SheetHeader>
        <div className="grid gap-5 px-5 pb-8 sm:px-6">
          <Accordion
            type="single"
            collapsible
            onValueChange={(v) => v && track("duvida_aberta", { pergunta: Number(v) + 1 })}
          >
            {QA.map(([q, a], i) => (
              <AccordionItem key={q} value={String(i)} className="border-hairline">
                <AccordionTrigger className="py-4 text-[15px] font-medium hover:no-underline">{q}</AccordionTrigger>
                <AccordionContent className="text-[15px] leading-relaxed text-muted-foreground">{a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </SheetContent>
    </Sheet>
  )
}

/** Rodapé da home: só o que o topo não tem (privacidade e os outros apps). */
const OUTROS_APPS = [
  { nome: "Calculadora 3D", href: "https://nossoprojeto3d.com.br/calculadora/", destino: "calculadora" },
  { nome: "Dicas", href: "https://nossoprojeto3d.com.br/dicas/", destino: "dicas" },
]

export function Footer() {
  return (
    <footer className="border-t border-hairline max-sm:[@media(max-height:719px)]:hidden">
      <div className="mx-auto flex max-w-6xl items-center justify-center gap-6 px-4 py-4 text-[0.8125rem] text-muted-foreground sm:justify-between sm:px-6 lg:py-5">
        <p className="flex items-center gap-2">
          <ShieldCheck weight="duotone" className="size-[18px] shrink-0 text-primary-ink" />
          Seu arquivo não sai do navegador
        </p>
        <nav aria-label="Outros apps da Nosso Projeto 3D" className="flex items-center gap-5 max-sm:hidden">
          {OUTROS_APPS.map((a) => (
            <a
              key={a.destino}
              href={a.href}
              target="_blank"
              rel="noopener"
              onClick={() => track("clique_externo", { destino: a.destino, local: "fatio_rodape" })}
              className="group flex items-center gap-1 rounded-md transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {a.nome}
              <ArrowUpRight weight="bold" aria-hidden="true" className="size-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </a>
          ))}
        </nav>
      </div>
    </footer>
  )
}
