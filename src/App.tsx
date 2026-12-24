import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m, useReducedMotion } from "motion/react"
import { toast } from "sonner"
import {
  ArrowRight,
  ArrowUpRight,
  CaretLeft,
  CaretRight,
  ChatCircleText,
  ClipboardText,
  Check,
  CircleNotch,
  Copy,
  Cube,
  DownloadSimple,
  FileArrowUp,
  InstagramLogo,
  UploadSimple,
  Warning,
  WarningOctagon,
} from "@phosphor-icons/react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { NativeSelect } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"
import { Toaster } from "@/components/ui/sonner"
import { Duvidas, Footer } from "@/components/faq"
import { Parceiro } from "@/components/parceiro"
import { cn } from "@/lib/utils"
import { esquecerPassos, esquecerTudo, guardarArquivo, guardarPassos, lerAndamento } from "@/lib/andamento"
import { track } from "@/lib/analytics"
import { ConsentBanner } from "@/components/consent-banner"
import { applyChanges, brandOf, buildModified, buildSummary, detect, evaluateChanges, extractJson, fmtVal, makeExample, openProject, otherBrand, PLATES, slicer, swapFilament, swapPlate, type Materiais, type Project } from "@/lib/threemf"
import { autoAdjust, guardAi, joinChanges, RULES, USES, type Linha, type Peca, type UseId } from "@/lib/automatico"

// A cena 3D é pesada (Three.js): carrega à parte, depois do resto da página.
const PrintScene = lazy(() => import("@/components/print-scene"))

// Logo da marca em cor única, no laranja da página (gerado a partir do logo do catálogo).
const LOGO = import.meta.env.BASE_URL + "logo.png"
const INSTAGRAM = "https://instagram.com/nossoprojeto3d"

// A Voolt3D é a parceira: vem primeiro (Junior, 24/12/2026)
const BRANDS = ["Voolt3D", "Multifila", "Bambu Lab", "3D Lab", "Polymaker", "eSun", "Sunlu", "Creality", "Elegoo", "Overture", "Hatchbox", "Prusament", "Anycubic", "Outros"]
/** Nome no programa e a dica para reconhecer a placa na mão */
const PLACAS = [["Textured PEI Plate", "áspera"], ["High Temp Plate", "PEI liso"], ["Cool Plate", "Cool Plate"], ["Supertack Plate", "Cool Plate SuperTack"], ["Engineering Plate", "Engineering Plate"], ["Epoxy Resin Plate", "resina epóxi"]]
/** Creality: só entra modelo com temperatura máxima na ficha oficial. Bico menor que o normal, veja limitsFor em threemf.js. */
const IMPRESSORAS: Record<string, string[]> = {
  "Bambu Lab": ["A1", "A1 mini", "A2L", "P1P", "P1S", "P2S", "X1 Carbon", "X1E", "X2D", "H2S", "H2D", "H2D Pro", "H2C"],
  Creality: ["Ender-3 V3 SE", "Ender-3 V3 KE", "Ender-3 V3", "K1", "K1C", "K1 Max", "K1 SE", "Hi", "K2", "K2 Pro", "K2 Plus", "SPARKX i7", "SPARKX i8"],
}
const MATERIAIS = ["PLA", "PETG", "TPU", "ABS", "ASA", "PC", "PA", "PLA-CF", "PETG-CF"]
const BICOS = ["0.2", "0.4", "0.6", "0.8"]
/** Os bicos que o Creality Print tem para cada modelo. */
const bicosDe = (n: string) => (/Ender-3 V3 [SK]E$|SPARKX i8$/.test(n) ? ["0.4"] : /Creality (K1|Ender)/.test(n) ? BICOS.slice(1) : BICOS)
/** A SuperTack é só da Bambu, e a Epóxi, só da Creality. Sem impressora escolhida, todas aparecem. */
const placaServe = (impressora: string, n: string, perfis: Materiais | null) =>
  !impressora || (brandOf(impressora) === "Creality" ? n !== "Supertack Plate" : n !== "Epoxy Resin Plate" && !perfis?.semPlaca[impressora]?.includes(n))
const PREFS_KEY = "ajuste3mf.prefs"
const IAS = [
  { nome: "Claude", logo: "ia/claude.svg", href: "https://claude.ai/new", destino: "claude.ai" },
  { nome: "ChatGPT", logo: "ia/chatgpt.svg", href: "https://chatgpt.com/", destino: "chatgpt.com" },
  { nome: "Gemini", logo: "ia/gemini.svg", href: "https://gemini.google.com/app", destino: "gemini.google.com" },
]
// O navegador de dentro do Instagram e do Facebook pode não baixar arquivos gerados na página.
const NAVEGADOR_INTERNO = /Instagram|FBAN|FBAV/.test(navigator.userAgent)

const TITULO = "text-[1.625rem] leading-tight font-semibold tracking-[-0.03em] outline-none lg:text-[1.75rem]"
/** Coluna de leitura no computador: no máximo 34rem, no meio da metade, para campo e botão não esticarem em monitor largo. */
const COLUNA = "lg:px-[max(2rem,calc((100%-34rem)/2))]"
const CAMPO = "has-[option[value='']:checked]:text-muted-foreground focus:border-primary h-11 w-full pr-8 rounded-xl bg-background/60 text-base md:text-base dark:bg-background/60"
const OPCAO =
  "flex min-h-11 cursor-pointer items-center rounded-xl border border-input px-3 py-2 text-[0.9375rem] leading-tight text-foreground/85 transition-colors hover:border-primary/60 has-checked:border-primary has-checked:bg-primary/10 has-checked:text-foreground has-focus:border-primary/60 has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
const RODAPE = cn("sticky bottom-0 z-10 grid border-t border-hairline bg-card px-4 py-3 sm:px-6 lg:py-4", COLUNA)

type Tela = "home" | "ferramenta"
/** Em que passo está a entrada atual do histórico. Sem número: 1 na ferramenta, 0 no início. */
const passoDoHistorico = () => (location.hash === "#ferramenta" ? ((history.state as { passo?: number } | null)?.passo ?? 1) : 0)
const lerTela = (): Tela => (location.hash === "#ferramenta" ? "ferramenta" : "home")

// No exemplo não há IA para consultar: esta é a resposta que ela daria.
const RESPOSTA_EXEMPLO = JSON.stringify({
  alteracoes: [
    { chave: "nozzle_temperature", valor: 225, motivo: "Um pouco mais quente, as camadas grudam melhor." },
    { chave: "outer_wall_speed", valor: 120, motivo: "Mais devagar por fora, a parede sai mais lisa e firme." },
  ],
})

const EASE = [0.22, 1, 0.36, 1] as const

const lerPrefs = () => {
  try {
    return (JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") || {}) as Record<string, unknown>
  } catch {
    return {}
  }
}
/** Mede as peças fora da tela principal, para não travar. Avisa até duas vezes: as medidas e, depois, a posição melhor.
 *  Passa null se não der para medir. */
function medir(buf: ArrayBuffer, atual: { current: Worker | null }, avisar: (p: Peca[] | null) => void) {
  atual.current?.terminate()
  const w = new Worker(new URL("./lib/analise.worker.js", import.meta.url), { type: "module" })
  atual.current = w
  let mediu = false
  const desistir = () => {
    w.terminate()
    if (!mediu && atual.current === w) avisar(null)
  }
  const prazo = setTimeout(desistir, 60000)
  w.onmessage = (e: MessageEvent<{ pecas?: Peca[]; fim?: boolean }>) => {
    if (!e.data.pecas) return desistir()
    mediu = true
    avisar(e.data.pecas)
    if (e.data.fim) {
      clearTimeout(prazo)
      w.terminate()
    }
  }
  w.onerror = desistir
  w.postMessage(buf)
}

/** Foca e põe no meio: o rodapé fixo cobriria o campo no celular pequeno. */
function focarCampo(id: string) {
  // "-cel" é a versão do celular do mesmo campo: vale a que está na tela
  const campo = [id, `${id}-cel`].map((i) => document.getElementById(i)).find((e) => e?.offsetParent)
  campo?.focus({ preventScroll: true })
  campo?.scrollIntoView({ block: "center" })
  if (campo instanceof HTMLSelectElement) {
    try {
      campo.showPicker()
    } catch {
      /* navegador sem showPicker: o campo já está em foco */
    }
  }
}

/** Copia na hora do toque. A cópia antiga vem primeiro porque é imediata: a nova pode falhar quando outra aba abre junto. */
async function copiar(texto: string) {
  const ta = document.createElement("textarea")
  ta.value = texto
  ta.readOnly = true
  ta.style.cssText = "position:fixed;top:0;opacity:0;font-size:16px"
  document.body.append(ta)
  ta.select()
  ta.setSelectionRange(0, texto.length)
  const deu = document.execCommand("copy")
  ta.remove()
  if (!deu) await navigator.clipboard.writeText(texto)
}

/** Os nomes internos do Bambu Studio em português. Os padrões de preenchimento sem tradução comum ficam como estão. */
const NOMES: Record<string, string> = {
  classic: "clássico", arachne: "Arachne", nearest: "mais perto", aligned: "alinhada", back: "atrás", random: "espalhada",
  monotonic: "monotônico", monotonicline: "linhas monotônicas", alignedrectilinear: "linhas alinhadas", concentric: "concêntrico",
  "no ironing": "desligado", top: "todos os topos", topmost: "só o topo mais alto", solid: "todas as camadas cheias", "not apply": "não", "all top": "todos os topos",
  grid: "grade", gyroid: "ondas (giroide)", honeycomb: "colmeia", "3dhoneycomb": "colmeia 3D", cubic: "cúbico", adaptivecubic: "cúbico adaptável", supportcubic: "cúbico de apoio",
  line: "linhas", triangles: "triângulos", "tri-hexagon": "triângulos e hexágonos", lightning: "relâmpago", crosshatch: "hachura cruzada", "zig-zag": "zigue-zague",
  "normal(auto)": "normal, automático", "tree(auto)": "árvore, automático", "normal(manual)": "normal, manual", "tree(manual)": "árvore, manual",
  default: "padrão", snug: "justo", tree_slim: "árvore fina", tree_strong: "árvore forte", tree_hybrid: "árvore híbrida", organic: "árvore orgânica", tree_organic: "árvore orgânica",
  auto_brim: "automática", brim_ears: "orelhas", outer_only: "por fora", inner_only: "por dentro", outer_and_inner: "por fora e por dentro", no_brim: "sem borda",
}

/** O valor como aparece na lista: lista de valores iguais vira um só, e liga/desliga vira palavra. */
function valor(l: Linha, v: unknown) {
  const um = Array.isArray(v) && v.every((x) => x === v[0]) ? v[0] : v
  if (l.spec?.type === "bool") return String(um) === "1" ? "ligado" : "desligado"
  return l.spec?.type === "enum" ? (NOMES[String(um)] ?? String(um)) : fmtVal(l.spec, um).replaceAll(".", ",")
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

/** Atualiza a posição do brilho da borda (.spotlight) sem re-renderizar o React. */
function trackSpot(e: React.PointerEvent<HTMLElement>) {
  const el = e.currentTarget
  const r = el.getBoundingClientRect()
  el.style.setProperty("--mx", `${e.clientX - r.left}px`)
  el.style.setProperty("--my", `${e.clientY - r.top}px`)
}

function Aviso({ children }: { children: ReactNode }) {
  return (
    <p className="mt-2 flex items-start gap-2.5 rounded-xl bg-warn-bg px-3.5 py-3 text-[0.9375rem] leading-snug text-warn">
      <Warning weight="duotone" className="mt-0.5 size-5 shrink-0" />
      {children}
    </p>
  )
}

/** Ação secundária. */
function LinkAcao({ onClick, className, children }: { onClick: () => void; className?: string; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={cn("min-h-11 rounded text-sm text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50", className)}>
      {children}
    </button>
  )
}

/** Traz o erro para a vista quando ele aparece: no celular a tela pode estar rolada. */
const mostrar = (e: HTMLElement | null) => e?.scrollIntoView({ block: "center" })

/** O voltar e os passos: com nome no computador, em barrinhas no celular (presas no alto ao rolar). Os já feitos levam de volta. */
function Etapas({ nomes, atual, onVoltar }: { nomes: string[]; atual: number; onVoltar: (passo: number) => void }) {
  return (
    <div className={cn("flex shrink-0 items-center gap-x-1 px-4 max-lg:sticky max-lg:top-0 max-lg:z-20 max-lg:rounded-t-3xl max-lg:bg-card max-lg:pt-1 sm:px-6 lg:border-b lg:border-hairline lg:py-1.5", COLUNA)}>
    <Button variant="ghost" size="icon" className="-ml-3 size-11 shrink-0 text-muted-foreground hover:text-foreground lg:size-10" onClick={() => onVoltar(atual - 1)} aria-label="Voltar">
      <CaretLeft weight="bold" className="size-5" />
    </Button>
    <ol className="flex min-w-0 flex-1 gap-x-1.5 lg:gap-x-4">
      {nomes.map((nome, i) => {
        const n = i + 1
        const conteudo = (
          <>
            <span className={cn("h-1 flex-1 rounded-full lg:hidden", atual >= n ? "bg-primary" : "bg-input")} />
            <span className={cn("grid size-6 place-items-center rounded-full border text-xs font-semibold max-lg:hidden", atual === n ? "border-primary bg-primary text-primary-foreground" : atual > n ? "border-primary text-primary-ink" : "border-input")}>
              {atual > n ? <Check weight="bold" aria-hidden="true" /> : n}
            </span>
            <span className="max-lg:sr-only">{nome}</span>
          </>
        )
        const base = "flex min-h-11 w-full items-center gap-2 rounded text-sm lg:min-h-10"
        return (
          <li key={nome} aria-current={atual === n ? "step" : undefined} className="max-lg:flex-1">
            {atual > n ? (
              <button type="button" aria-label={`Voltar para ${nome}`} onClick={() => onVoltar(n)} className={cn(base, "cursor-pointer text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:hover:underline lg:hover:underline-offset-4")}>
                {conteudo}
              </button>
            ) : (
              <span className={cn(base, atual === n ? "font-medium" : "text-muted-foreground")}>{conteudo}</span>
            )}
          </li>
        )
      })}
    </ol>
    </div>
  )
}

/** A imagem da peça: a capa do projeto ou uma placa por vez, com setas (no celular, também arrastando). */
function ImagemPeca({ imagens, className }: { imagens: string[]; className?: string }) {
  const trilho = useRef<HTMLDivElement>(null)
  const [atual, setAtual] = useState(0)
  const reduce = useReducedMotion()
  const n = imagens.length
  function ir(passo: number) {
    const t = trilho.current
    t?.scrollTo({ left: ((atual + passo + n) % n) * t.clientWidth, behavior: reduce ? "auto" : "smooth" })
  }
  return (
    <div role="group" aria-label={n > 1 ? "Placas do projeto" : "A peça do projeto"} className={cn("relative bg-[radial-gradient(circle_at_50%_45%,#4b4f58,#1b1c20_78%)]", className)}>
      {n ? (
        <div
          ref={trilho}
          onScroll={(e) => setAtual(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
          className="absolute inset-0 flex snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {imagens.map((src, i) => (
            <img key={src} src={src} alt={n > 1 ? `Placa ${i + 1}` : ""} className={cn("size-full shrink-0 snap-center object-contain p-3 max-lg:pb-8 lg:p-5", n > 1 && "px-14 max-lg:pt-10 lg:px-14")} />
          ))}
        </div>
      ) : (
        <Cube weight="duotone" className="absolute inset-0 m-auto size-16 text-primary-ink max-lg:bottom-5 max-lg:size-14" />
      )}
      {n > 1 && (
        <>
          <Button variant="outline" size="icon" aria-label="Placa anterior" onClick={() => ir(-1)} className="absolute top-1/2 left-2 size-11 -translate-y-1/2 rounded-full max-lg:-mt-2.5 dark:bg-card/80 dark:hover:bg-card">
            <CaretLeft weight="bold" className="size-5" />
          </Button>
          <Button variant="outline" size="icon" aria-label="Próxima placa" onClick={() => ir(1)} className="absolute top-1/2 right-2 size-11 -translate-y-1/2 rounded-full max-lg:-mt-2.5 dark:bg-card/80 dark:hover:bg-card">
            <CaretRight weight="bold" className="size-5" />
          </Button>
          <span aria-live="polite" className="absolute top-2 left-1/2 -translate-x-1/2 rounded-full bg-card/80 px-3 py-1 text-sm font-medium whitespace-nowrap tabular-nums lg:top-auto lg:bottom-4">
            Placa {atual + 1} de {n}
          </span>
        </>
      )}
    </div>
  )
}

function HeroTitle() {
  const words = "Seu arquivo pronto para imprimir.".split(" ")
  return (
    <h1 id="hero-title" className="grid gap-[0.35em] font-semibold">
      <span className="sr-only">Fatiô: seu arquivo pronto para imprimir.</span>
      {/* O nome é a marca, grande e em laranja; a promessa vem logo abaixo */}
      <span aria-hidden="true" className="block overflow-hidden pb-[0.06em]">
        <m.span
          className="block text-[clamp(2.6rem,min(11vw,10dvh),6.25rem)] leading-[0.95] tracking-[-0.055em] text-primary"
          initial={{ y: "105%" }}
          animate={{ y: 0 }}
          transition={{ duration: 0.9, delay: 0.05, ease: EASE }}
        >
          Fatiô
        </m.span>
      </span>
      {/* O reflexo (.shine) fica em cada palavra, por dentro da animação: no Safari, o texto recortado
          num pai some quando os filhos animam numa camada própria. */}
      <span aria-hidden="true" className="text-[clamp(1.4rem,min(4.2vw,4.4dvh),2.75rem)] leading-[1.1] tracking-[-0.035em]">
        {words.map((w, i) => (
          <span key={i} className="inline-block overflow-hidden pb-[0.08em] align-top">
            <m.span
              className="inline-block"
              initial={{ y: "105%" }}
              animate={{ y: 0 }}
              transition={{ duration: 0.9, delay: 0.2 + i * 0.06, ease: EASE }}
            >
              <span className="shine" style={{ animationDelay: `${1 + i * 0.12}s` }}>
                {w}
              </span>
            </m.span>
          </span>
        )).flatMap((el, i) => (i < words.length - 1 ? [el, " "] : [el]))}
      </span>
    </h1>
  )
}

export default function App() {
  const [arquivo, setProject] = useState<Project | null>(null)
  const [meuBico, setMeuBico] = useState("")
  // Não fica guardado: muda de peça para peça, ao contrário da impressora e do bico
  const [material, setMaterial] = useState("")
  const [placa, setPlaca] = useState("")
  const [fileName, setFileName] = useState("")
  const [isExample, setIsExample] = useState(false)
  const [fileError, setFileError] = useState("")
  const [dragOver, setDragOver] = useState(false)
  const [marca, setMarca] = useState("")
  // Impressora, bico e marca não ficam guardados: a pessoa confirma a cada arquivo (Junior, 24/12/2026).
  const [minha, setMinha] = useState("")
  const [usoTexto, setUsoTexto] = useState("")
  const [uso, setUso] = useState<UseId | "">("")
  const [pecas, setPecas] = useState<Peca[] | null>(null)
  const [medindo, setMedindo] = useState(false)
  const [iaNome, setIaNome] = useState(() => IAS.find((a) => a.nome === lerPrefs().ia)?.nome ?? IAS[0].nome)
  const [copiado, setCopiado] = useState(false)
  const [mandou, setMandou] = useState(false) // já copiou o pedido (até à mão): só então dá para ir à resposta
  const [respondendo, setRespondendo] = useState(false)
  const [paste, setPaste] = useState("")
  const [perfis, setPerfis] = useState<Materiais | null>(null)
  useEffect(() => {
    // Sem a tabela (rede caiu), o Conferir manda trocar o filamento no Bambu Studio.
    import("@/lib/materiais.json").then((m) => setPerfis(m.default as unknown as Materiais), () => {})
  }, [])
  const [linhas, setLinhas] = useState<Linha[] | null>(null) // null: a IA ainda não respondeu
  const [fora, setFora] = useState<string[]>([]) // "chave: motivo" do que a IA pediu e não entrou
  const [applied, setApplied] = useState(false)
  const [applyError, setApplyError] = useState("")
  const [removeOv, setRemoveOv] = useState(false)
  const [downloaded, setDownloaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [ia, setIa] = useState(false)
  const [descartar, setDescartar] = useState(false) // tocou em "Otimizar outro arquivo" sem ter baixado
  const [arquivoId, setArquivoId] = useState(0) // 0: nada para guardar (sem arquivo ou exemplo)
  const [pronto, setPronto] = useState(false) // já procurou o que ficou guardado

  const worker = useRef<Worker | null>(null)
  const [inteiro, setInteiro] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const toolRef = useRef<HTMLElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const focusOnEnter = useRef(false)
  const reduce = useReducedMotion()

  // Duas telas: a home explica e a ferramenta fica em #ferramenta (o voltar do navegador volta à home)
  const [tela, setTela] = useState<Tela>(lerTela)
  const [duvidas, setDuvidas] = useState(false)
  const veioDaHome = useRef(false)
  useEffect(() => {
    const onHash = () => setTela(lerTela())
    window.addEventListener("hashchange", onHash)
    return () => window.removeEventListener("hashchange", onHash)
  }, [])
  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [tela])

  function guardarPref(nova: Record<string, string>) {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ ...lerPrefs(), ...nova }))
    } catch {
      /* sem armazenamento */
    }
  }

  function escolherMarca(v: string) {
    setMarca(v)
    limparIa()
  }

  function escolherImpressora(v: string) {
    setMinha(v)
    if (!placaServe(v, placa, perfis)) setPlaca("")
    if (!bicosDe(v).includes(meuBico)) setMeuBico("")
    limparIa()
  }

  function escolherBico(v: string) {
    setMeuBico(v)
    limparIa()
  }

  // Arrastar um .3mf para qualquer lugar da página abre o arquivo.
  const onFileRef = useRef<(f?: File) => Promise<void>>(async () => {})
  onFileRef.current = onFile
  useEffect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files")
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth++
      setDragOver(true)
    }
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragOver(false)
    }
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth = 0
      setDragOver(false)
      void onFileRef.current(e.dataTransfer?.files[0])
    }
    window.addEventListener("dragenter", enter)
    window.addEventListener("dragover", over)
    window.addEventListener("dragleave", leave)
    window.addEventListener("drop", drop)
    return () => {
      window.removeEventListener("dragenter", enter)
      window.removeEventListener("dragover", over)
      window.removeEventListener("dragleave", leave)
      window.removeEventListener("drop", drop)
    }
  }, [])

  // O exemplo é sempre do bico e do material dele
  const project = useMemo(
    () => arquivo && (isExample ? arquivo : swapPlate(swapFilament({ ...arquivo, printer: minha, nozzle: meuBico, material, plate: placa, noPlates: perfis?.semPlaca[minha] }, perfis, minha), perfis)),
    [arquivo, isExample, meuBico, material, placa, perfis, minha]
  )
  const lido = useMemo(() => (project ? detect(project) : null), [project])
  // O exemplo é sempre da impressora dele: não faz sentido avisar para trocar.
  const impressora = (!isExample && minha) || lido?.printer || ""
  const auto = useMemo(() => (project && !medindo ? autoAdjust(project, uso || "dia", pecas, impressora) : { items: [], warnings: [], swap: "" }), [project, medindo, uso, pecas, impressora])
  // A IA parte do projeto já ajustado e recebe o que o Fatiô mediu, fez, avisou e as regras dele, para somar por cima.
  const base = useMemo(() => (project ? applyChanges(project, auto.items) : null), [project, auto])
  const usoAtual = USES.find((u) => u.id === uso)
  const deOutraMarca = !!arquivo && !isExample && otherBrand(arquivo, minha)
  const programa = project ? slicer(project) : "Bambu Studio"
  // O Fatiô pergunta tudo e não preenche nada pelo arquivo: quem baixou o 3MF pronto nem sabe o que veio nele (Junior, 24/12/2026).
  const falta: [campo: string, aviso: string] | undefined = isExample
    ? undefined
    : !minha ? ["fPrinter", "Selecione a sua impressora"]
    : deOutraMarca ? ["file", "Enviar outro arquivo"]
    : !meuBico ? ["fBico", "Selecione o bico"]
    : !placa ? ["fPlaca", "Selecione a placa da mesa"]
    : !uso ? ["fServe", "Conte para que serve a peça"]
    : uso === "outro" && !usoTexto.trim() ? ["fUso", "Escreva para que serve a peça"]
    : !marca ? ["fBrand", "Selecione a marca do filamento"]
    : !material ? ["fMaterial", "Selecione o material"]
    : undefined
  const usoDito = uso === "outro" ? usoTexto.trim() : ""
  const summary = useMemo(
    () => (ia && base ? buildSummary(base, { printer: impressora, brand: marca || "Multifila", use: usoDito || usoAtual?.summary || "" }, fileName, { pieces: pecas, applied: auto.items, warnings: auto.warnings, rules: RULES }) : ""),
    [ia, base, impressora, marca, usoAtual, usoDito, fileName, pecas, auto]
  )
  // O que fica à vista antes da IA: sem os ajustes do Fatiô, que só aparecem no Conferir
  const previa = useMemo(
    () => (ia && project ? buildSummary(project, { printer: impressora, brand: marca || "Multifila", use: usoDito || usoAtual?.summary || "" }, fileName, { pieces: pecas, applied: [], warnings: [], rules: RULES }) : ""),
    [ia, project, impressora, marca, usoAtual, usoDito, fileName, pecas]
  )
  const imagens = useMemo(() => arquivo?.thumbs.map((b) => URL.createObjectURL(b)) ?? [], [arquivo])
  useEffect(() => () => imagens.forEach((u) => URL.revokeObjectURL(u)), [imagens])

  const marcadas = linhas?.filter((l) => l.on) ?? []
  const trocou = !!(project?.swapped || project?.plateFrom) // trocar o material ou a placa já é uma mudança
  const podeBaixar = marcadas.length > 0 || trocou
  const comAjusteProprio = marcadas.filter((l) => l.conflicts.length > 0)
  const iaAtual = IAS.find((a) => a.nome === iaNome)!

  function abrirFerramenta() {
    if (location.hash === "#ferramenta") return
    veioDaHome.current = true
    location.hash = "ferramenta"
    track("abrir_ferramenta")
  }

  // Voltar um passo por vez, na seta do app e no voltar do celular: cada passo é uma entrada no histórico, com o número dele.
  // 0 início, 1 sua peça (com ou sem arquivo), 2 sua IA, 3 resposta, 4 conferir.
  const passo = tela === "home" ? 0 : !project || !ia ? 1 : applied ? 4 : respondendo ? 3 : 2
  const passoAtual = useRef(passo)
  passoAtual.current = passo
  useEffect(() => {
    if (!pronto) return // ao recarregar, espera voltar ao passo em que a pessoa estava
    const noHistorico = passoDoHistorico()
    for (let n = noHistorico + 1; n <= passo; n++) if (n > 1) history.pushState({ passo: n }, "", "#ferramenta")
    if (passo > 0 && passo < noHistorico) history.go(passo - noHistorico)
  }, [passo, pronto])
  const irParaPasso = useRef<(n: number) => void>(() => {})
  irParaPasso.current = (n) => {
    const agora = passoAtual.current
    if (!n || !agora || n === agora) return
    if (n > agora) {
      // Avançar no navegador só vale até onde ainda há o que mostrar.
      const podeIr = !project || falta ? 1 : linhas ? 4 : mandou ? 3 : 2
      if (n > podeIr) return history.go(agora - n)
    }
    focusOnEnter.current = true
    setDownloaded(false)
    setDescartar(false)
    setApplied(n === 4)
    setRespondendo(n >= 3)
    setIa(n >= 2)
  }
  useEffect(() => {
    const onPop = () => irParaPasso.current(passoDoHistorico())
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [])

  function voltarHome() {
    if (veioDaHome.current) {
      veioDaHome.current = false
      history.go(-passo)
    } else {
      history.pushState(null, "", location.pathname + location.search)
      setTela("home")
    }
  }

  function scrollToTool() {
    abrirFerramenta()
    const el = toolRef.current
    if (!el) return
    const top = el.getBoundingClientRect().top
    if (top < 0 || top > window.innerHeight * 0.5) el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" })
  }

  function limparIa() {
    setLinhas(null)
    setFora([])
    setApplied(false)
    setApplyError("")
    setRemoveOv(false)
    setDownloaded(false)
    setDescartar(false)
    setCopiado(false)
    setMandou(false)
    setRespondendo(false)
    setPaste("")
  }

  /** Volta para a primeira etapa sem nada da peça anterior. Só a IA fica: é da pessoa. */
  function recomecar() {
    focusOnEnter.current = true
    esquecerTudo()
    setArquivoId(0)
    limparIa()
    setIa(false)
    setProject(null)
    setFileName("")
    setIsExample(false)
    setPecas(null)
    setUso("")
    setUsoTexto("")
    setMaterial("")
    setPlaca("")
    setMinha("")
    setMeuBico("")
    setMarca("")
    setInteiro(false)
    setFileError("")
  }

  function continuar() {
    focusOnEnter.current = true
    setIa(true)
    track("refinar_com_ia")
  }

  function responder() {
    focusOnEnter.current = true
    setMandou(true)
    setRespondendo(true)
  }

  function marcar(chave: string, on: boolean) {
    setLinhas((ls) => ls?.map((l) => (l.key === chave ? { ...l, on } : l)) ?? null)
    setDownloaded(false)
  }

  function escolherUso(u: UseId) {
    if (u === uso) return
    setUso(u)
    limparIa()
    track("uso_escolhido", { uso: u })
    if (u === "outro") requestAnimationFrame(() => focarCampo("fUso"))
  }

  // Se o celular recarregar a página durante a ida à IA, a pessoa volta para onde estava (Junior, 24/12/2026).
  const temArquivo = useRef(false)
  useEffect(() => {
    void (async () => {
      const g = await lerAndamento()
      try {
        const p = g && (await openProject(g.buf))
        if (!g || !p || temArquivo.current) return // já escolheu outro arquivo enquanto isso
        setProject(p)
        setArquivoId(g.id)
        setFileName(g.nome)
        setMinha(g.minha)
        setMeuBico(g.meuBico)
        setPlaca(g.placa)
        setUso(g.uso)
        setUsoTexto(g.usoTexto)
        setMarca(g.marca)
        setMaterial(g.material)
        setPecas(g.pecas)
        setIa(g.ia)
        setMandou(g.mandou)
        setRespondendo(g.respondendo)
        setApplied(g.applied)
        setPaste(g.paste)
        setLinhas(g.linhas)
        setFora(g.fora)
        setRemoveOv(g.removeOv)
      } catch {
        esquecerTudo()
      } finally {
        setPronto(true)
      }
    })()
  }, [])
  const guardar = !!arquivo && !medindo && !falta && !downloaded
  useEffect(() => {
    if (!arquivoId) return
    if (guardar) guardarPassos({ id: arquivoId, nome: fileName, minha, meuBico, placa, uso, usoTexto, marca, material, pecas, ia, mandou, respondendo, applied, paste, linhas, fora, removeOv })
    else esquecerPassos()
  }, [guardar, arquivoId, fileName, minha, meuBico, placa, uso, usoTexto, marca, material, pecas, ia, mandou, respondendo, applied, paste, linhas, fora, removeOv])

  async function handleBuffer(buf: ArrayBuffer, name: string, example: boolean) {
    setFileError("")
    try {
      const p = await openProject(buf)
      temArquivo.current = true
      const id = example ? 0 : Date.now()
      if (id) guardarArquivo(id, buf)
      else esquecerTudo()
      setArquivoId(id)
      setProject(p)
      setFileName(name)
      setIsExample(example)
      limparIa()
      setIa(false)
      // O que a pessoa respondeu antes de escolher o primeiro arquivo vale para ele
      if (project || example) setUsoTexto("")
      // O exemplo é um suporte de parede; o uso dele não pode sobrar para o arquivo da pessoa.
      setUso((u) => (example ? "forca" : isExample || (project && u === "outro") ? "" : u))
      setPecas(null)
      setMedindo(true)
      medir(buf, worker, (r) => {
        setPecas(r)
        setMedindo(false)
      })
      track("arquivo_lido", { exemplo: example })
      requestAnimationFrame(scrollToTool)
    } catch (e) {
      setProject(null)
      setFileError((e as Error).message)
      requestAnimationFrame(scrollToTool)
    }
  }

  async function onFile(file?: File) {
    if (!file) return
    if (!/\.3mf$/i.test(file.name)) {
      setFileError("Este arquivo não é um .3mf. No programa da sua impressora, salve a peça como projeto e envie o .3mf aqui.")
      setProject(null)
      requestAnimationFrame(scrollToTool)
      return
    }
    let buf: ArrayBuffer
    try {
      buf = await file.arrayBuffer()
    } catch {
      setFileError("Não conseguimos ler o arquivo. Tente escolher de novo, por favor.")
      setProject(null)
      return
    }
    await handleBuffer(buf, file.name, false)
  }

  async function loadExample() {
    await handleBuffer(await makeExample(), "projeto-exemplo.3mf", true)
  }

  async function copiarPedido() {
    setMandou(true)
    try {
      const copia = copiar(summary)
      setCopiado(true)
      track("resumo_copiado")
      track("clique_externo", { destino: iaAtual.destino })
      await copia
    } catch {
      setCopiado(false)
      setInteiro(true)
      requestAnimationFrame(() => {
        focarCampo("summary")
        ;(document.getElementById("summary") as HTMLTextAreaElement | null)?.select()
      })
      toast.info("O pedido já está selecionado. Copie por aqui e cole na sua IA.")
    }
  }

  async function colar() {
    let texto = ""
    try {
      texto = await navigator.clipboard.readText()
    } catch {
      /* sem permissão: a pessoa cola no campo */
    }
    if (texto.trim()) return conferir(texto)
    focarCampo("paste")
  }

  function conferir(texto: string) {
    if (!project || !base) return
    setApplyError("")
    try {
      const resposta = guardAi(evaluateChanges(base, extractJson(texto)), auto.items, pecas)
      focusOnEnter.current = true
      setLinhas(joinChanges(project, auto.items, resposta))
      setFora(resposta.filter((r) => r.status === "bad").map((r) => `${r.spec?.label ?? (r.key || "Item")}: ${r.msg}`))
      setRemoveOv(false)
      setApplied(true)
      setDownloaded(false)
      track("resposta_conferida", { alteracoes: resposta.filter((r) => r.status === "change").length })
    } catch (e) {
      setApplyError((e as Error).message)
    }
  }

  async function download() {
    if (!project || !podeBaixar) return
    setBusy(true)
    try {
      const blob = await buildModified(project, marcadas, { removeOverrides: removeOv && comAjusteProprio.length > 0 })
      saveBlob(blob, fileName.replace(/\.3mf$/i, "") + "-ajustado.3mf")
      setDownloaded(true)
      setDescartar(false)
      headingRef.current?.focus() // rola até "Arquivo baixado.", que diz o que fazer agora
      track("3mf_baixado", { alteracoes: marcadas.length, modo: "ia" })
    } catch (e) {
      toast.error("Não conseguimos gerar o arquivo: " + (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const statusText = !project
    ? "Escolha o arquivo .3mf"
    : medindo
      ? "Olhando a peça"
      : downloaded
        ? `Baixado: abra no ${programa} e clique em fatiar`
        : `Passo ${passo} de 4`

  const etapas = ["Sua peça", "Pedir à IA", "Colar resposta", "Baixar"]

  const panel = {
    initial: reduce ? { opacity: 0 } : { opacity: 0, y: 18, filter: "blur(6px)" },
    animate: { opacity: 1, y: 0, filter: "blur(0px)" },
    exit: reduce ? { opacity: 0 } : { opacity: 0, y: -10, filter: "blur(4px)" },
    transition: { duration: 0.45, ease: EASE },
  }

  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation} strict>
        <a
          href="#ferramenta"
          onClick={() => (veioDaHome.current = true)}
          className="fixed top-3 left-3 z-[70] -translate-y-20 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:translate-y-0"
        >
          Pular para a ferramenta
        </a>

        <input
          ref={fileInput}
          id="file"
          name="file"
          type="file"
          // Sem accept de propósito: o iPhone não conhece .3mf e deixaria o arquivo apagado. O nome é conferido no onFile.
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            void onFile(e.target.files?.[0])
            e.target.value = ""
          }}
        />

        <div className="grain relative min-h-dvh overflow-x-clip">
          {/* Navegação flutuante */}
          <header className="fixed inset-x-0 top-3 z-40 px-3 sm:top-4">
            <div className="flex h-14 items-center justify-between gap-3 rounded-2xl border border-hairline-strong bg-background/70 px-3 shadow-[0_10px_40px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:px-4">
              <div className="flex min-w-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => tela === "ferramenta" && voltarHome()}
                  className="flex min-w-0 items-center gap-2.5 rounded-md text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <img src={LOGO} alt="" width={32} height={32} className="size-8 object-contain" />
                  <span className="flex min-w-0 items-baseline gap-x-1.5 tracking-tight max-sm:flex-col">
                    <span className="text-lg leading-tight font-semibold">Fatiô</span>
                    <span className="truncate text-[0.9375rem] text-muted-foreground max-sm:text-xs max-[359px]:hidden">por Nosso Projeto 3D</span>
                  </span>
                </button>
              </div>
              <nav aria-label="Atalhos" className="flex items-center gap-1">
                {/* Em outra aba: aqui a pessoa pode estar no meio de um arquivo */}
                {([["Calculadora", "calculadora", "calculadora"], ["Malha", "stl", "malha"], ["Dicas", "dicas", "dicas"]] as const).map(([nome, pasta, destino]) => (
                  <Button key={destino} asChild variant="ghost" className="h-9 gap-1 px-3 text-sm text-muted-foreground hover:text-foreground max-md:hidden">
                    <a href={`https://nossoprojeto3d.com.br/${pasta}/`} target="_blank" rel="noopener" onClick={() => track("clique_externo", { destino, local: "fatio_topo" })} aria-label={`${nome} (abre em outra aba)`}>
                      {nome}
                      <ArrowUpRight weight="bold" className="size-3.5" />
                    </a>
                  </Button>
                ))}
                <Button variant="ghost" className="h-9 gap-1.5 px-3 text-sm text-muted-foreground hover:text-foreground" onClick={() => setDuvidas(true)}>
                  <ChatCircleText className="size-4.5" />
                  Dúvidas
                </Button>
                <Button asChild variant="ghost" size="icon" className="text-muted-foreground hover:text-foreground">
                  <a href={INSTAGRAM} target="_blank" rel="noopener noreferrer" onClick={() => track("clique_instagram")} aria-label="Abrir o Instagram @nossoprojeto3d (abre em outra aba)">
                    <InstagramLogo className="size-5" />
                  </a>
                </Button>
              </nav>
            </div>
          </header>

          <AnimatePresence mode="wait" initial={false}>
          {tela === "home" ? (
          <m.div key="home" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} className="flex min-h-dvh flex-col overflow-clip">
          {/* Hero */}
          <section aria-labelledby="hero-title" className="relative isolate flex flex-1 items-stretch lg:items-center">
            <div aria-hidden="true" className="bed-grid pointer-events-none absolute inset-0 -z-10" />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-[18%] right-[-10%] -z-10 size-[min(70vw,640px)] rounded-full opacity-40 blur-3xl max-lg:top-[48%] max-lg:right-[-30%]"
              style={{ background: "radial-gradient(circle, color-mix(in oklab, var(--primary) 55%, transparent), transparent 65%)" }}
            />
            <div className="mx-auto flex w-full max-w-[75rem] flex-col gap-6 px-4 pt-24 pb-4 sm:px-6 lg:grid lg:items-center sm:pt-28 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-10 lg:pt-24 lg:pb-6">
              <div className="grid gap-6">
                <m.p
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.6, ease: EASE }}
                  className="flex w-fit items-center gap-2 rounded-full border border-hairline-strong bg-card/60 px-3 py-1 text-[0.8125rem] text-muted-foreground"
                >
                  <Cube weight="duotone" className="size-4 text-primary-ink" />
                  Para Bambu Lab e Creality
                </m.p>
                <HeroTitle />
                <m.p
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.7, delay: 0.45, ease: EASE }}
                  className="max-w-[44ch] text-lg leading-relaxed text-muted-foreground"
                >
                  Envie seu projeto do Bambu Studio ou do Creality Print. O Fatiô mede a peça, a sua IA completa e você baixa o arquivo ajustado.
                </m.p>
                <m.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.7, delay: 0.55, ease: EASE }}
                  className="flex flex-wrap items-center gap-3"
                >
                  <Button size="lg" className="btn-hot h-12 rounded-xl px-5 text-[0.9375rem] max-sm:flex-1" onClick={abrirFerramenta}>
                    Começar
                    <ArrowRight weight="bold" />
                  </Button>
                  <Button size="lg" variant="ghost" className="h-12 rounded-xl px-4 text-[0.9375rem] text-muted-foreground hover:text-foreground max-sm:flex-1" onClick={loadExample}>
                    Ver um exemplo
                    <ArrowRight />
                  </Button>
                </m.div>
                <m.ol
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.7, delay: 0.7, ease: EASE }}
                  aria-label="Como funciona"
                  className="grid max-w-[32.5rem] grid-cols-3 gap-2 pt-2"
                >
                  {([
                    [FileArrowUp, "Envie o .3mf"],
                    [ChatCircleText, "Consulte sua IA"],
                    [DownloadSimple, "Escolha e baixe"],
                  ] as const).map(([Icone, texto], i) => (
                    <li key={texto} className="flex flex-col gap-2 rounded-xl border border-hairline bg-card/50 p-3 text-[0.84375rem] leading-snug text-muted-foreground sm:flex-row sm:items-center">
                      <span className="flex items-center gap-1.5 text-foreground">
                        <span className="font-mono text-xs text-primary-ink">{i + 1}</span>
                        <Icone weight="duotone" className="size-4.5 text-primary-ink" />
                      </span>
                      {texto}
                    </li>
                  ))}
                </m.ol>
              </div>

              <m.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 1.2, delay: 0.2, ease: EASE }}
                className="relative min-h-[90px] flex-1 lg:h-[min(540px,calc(100dvh-210px))] lg:flex-none"
              >
                <Suspense fallback={null}>
                  <PrintScene className="absolute inset-0" />
                </Suspense>
              </m.div>
            </div>
          </section>
          <Footer />
          </m.div>
          ) : (
          // Só opacidade: descer a tela 16px fazia a barra de rolagem piscar e tudo andar para o lado
          <m.div key="ferramenta" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35, ease: EASE }}>
          {/* Ferramenta: quatro passos com a peça à vista; os ajustes só aparecem depois da resposta da IA */}
          <main ref={toolRef} aria-label="Ferramenta" className="flex h-dvh flex-col px-3 pt-21 pb-3 sm:pt-22 lg:pt-24 lg:pb-6">
            <p role="status" aria-live="polite" className="sr-only">
              {statusText}
            </p>
              <div
                onPointerMove={trackSpot}
                className="spotlight relative flex min-h-0 flex-1 lg:m-auto lg:max-h-[46rem] lg:w-full lg:max-w-[72rem] overflow-hidden rounded-[1.4rem] border border-hairline-strong bg-card shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
              >
                {/* Quem rola é esta caixa de dentro: se fosse a de fora, a borda acesa rolaria junto */}
                <div className="flex min-h-0 min-w-0 flex-1 flex-col max-lg:overflow-y-auto lg:flex-row">
                {/* A peça, sempre à vista, e em que passo a pessoa está */}
                <section aria-label="Sua peça" className="flex shrink-0 flex-col lg:w-1/2 lg:border-r lg:border-hairline">
                  {project ? (
                    <ImagemPeca
                      key={imagens[0]}
                      imagens={imagens}
                      className={cn("shrink-0 sm:max-lg:h-[34dvh] lg:h-auto lg:min-h-0 lg:flex-1", passo === 2 || passo === 3 ? "h-[clamp(110px,27dvh,250px)]" : imagens.length > 1 ? "h-[clamp(138px,21dvh,200px)]" : "h-[clamp(92px,17dvh,170px)]")}
                    />
                  ) : (
                    <div className="grid content-center justify-items-center gap-3 bg-[radial-gradient(circle_at_50%_45%,#3a3d45,#1b1c20_78%)] p-4 max-lg:pb-9 sm:max-lg:min-h-[34dvh] lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:p-8">
                      {/* A caixa toda abre a escolha (o after do botão cobre tudo); o exemplo fica por cima */}
                      <div className="group relative grid w-full max-w-md justify-items-center rounded-2xl border-2 border-dashed border-primary/60 bg-card/80 px-5 pt-4 pb-1 text-center transition-colors duration-300 hover:border-primary hover:bg-card has-[button:first-child:focus-visible]:ring-[3px] has-[button:first-child:focus-visible]:ring-ring/50 lg:pt-9 lg:pb-4">
                        <button type="button" onClick={() => fileInput.current?.click()} className="grid justify-items-center gap-1 outline-none after:absolute after:inset-0 after:rounded-2xl">
                          <span className="mb-1.5 grid size-11 place-items-center rounded-xl border border-hairline-strong bg-card text-primary-ink transition-transform duration-500 group-hover:-translate-y-0.5 [@media(max-height:600px)]:hidden">
                            <UploadSimple weight="bold" className="size-5.5" />
                          </span>
                          <span className="text-xl font-semibold tracking-tight">Escolher arquivo .3mf</span>
                          <span className="text-[0.9375rem] text-muted-foreground">A sua peça aparece aqui</span>
                        </button>
                        <button type="button" onClick={loadExample} className="relative min-h-11 rounded px-3 text-sm text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">
                          Ver um exemplo
                        </button>
                      </div>
                      {fileError && (
                        <Alert ref={mostrar} variant="destructive" className="max-w-md">
                          <WarningOctagon weight="duotone" />
                          <AlertTitle>Não conseguimos usar este arquivo</AlertTitle>
                          <AlertDescription>{fileError}</AlertDescription>
                        </Alert>
                      )}
                      {NAVEGADOR_INTERNO && (
                        <p className="max-w-md text-center text-sm text-warn">Este navegador pode não baixar o arquivo. Toque nos três pontinhos e escolha abrir no navegador.</p>
                      )}
                    </div>
                  )}
                  <div className={cn("grid gap-3 py-4 empty:hidden max-lg:hidden", COLUNA)}>
                    {project && (
                      <div className="flex items-center gap-2">
                        <span className="grid min-w-0 flex-1">
                          <span className="truncate font-medium" title={fileName}>{fileName}</span>
                        </span>
                        {passo === 1 && <Button variant="ghost" className="-mr-3 h-11 shrink-0 px-3 text-muted-foreground hover:text-foreground" onClick={() => fileInput.current?.click()}>Trocar</Button>}
                      </div>
                    )}
                    {passo === 1 && <Parceiro local="fatio_lateral" />}
                  </div>
                </section>

                {/* A tarefa do passo. No celular, o painel sobe por cima da peça. */}
                <div className="relative flex min-w-0 flex-1 flex-col bg-card max-lg:-mt-5 max-lg:rounded-t-3xl lg:min-h-0">
                {/* Fora da troca de passo: as etapas não saem do lugar */}
                <Etapas nomes={etapas} atual={passo} onVoltar={(n) => (n ? history.go(n - passo) : voltarHome())} />
                <AnimatePresence
                  mode="wait"
                  initial={false}
                  onExitComplete={() => {
                    if (focusOnEnter.current) {
                      focusOnEnter.current = false
                      requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }))
                    }
                  }}
                >
                  {!project || !ia ? (
                    <m.section key="peca" aria-labelledby="s1" {...panel} className="flex min-w-0 flex-1 flex-col lg:min-h-0">
                      <div className={cn("grid flex-1 auto-rows-max content-start gap-4 px-4 pt-1 pb-4 sm:px-6 lg:overflow-y-auto lg:py-2 lg:[align-content:safe_center]", COLUNA)}>
                        <h2 id="s1" ref={headingRef} tabIndex={-1} className={cn(TITULO, "max-lg:sr-only")}>Conte sobre a impressão</h2>
                        {project && <div className="flex items-center gap-2 lg:hidden">
                          <span className="grid min-w-0 flex-1">
                            <span className="truncate font-medium">{fileName}</span>
                          </span>
                          <Button variant="ghost" className="h-11 shrink-0 px-3 text-muted-foreground hover:text-foreground" onClick={() => fileInput.current?.click()}>Trocar</Button>
                        </div>}
                        {/* No celular a marca vai para o fim: "Para que serve" muda mais o resultado e não pode ficar escondida */}
                        {!isExample && <div className="grid gap-4 max-sm:contents sm:grid-cols-[1fr_8.5rem] sm:gap-x-2">
                            <div className="grid gap-x-2 gap-y-4 min-[390px]:grid-cols-[1fr_7.5rem] sm:contents">
                            <Field className="gap-2">
                              <Label htmlFor="fPrinter" className="text-base font-medium">Sua impressora</Label>
                              <NativeSelect id="fPrinter" value={minha} onChange={(e) => escolherImpressora(e.target.value)} className={CAMPO}>
                                <option value="" disabled>Selecione</option>
                                {Object.entries(IMPRESSORAS).map(([m, nomes]) => (
                                  <optgroup key={m} label={m}>
                                    {/* Bambu nova, ainda fora da lista, entra pelo arquivo. Creality não: falta a ficha de temperatura. */}
                                    {[...new Set([...nomes.map((n) => `${m} ${n}`), ...(m === "Bambu Lab" ? [lido?.printer, minha].filter((n) => brandOf(n) === m) : [])])].map((n) => (
                                      <option key={n}>{n}</option>
                                    ))}
                                  </optgroup>
                                ))}
                              </NativeSelect>
                            </Field>
                            <Field className="gap-2">
                              <Label htmlFor="fBico" className="text-base font-medium">Bico</Label>
                              <NativeSelect id="fBico" value={meuBico} onChange={(e) => escolherBico(e.target.value)} className={CAMPO}>
                                <option value="" disabled>Selecione</option>
                                {bicosDe(minha).map((n) => (
                                  <option key={n} value={n}>{n.replace(".", ",")} mm</option>
                                ))}
                              </NativeSelect>
                            </Field>
                            </div>
                            {deOutraMarca && (
                              <div role="alert" className="sm:col-span-full">
                                <Aviso>{`Este arquivo foi feito para ${lido?.printer}. Abra no ${brandOf(minha) === "Creality" ? "Creality Print" : "Bambu Studio"}, escolha a sua impressora, salve como projeto e envie o arquivo novo aqui.`}</Aviso>
                              </div>
                            )}
                            <Field className="gap-2 sm:col-span-full">
                              <Label htmlFor="fPlaca" className="text-base font-medium">Placa da mesa</Label>
                              <NativeSelect id="fPlaca" value={placa} onChange={(e) => { setPlaca(e.target.value); limparIa() }} className={CAMPO}>
                                <option value="" disabled>Selecione</option>
                                {PLACAS.filter(([n]) => placaServe(minha, n, perfis)).map(([n, dica]) => (
                                  <option key={n} value={n}>{PLATES[n].nome} ({dica})</option>
                                ))}
                              </NativeSelect>
                            </Field>
                          <div className="grid gap-x-2 gap-y-4 max-sm:order-last min-[390px]:grid-cols-[1fr_7.5rem] sm:contents">
                          <Field className="gap-2">
                            <Label htmlFor="fBrand" className="text-base font-medium">Marca do filamento</Label>
                            <NativeSelect id="fBrand" value={marca} onChange={(e) => escolherMarca(e.target.value)} className={CAMPO}>
                              <option value="" disabled>Selecione</option>
                              {BRANDS.map((b) => (
                                <option key={b}>{b}</option>
                              ))}
                            </NativeSelect>
                          </Field>
                            <Field className="gap-2">
                              <Label htmlFor="fMaterial" className="text-base font-medium">Material</Label>
                              <NativeSelect id="fMaterial" value={material} onChange={(e) => { setMaterial(e.target.value); limparIa() }} className={CAMPO}>
                                <option value="" disabled>Selecione</option>
                                {MATERIAIS.map((n) => (
                                  <option key={n}>{n}</option>
                                ))}
                              </NativeSelect>
                            </Field>
                          </div>
                        </div>}
                        {/* No celular, uma lista: seis botões apertavam a tela (Junior, 24/12/2026) */}
                        <Field className="gap-2 sm:hidden">
                          <Label htmlFor="fServe-cel" className="text-base font-medium">Para que serve a peça?</Label>
                          <NativeSelect id="fServe-cel" value={uso} onChange={(e) => escolherUso(e.target.value as UseId)} className={CAMPO}>
                            <option value="" disabled>Selecione</option>
                            {USES.map((u) => (
                              <option key={u.id} value={u.id}>{u.label}</option>
                            ))}
                          </NativeSelect>
                          {uso === "outro" && (
                            <Input id="fUso-cel" aria-label="Escreva para que serve a peça" autoComplete="off" maxLength={200} value={usoTexto} onChange={(e) => { setUsoTexto(e.target.value); limparIa() }} placeholder="Ex.: suporte" className="h-11 rounded-xl bg-background/60 text-base md:text-base dark:bg-background/60" />
                          )}
                        </Field>
                        <fieldset className="max-sm:hidden">
                          <legend className="mb-2 text-base font-medium">Para que serve a peça?</legend>
                          <div className="grid auto-rows-fr grid-cols-2 gap-2 lg:grid-cols-3">
                            {USES.map((u) => (
                              <label key={u.id} className={OPCAO}>
                                <input type="radio" id={u.id === "decorar" ? "fServe" : undefined} name="uso" value={u.id} aria-label={u.label} checked={uso === u.id} onChange={() => escolherUso(u.id)} className="sr-only" />
                                {u.id === "outro" && uso === "outro" ? (
                                  // O próprio botão vira o campo de escrever
                                  <input id="fUso" aria-label="Escreva para que serve a peça" autoComplete="off" maxLength={200} value={usoTexto} onChange={(e) => { setUsoTexto(e.target.value); limparIa() }} placeholder="Ex.: suporte" className="w-full min-w-0 bg-transparent text-base text-ellipsis outline-none placeholder:text-muted-foreground" />
                                ) : (
                                  u.label
                                )}
                              </label>
                            ))}
                          </div>
                        </fieldset>
                        <Parceiro local="fatio_celular" className="order-last lg:hidden" />
                      </div>
                      <div className={RODAPE}>
                        <Button size="lg" className="btn-hot h-13 rounded-xl text-base lg:h-12" onClick={() => (deOutraMarca ? fileInput.current?.click() : falta ? focarCampo(falta[0]) : continuar())} disabled={!project}>
                          {!project ? "Primeiro, escolha o arquivo" : falta ? falta[1] : <>Continuar <ArrowRight weight="bold" /></>}
                        </Button>
                      </div>
                    </m.section>
                  ) : !respondendo ? (
                    <m.section key="ia" aria-labelledby="s2" {...panel} className="flex min-w-0 flex-1 flex-col lg:min-h-0">
                      <div className={cn("flex flex-1 flex-col gap-4 px-4 pt-1 pb-4 sm:px-6 lg:min-h-0 lg:[justify-content:safe_center] lg:gap-5 lg:overflow-y-auto lg:py-6", COLUNA)}>
                        <div>
                          <h2 id="s2" ref={headingRef} tabIndex={-1} className={TITULO}>Mande para a sua IA</h2>
                          <p className="mt-1.5 text-muted-foreground">
                            {medindo ? "Medindo a peça para montar o pedido…" : isExample ? "Com o seu arquivo, você manda este pedido para a sua IA. Aqui, a resposta já está pronta." : "Já medimos a peça e preparamos o pedido. Agora é só colar na sua IA e voltar com a resposta."}
                          </p>
                        </div>
                        {!isExample && (
                          <fieldset>
                            <legend className="sr-only">Qual IA você usa?</legend>
                            <div className="grid grid-cols-3 gap-2">
                              {IAS.map((a) => (
                                <label key={a.nome} className={cn(OPCAO, "justify-center gap-2 max-sm:px-1 max-[359px]:gap-1 max-[359px]:text-[0.8125rem]")}>
                                  <input type="radio" name="ia" value={a.nome} checked={iaNome === a.nome} onChange={() => { setIaNome(a.nome); guardarPref({ ia: a.nome }) }} className="sr-only" />
                                  <img src={import.meta.env.BASE_URL + a.logo} alt="" className="size-5 shrink-0 max-[359px]:size-4" />
                                  {a.nome}
                                </label>
                              ))}
                            </div>
                          </fieldset>
                        )}
                        {!medindo && (
                          <div className={cn("flex min-h-36 flex-1 flex-col overflow-hidden rounded-xl border border-hairline-strong bg-background/50", inteiro ? "lg:flex-[0_1_34rem]" : "lg:flex-[0_1_17rem]")}>
                            <div className="flex min-h-11 items-center justify-between gap-3 border-b border-hairline pl-4">
                              <span className="text-[0.9375rem] font-medium">Seu pedido</span>
                              <Button variant="ghost" className="h-11 px-4 text-muted-foreground hover:text-foreground" onClick={() => setInteiro(!inteiro)}>{inteiro ? "Ver menos" : "Ver inteiro"}</Button>
                            </div>
                            <div className="relative flex-1">
                              {inteiro ? (
                                <textarea id="summary" readOnly onCopy={() => setMandou(true)} value={summary} aria-label="Pedido para a IA" spellCheck={false} className="absolute inset-0 size-full resize-none bg-transparent px-4 py-3 font-mono text-[0.8125rem] leading-relaxed text-muted-foreground outline-none" />
                              ) : (
                                // Sem seleção: copiar daqui levaria o pedido incompleto
                                <div tabIndex={0} role="region" aria-label="Parte do pedido" className="absolute inset-0 overflow-y-auto px-4 py-3 font-mono text-[0.8125rem] leading-relaxed break-words whitespace-pre-wrap text-muted-foreground outline-none select-none focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:ring-inset">{previa}</div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                      <div className={cn(RODAPE, "grid-cols-1 gap-2")}>
                        {isExample || medindo ? (
                          <Button size="lg" className="btn-hot h-13 rounded-xl text-base lg:h-12" onClick={() => { setPaste(RESPOSTA_EXEMPLO); responder() }} disabled={medindo}>
                            {medindo && <CircleNotch weight="bold" className="animate-spin" />}
                            {medindo ? "Medindo a peça…" : "Ver a resposta de exemplo"}
                          </Button>
                        ) : (
                          <>
                            <Button size="lg" variant={mandou ? "outline" : "default"} className={cn("h-13 rounded-xl text-base lg:h-12 max-[359px]:px-2 max-[359px]:text-[0.9375rem]", !mandou && "btn-hot")} asChild>
                              <a href={iaAtual.href} target="_blank" rel="noopener noreferrer" onClick={copiarPedido}>
                                {copiado ? <Check weight="bold" /> : <Copy weight="bold" />}
                                {copiado ? "Copiado. Abrir de novo" : `Copiar pedido e abrir o ${iaNome}`}
                              </a>
                            </Button>
                            {mandou && (
                              <Button size="lg" className="btn-hot h-13 rounded-xl text-base lg:h-12" onClick={responder}>
                                Já tenho a resposta <ArrowRight weight="bold" />
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </m.section>
                  ) : !applied || !linhas ? (
                    <m.section key="resposta" aria-labelledby="s3" {...panel} className="flex min-w-0 flex-1 flex-col lg:min-h-0">
                      <div className={cn("flex flex-1 flex-col gap-4 px-4 pt-1 pb-4 sm:px-6 lg:min-h-0 lg:[justify-content:safe_center] lg:gap-5 lg:overflow-y-auto lg:py-6", COLUNA)}>
                        <div>
                          <h2 id="s3" ref={headingRef} tabIndex={-1} className={TITULO}>Cole a resposta</h2>
                          <p className="mt-1.5 text-muted-foreground">
                            {isExample ? "Esta é a resposta de exemplo. Com o seu arquivo, você cola aqui a da sua IA." : `Copie a resposta inteira do ${iaNome} e toque no botão abaixo.`}
                          </p>
                        </div>
                        {applyError && (
                          <Alert variant="destructive">
                            <WarningOctagon weight="duotone" />
                            <AlertTitle>Não conseguimos ler a resposta</AlertTitle>
                            <AlertDescription>{applyError}</AlertDescription>
                          </Alert>
                        )}
                        <Textarea id="paste" aria-label="Resposta da sua IA" placeholder="Se o botão não funcionar, cole por aqui." value={paste} spellCheck={false} autoComplete="off" onChange={(e) => setPaste(e.target.value)} className="field-sizing-fixed min-h-36 flex-1 resize-none rounded-xl bg-background/60 px-4 py-3 text-base md:text-base lg:flex-[0_1_17rem] lg:text-sm dark:bg-background/60" />
                      </div>
                      <div className={RODAPE}>
                        <Button size="lg" className="btn-hot h-13 rounded-xl text-base lg:h-12" onClick={() => (paste.trim() ? conferir(paste) : colar())}>
                          {paste.trim() ? <>Conferir resposta <ArrowRight weight="bold" /></> : <><ClipboardText weight="bold" /> Colar a resposta</>}
                        </Button>
                        {/* Só abre, sem copiar: copiar o pedido de novo apagaria a resposta que a pessoa acabou de copiar */}
                        {!isExample && (
                          <a href={iaAtual.href} target="_blank" rel="noopener noreferrer" className="mx-auto -mb-1.5 flex min-h-11 items-center rounded px-3 text-sm text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">
                            Abrir o {iaNome} de novo
                          </a>
                        )}
                      </div>
                    </m.section>
                  ) : (
                    <m.section key="conferir" aria-labelledby="s4" {...panel} className="flex min-w-0 flex-1 flex-col lg:min-h-0">
                      <div className={cn("flex-1 px-4 pt-1 pb-4 sm:px-6 lg:overflow-y-auto lg:py-6", COLUNA)}>
                        <h2 id="s4" ref={headingRef} tabIndex={-1} className={TITULO}>
                          {downloaded ? "Arquivo baixado." : linhas.length ? "Confira e escolha o que fica" : project?.swapped ? "O material já foi trocado." : trocou ? "A placa já foi trocada." : "Já está bem ajustado."}
                        </h2>
                        <p className="mt-1.5 text-muted-foreground">
                          {downloaded
                            ? auto.swap ? "Antes de fatiar, siga o aviso abaixo." : `Agora abra no ${programa} e clique em fatiar.`
                            : linhas.length
                              ? `Fatiô e ${isExample ? "a IA do exemplo" : "sua IA"} sugeriram ${linhas.length === 1 ? "1 mudança" : `${linhas.length} mudanças`}.`
                              : trocou
                                ? "Fora isso, o Fatiô e a sua IA não encontraram nada para mudar."
                                : "O Fatiô e a sua IA não encontraram nada para mudar. Pode usar o seu arquivo como está."}
                          {project?.swapped && !downloaded && ` Já trocamos o material do arquivo, de ${project.swapped} para ${material}.`}
                          {project?.plateFrom && !downloaded && ` Já deixamos o arquivo na placa ${PLATES[placa].nome}.`}
                        </p>
                        {auto.swap && <Aviso>{auto.swap}</Aviso>}
                        {auto.warnings.map((w) => <Aviso key={w}>{w}</Aviso>)}
                        <ul className="mt-2 divide-y divide-hairline">
                          {linhas.map((l) => {
                            const semSuporte = !l.on && l.from === "fatio" && l.key === "enable_support"
                            // Nas do Fatiô o título já explica a escolha; o nome interno (gyroid) só confundiria.
                            const mostraValor = l.from === "ia" || l.spec?.type === "bool" || /\d/.test(String(l.after))
                            const mudou = l.spec?.type === "bool" ? (
                              valor(l, l.on ? l.after : l.before)
                            ) : (
                              <>{valor(l, l.before)}{l.on && <> → <span className="text-foreground">{valor(l, l.after)}</span></>}</>
                            )
                            const origem = l.from === "ia" ? (isExample ? "IA" : "Sua IA") : "Fatiô"
                            return (
                              <li key={l.key}>
                                <label className="flex cursor-pointer items-start gap-3.5 py-3.5">
                                  <Checkbox
                                    checked={l.on}
                                    onCheckedChange={(v) => marcar(l.key, v === true)}
                                    aria-label={l.title}
                                    className="mt-0.5 size-6 rounded-lg border-[1.5px] border-muted-foreground/70 data-[state=checked]:border-primary data-[state=checked]:bg-transparent data-[state=checked]:text-primary-ink dark:data-[state=checked]:bg-transparent"
                                  />
                                  <span className="grid min-w-0 flex-1 gap-0.5">
                                    <span className="flex flex-wrap items-center gap-x-2">
                                      <span className={cn("font-medium", !l.on && "text-muted-foreground")}>{l.title}</span>
                                      <span className={cn("rounded-md px-1.5 py-0.5 text-xs font-medium max-sm:hidden", l.from === "ia" ? "bg-primary/15 text-primary-ink" : "bg-white/10 text-foreground/80")}>{origem}</span>
                                    </span>
                                    <span className="text-sm text-muted-foreground tabular-nums sm:hidden">
                                      <span className={cn(l.from === "ia" && "text-primary-ink")}>{origem}</span>
                                      {mostraValor && <> · {mudou}</>}
                                    </span>
                                    <span className={cn("text-[0.9375rem] leading-snug text-muted-foreground", semSuporte && "text-warn")}>
                                      {l.on ? l.reason : semSuporte ? "Desligado. A parte que fica no ar pode cair." : "Fica como estava no arquivo."}
                                    </span>
                                    {l.msg && <span className="text-sm text-warn">{l.msg}</span>}
                                    {l.on && l.conflicts.length > 0 && !removeOv && <span className="text-sm text-warn">Não vale para: {l.conflicts.join(", ")}. Já tem ajuste próprio.</span>}
                                  </span>
                                  {mostraValor && <span className="max-w-[40%] shrink-0 pt-0.5 text-right text-sm text-muted-foreground tabular-nums max-sm:hidden">{mudou}</span>}
                                </label>
                              </li>
                            )
                          })}
                        </ul>
                        {comAjusteProprio.length > 0 && (
                          <Field orientation="horizontal" className="mt-2 rounded-xl border border-warn/30 bg-warn-bg p-3 text-warn">
                            <Checkbox id="rmOv" className="mt-0.5 size-5 border-warn" checked={removeOv} onCheckedChange={(v) => { setRemoveOv(v === true); setDownloaded(false) }} />
                            <FieldContent>
                              <FieldLabel htmlFor="rmOv">Remover os ajustes próprios dos objetos</FieldLabel>
                              <FieldDescription className="text-inherit opacity-80">
                                {[...new Set(comAjusteProprio.flatMap((l) => l.conflicts.map((c) => `${c} (${l.title})`)))].join(", ")}
                              </FieldDescription>
                            </FieldContent>
                          </Field>
                        )}
                        {fora.length > 0 && (
                          <details className="mt-2 text-sm text-muted-foreground">
                            <summary className="flex min-h-11 w-fit cursor-pointer items-center underline underline-offset-4 hover:text-foreground">
                              {fora.length === 1 ? "1 sugestão da IA não entrou" : `${fora.length} sugestões da IA não entraram`}
                            </summary>
                            <ul className="grid gap-1.5 pb-2">
                              {fora.map((t, i) => <li key={i}>{t}</li>)}
                            </ul>
                          </details>
                        )}
                      </div>
                      <div className={RODAPE}>
                        {isExample || (!linhas.length && !trocou) ? (
                          <Button size="lg" className="btn-hot h-13 rounded-xl text-base lg:h-12" onClick={recomecar}>
                            <UploadSimple weight="bold" />
                            {isExample ? "Agora com o meu arquivo" : "Otimizar outro arquivo"}
                          </Button>
                        ) : (
                          <>
                            <Button size="lg" className="btn-hot h-13 rounded-xl text-base lg:h-12" onClick={download} disabled={busy || !podeBaixar}>
                              {busy ? <CircleNotch weight="bold" className="animate-spin" /> : <DownloadSimple weight="bold" />}
                              {busy ? "Gerando…" : !podeBaixar ? "Marque pelo menos uma mudança" : downloaded ? "Baixar de novo" : !marcadas.length ? (project?.swapped ? `Baixar em ${material}` : "Baixar com a placa trocada") : marcadas.length === 1 ? "Baixar com 1 mudança" : `Baixar com ${marcadas.length} mudanças`}
                            </Button>
                            <div className="-mb-1.5 flex items-center justify-center gap-2 text-sm text-warn">
                              <span role="status">{descartar && "Você ainda não baixou."}</span>
                              <LinkAcao onClick={() => (downloaded || descartar ? recomecar() : setDescartar(true))}>{descartar ? "Descartar" : "Otimizar outro arquivo"}</LinkAcao>
                            </div>
                          </>
                        )}
                      </div>
                    </m.section>
                  )}
                </AnimatePresence>
                </div>
                </div>
              </div>
          </main>
          </m.div>
          )}
          </AnimatePresence>
        </div>

        {/* Aviso ao arrastar um arquivo sobre a página */}
        <AnimatePresence>
          {dragOver && (
            <m.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-background/80 p-6 backdrop-blur-md"
            >
              <m.div
                initial={{ scale: 0.94, y: 8 }}
                animate={{ scale: 1, y: 0 }}
                transition={{ duration: 0.35, ease: EASE }}
                className="grid place-items-center gap-3 rounded-3xl border-2 border-dashed border-primary/70 bg-card/80 px-14 py-12 text-center"
              >
                <UploadSimple weight="bold" className="size-9 text-primary-ink" />
                <p className="text-lg font-medium">Solte o arquivo .3mf</p>
              </m.div>
            </m.div>
          )}
        </AnimatePresence>

        <Duvidas open={duvidas} onOpenChange={setDuvidas} />
        <ConsentBanner />
        <Toaster position="top-center" offset={92} mobileOffset={{ top: 84 }} />
      </LazyMotion>
    </MotionConfig>
  )
}
