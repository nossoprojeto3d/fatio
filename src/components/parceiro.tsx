import { ArrowUpRight } from "@phosphor-icons/react"

import { track } from "@/lib/analytics"
import { cn } from "@/lib/utils"

/* Cupom da Voolt3D (link de afiliado), o mesmo da calculadora.
   O clique vai para o GA como "clique_afiliado" (igual à calculadora), com o
   lugar de onde veio em "local" para comparar os dois apps. */
const VOOLT = {
  url: "https://afiliado.c2cseller.com/voolt3d-nosso-projeto-6cd02a0e9be16375",
  cupom: "NOSSOPROJETO",
}
const LOGO = `${import.meta.env.BASE_URL}voolt3d.webp`

type Local = "fatio_lateral" | "fatio_celular"

function clicou(local: Local) {
  track("clique_afiliado", { parceiro: "voolt3d", local })
}

/** Faixa do cupom no passo Sua peça: embaixo da peça no computador, no fim das perguntas no celular. */
export function Parceiro({ local, className }: { local: Local; className?: string }) {
  return (
    <a
      href={VOOLT.url}
      target="_blank"
      rel="sponsored noopener"
      onClick={() => clicou(local)}
      aria-label={`Até 8% de desconto em filamentos na Voolt3D com o cupom ${VOOLT.cupom} (abre em outra aba)`}
      className={cn(
        "group flex h-13 items-center gap-3 overflow-hidden rounded-xl border border-hairline-strong bg-card/50 pr-3.5 outline-none transition-[border-color,background-color] duration-300 hover:border-primary/50 hover:bg-card focus-visible:ring-[3px] focus-visible:ring-ring/50",
        className
      )}
    >
      {/* fundo branco: a logo é roxa e some no fundo escuro */}
      <span className="flex h-full shrink-0 items-center bg-white px-3 lg:px-4">
        <img src={LOGO} alt="" width={640} height={162} className="h-5 w-auto" loading="lazy" decoding="async" />
      </span>
      <span className="flex min-w-0 flex-1 flex-wrap gap-x-2 text-sm leading-snug">
        <span className="font-medium">Até 8% off em filamentos</span>
        <span className="text-muted-foreground">
          cupom <span className="font-mono font-medium text-primary-ink">{VOOLT.cupom}</span>
        </span>
      </span>
      <ArrowUpRight weight="bold" aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary-ink max-[359px]:hidden" />
    </a>
  )
}
