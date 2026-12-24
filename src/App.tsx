import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m, useReducedMotion } from "motion/react"
import { toast } from "sonner"
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CaretLeft,
  ChatCircleText,
  Check,
  CheckCircle,
  CircleNotch,
  Copy,
  Cube,
  DownloadSimple,
  FileArrowUp,
  InstagramLogo,
  MagicWand,
  UploadSimple,
  Warning,
  WarningOctagon,
} from "@phosphor-icons/react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { NativeSelect } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"
import { Toaster } from "@/components/ui/sonner"
import { Duvidas, Footer } from "@/components/faq"
import { ParceiroLateral } from "@/components/parceiro"
import { cn } from "@/lib/utils"
import { track } from "@/lib/analytics"
import { ConsentBanner } from "@/components/consent-banner"
import { applyChanges, buildModified, buildSummary, detect, evaluateChanges, extractJson, fmtVal, makeExample, openProject, type Change, type Project } from "@/lib/threemf"
import { autoAdjust, guardAi, USES, type Peca, type UseId } from "@/lib/automatico"

// A cena 3D é pesada (Three.js): carrega à parte, depois do resto da página.
const PrintScene = lazy(() => import("@/components/print-scene"))

// Logo da marca em cor única, no laranja da página (gerado a partir do logo do catálogo).
const LOGO = import.meta.env.BASE_URL + "logo.png"
const INSTAGRAM = "https://instagram.com/nossoprojeto3d"

const BRANDS = ["Multifila", "Voolt3D", "Bambu Lab", "3D Lab", "Polymaker", "eSun", "Sunlu", "Creality", "Elegoo", "Overture", "Hatchbox", "Prusament", "Anycubic", "Outros"]
const IMPRESSORAS = ["A1", "A1 mini", "A2L", "P1P", "P1S", "P2S", "X1 Carbon", "X1E", "X2D", "H2S", "H2D", "H2D Pro", "H2C"].map((n) => "Bambu Lab " + n)
const PREFS_KEY = "ajuste3mf.prefs"
const IAS = [
  { nome: "Claude", href: "https://claude.ai/new", destino: "claude.ai" },
  { nome: "ChatGPT", href: "https://chatgpt.com/", destino: "chatgpt.com" },
  { nome: "Gemini", href: "https://gemini.google.com/app", destino: "gemini.google.com" },
]
// O navegador de dentro do Instagram e do Facebook pode não baixar arquivos gerados na página.
const NAVEGADOR_INTERNO = /Instagram|FBAN|FBAV/.test(navigator.userAgent)

type Tela = "home" | "ferramenta"
/** Em que passo está a entrada atual do histórico. Sem número: 1 na ferramenta, 0 no início. */
const passoDoHistorico = () => (location.hash === "#ferramenta" ? ((history.state as { passo?: number } | null)?.passo ?? 1) : 0)
const lerTela = (): Tela => (location.hash === "#ferramenta" ? "ferramenta" : "home")

const STATUS_LABEL = { change: "Muda", same: "Já está assim", bad: "Ignorada" } as const
const STATUS_VARIANT = { change: "default", same: "secondary", bad: "destructive" } as const

const EASE = [0.22, 1, 0.36, 1] as const

const lerPrefs = () => {
  try {
    return (JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") || {}) as Record<string, unknown>
  } catch {
    return {}
  }
}
function lerMarca() {
  const marca = String(lerPrefs().brand ?? "")
  if (marca === "Volt3D") return "Voolt3D" // nome antigo, escrito errado
  return BRANDS.includes(marca) ? marca : BRANDS[0]
}

/** A impressora que a pessoa escolheu aqui. Não usa o "printer" antigo das preferências: ele era gravado sem ninguém escolher. */
function lerImpressora() {
  const nome = String(lerPrefs().minhaImpressora ?? "")
  return IMPRESSORAS.includes(nome) ? nome : ""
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

/** Barra de ações, presa embaixo do painel. */
function Acoes({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 border-t border-hairline bg-card px-4 py-3 sm:px-6 lg:px-7">
      {children}
    </div>
  )
}

function Aviso({ children }: { children: ReactNode }) {
  return (
    <p className="mt-2 flex items-start gap-2.5 rounded-xl bg-warn-bg px-3.5 py-3 text-[15px] leading-snug text-warn">
      <Warning weight="duotone" className="mt-0.5 size-5 shrink-0" />
      {children}
    </p>
  )
}

/** Ação secundária embaixo do botão principal. */
function LinkAcao({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="min-h-11 rounded text-sm text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">
      {children}
    </button>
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
  const [project, setProject] = useState<Project | null>(null)
  const [fileName, setFileName] = useState("")
  const [isExample, setIsExample] = useState(false)
  const [fileError, setFileError] = useState("")
  const [dragOver, setDragOver] = useState(false)
  const [marca, setMarca] = useState(lerMarca)
  const [minha, setMinha] = useState(lerImpressora)
  const [notas, setNotas] = useState("")
  const [uso, setUso] = useState<UseId>("decorar")
  const [pecas, setPecas] = useState<Peca[] | null>(null)
  const [medindo, setMedindo] = useState(false)
  const [paste, setPaste] = useState("")
  const [items, setItems] = useState<Change[]>([])
  const [checked, setChecked] = useState<Record<number, boolean>>({})
  const [applied, setApplied] = useState(false)
  const [applyError, setApplyError] = useState("")
  const [removeOv, setRemoveOv] = useState(false)
  const [downloaded, setDownloaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [ia, setIa] = useState(false)
  const [fora, setFora] = useState<string[]>([]) // ajustes automáticos que a pessoa desmarcou
  const [copied, setCopied] = useState(false)

  const worker = useRef<Worker | null>(null)
  const detalhesResumo = useRef<HTMLDetailsElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const toolRef = useRef<HTMLElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const focusOnEnter = useRef(false)
  const copiedTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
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
    guardarPref({ brand: v })
  }

  function escolherImpressora(v: string) {
    setMinha(v)
    guardarPref({ minhaImpressora: v })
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

  const lido = useMemo(() => (project ? detect(project) : null), [project])
  // O exemplo é sempre da impressora dele: não faz sentido avisar para trocar.
  const impressora = (!isExample && minha) || lido?.printer || ""
  const auto = useMemo(() => (project && !medindo ? autoAdjust(project, uso, pecas, impressora) : { items: [], warnings: [], swap: "" }), [project, medindo, uso, pecas, impressora])
  const ativos = useMemo(() => auto.items.filter((it) => !fora.includes(it.key)), [auto, fora])
  // A IA parte do projeto já ajustado e recebe o que o Fatiô mediu, fez e avisou, para somar por cima.
  const base = useMemo(() => (project ? applyChanges(project, ativos) : null), [project, ativos])
  const summary = useMemo(
    () => (ia && base ? buildSummary(base, { printer: impressora, brand: marca, use: USES.find((u) => u.id === uso)!.summary, notes: notas }, fileName, { pieces: pecas, applied: ativos, refused: auto.items.filter((it) => fora.includes(it.key)), warnings: auto.warnings }) : ""),
    [ia, base, impressora, marca, uso, notas, fileName, pecas, ativos, auto, fora]
  )
  const miniatura = useMemo(() => (project?.thumb ? URL.createObjectURL(project.thumb) : ""), [project])
  useEffect(() => () => URL.revokeObjectURL(miniatura), [miniatura])

  const selected = items.filter((it, i) => it.status === "change" && checked[i])
  const conflictItems = selected.filter((it) => it.conflicts.length > 0)
  const counts = { change: 0, same: 0, bad: 0 }
  items.forEach((it) => counts[it.status]++)

  function abrirFerramenta() {
    if (location.hash === "#ferramenta") return
    veioDaHome.current = true
    location.hash = "ferramenta"
    track("abrir_ferramenta")
  }

  // Voltar um passo por vez, na seta do app e no voltar do celular: cada passo é uma entrada no histórico, com o número dele.
  // 0 início, 1 escolher o arquivo, 2 ajustes, 3 refinar com a IA, 4 conferir a resposta.
  const passo = tela === "home" ? 0 : !project ? 1 : !ia ? 2 : !applied ? 3 : 4
  const passoAtual = useRef(passo)
  passoAtual.current = passo
  useEffect(() => {
    const noHistorico = passoDoHistorico()
    for (let n = noHistorico + 1; n <= passo; n++) if (n > 1) history.pushState({ passo: n }, "", "#ferramenta")
    if (passo > 0 && passo < noHistorico) history.go(passo - noHistorico)
  }, [passo])
  const irParaPasso = useRef<(n: number) => void>(() => {})
  irParaPasso.current = (n) => {
    const agora = passoAtual.current
    if (!n || !agora || n === agora) return
    if (n > agora) {
      // Avançar no navegador só vale até onde ainda há o que mostrar.
      const podeIr = !project ? 1 : items.length ? 4 : 3
      if (n > podeIr) return history.go(agora - n)
    }
    focusOnEnter.current = true
    setDownloaded(false)
    setApplied(n === 4)
    setIa(n >= 3)
    if (n === 1) {
      worker.current?.terminate()
      setMedindo(false)
      setProject(null)
      limparIa()
    }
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

  function trocarTela(paraIa: boolean) {
    focusOnEnter.current = true
    setIa(paraIa)
    setDownloaded(false)
    if (paraIa) track("refinar_com_ia")
  }

  function limparIa() {
    setItems([])
    setChecked({})
    setApplied(false)
    setApplyError("")
    setRemoveOv(false)
    setDownloaded(false)
    setPaste("")
  }

  function alternar(chave: string) {
    setFora((f) => (f.includes(chave) ? f.filter((k) => k !== chave) : [...f, chave]))
    limparIa()
  }

  function escolherUso(u: UseId) {
    if (u === uso) return
    setUso(u)
    setFora([])
    limparIa()
    track("uso_escolhido", { uso: u })
  }

  async function handleBuffer(buf: ArrayBuffer, name: string, example: boolean) {
    setFileError("")
    try {
      const p = await openProject(buf)
      setProject(p)
      setFileName(name)
      setIsExample(example)
      limparIa()
      setIa(false)
      setFora([])
      setNotas("")
      // O exemplo é um suporte de parede; o uso dele não pode sobrar para o arquivo da pessoa.
      setUso((u) => (example ? "forca" : isExample ? "decorar" : u))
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
      setFileError("Este não é um arquivo .3mf. Salve a peça como projeto no Bambu Studio e envie o .3mf.")
      setProject(null)
      requestAnimationFrame(scrollToTool)
      return
    }
    let buf: ArrayBuffer
    try {
      buf = await file.arrayBuffer()
    } catch {
      setFileError("Não consegui ler o arquivo no navegador. Tente escolher de novo.")
      setProject(null)
      return
    }
    await handleBuffer(buf, file.name, false)
  }

  async function loadExample() {
    await handleBuffer(await makeExample(), "projeto-exemplo.3mf", true)
  }

  async function copySummary() {
    try {
      await navigator.clipboard.writeText(summary)
      track("resumo_copiado")
      setCopied(true)
      clearTimeout(copiedTimer.current)
      copiedTimer.current = setTimeout(() => setCopied(false), 2200)
    } catch {
      if (detalhesResumo.current) detalhesResumo.current.open = true
      const ta = document.getElementById("summary") as HTMLTextAreaElement | null
      ta?.focus()
      ta?.select()
      toast.info("Selecionei o texto. Copie por aqui.")
    }
  }

  function applyResponse() {
    setApplyError("")
    if (!base) return
    try {
      const result = guardAi(evaluateChanges(base, extractJson(paste)), ativos, pecas)
      setItems(result)
      setChecked(Object.fromEntries(result.map((it, i) => [i, it.status === "change" && !it.risky])))
      setApplied(true)
      setDownloaded(false)
      const n = result.filter((it) => it.status === "change").length
      track("resposta_conferida", { alteracoes: n })
    } catch (e) {
      setApplyError((e as Error).message)
      setApplied(false)
    }
  }

  async function download() {
    // Na tela da IA, o que ela mudou entra por cima do automático.
    const refinado = ia && selected.length > 0
    const total = ativos.length + (refinado ? selected.length : 0)
    if (!project || !base || !total) return
    setBusy(true)
    try {
      const blob = refinado ? await buildModified(base, selected, { removeOverrides: removeOv && conflictItems.length > 0 }) : await buildModified(project, ativos)
      const name = fileName.replace(/\.3mf$/i, "") + "-ajustado.3mf"
      saveBlob(blob, name)
      setDownloaded(true)
      track("3mf_baixado", { alteracoes: total, modo: refinado ? "ia" : "automatico" })
    } catch (e) {
      toast.error("Não consegui gerar o arquivo: " + (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const statusText = !project
    ? "Escolha o arquivo .3mf"
    : medindo
      ? "Olhando a peça"
      : downloaded
        ? "Baixado: abra no Bambu Studio e clique em fatiar"
        : ia
          ? "Refinar com a sua IA"
          : `Pronto: ${ativos.length} ${ativos.length === 1 ? "ajuste" : "ajustes"}`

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
            <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 rounded-2xl border border-hairline-strong bg-background/70 px-3 shadow-[0_10px_40px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:px-4">
              <div className="flex min-w-0 items-center gap-1">
                {tela === "ferramenta" && (
                  <Button variant="ghost" size="icon" className="-ml-1 shrink-0 text-muted-foreground hover:text-foreground" onClick={() => (passo > 1 ? history.back() : voltarHome())} aria-label="Voltar">
                    <CaretLeft weight="bold" className="size-5" />
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => tela === "ferramenta" && voltarHome()}
                  className="flex min-w-0 items-center gap-2.5 rounded-md text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <img src={LOGO} alt="" width={32} height={32} className="size-8 object-contain" />
                  <span className="truncate text-[15px] font-semibold tracking-tight">
                    <span className="max-sm:hidden">Nosso Projeto 3D </span>
                    <span className="font-normal text-muted-foreground"><span className="max-sm:hidden">/ </span>Fatiô</span>
                  </span>
                </button>
              </div>
              <nav aria-label="Atalhos" className="flex items-center gap-1">
                <Button variant="ghost" className="h-9 gap-1.5 px-3 text-sm text-muted-foreground hover:text-foreground" onClick={() => setDuvidas(true)}>
                  <ChatCircleText className="size-[18px]" />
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
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pt-24 pb-4 sm:px-6 lg:grid lg:items-center sm:pt-28 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-10 lg:pt-24 lg:pb-6">
              <div className="grid gap-6">
                <m.p
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.6, ease: EASE }}
                  className="flex w-fit items-center gap-2 rounded-full border border-hairline-strong bg-card/60 px-3 py-1 text-[13px] text-muted-foreground"
                >
                  <Cube weight="duotone" className="size-4 text-primary-ink" />
                  Para projetos do Bambu Studio
                </m.p>
                <HeroTitle />
                <m.p
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.7, delay: 0.45, ease: EASE }}
                  className="max-w-[44ch] text-lg leading-relaxed text-muted-foreground"
                >
                  Envie seu projeto do Bambu Studio. O Fatiô olha a peça e devolve o arquivo ajustado.
                </m.p>
                <m.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.7, delay: 0.55, ease: EASE }}
                  className="flex flex-wrap items-center gap-3"
                >
                  <Button size="lg" className="btn-hot h-12 rounded-xl px-5 text-[15px] max-sm:flex-1" onClick={abrirFerramenta}>
                    Começar
                    <ArrowRight weight="bold" />
                  </Button>
                  <Button size="lg" variant="ghost" className="h-12 rounded-xl px-4 text-[15px] text-muted-foreground hover:text-foreground max-sm:flex-1" onClick={loadExample}>
                    Ver um exemplo
                    <ArrowRight />
                  </Button>
                </m.div>
                <m.ol
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.7, delay: 0.7, ease: EASE }}
                  aria-label="Como funciona"
                  className="grid max-w-[520px] grid-cols-3 gap-2 pt-2"
                >
                  {([
                    [FileArrowUp, "Envie o .3mf"],
                    [MagicWand, "O Fatiô ajusta"],
                    [DownloadSimple, "Baixe ajustado"],
                  ] as const).map(([Icone, texto], i) => (
                    <li key={texto} className="flex flex-col gap-2 rounded-xl border border-hairline bg-card/50 p-3 text-[13.5px] leading-snug text-muted-foreground sm:flex-row sm:items-center">
                      <span className="flex items-center gap-1.5 text-foreground">
                        <span className="font-mono text-xs text-primary-ink">{i + 1}</span>
                        <Icone weight="duotone" className="size-[18px] text-primary-ink" />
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
          <m.div key="ferramenta" initial={{ opacity: 0, y: reduce ? 0 : 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35, ease: EASE }}>
          {/* Ferramenta: envia o arquivo e já recebe pronto; refinar com IA é opcional */}
          <main ref={toolRef} aria-label="Ferramenta" className="mx-auto flex h-dvh max-w-6xl flex-col px-3 pt-[84px] pb-3 sm:px-6 lg:pt-[92px] lg:pb-5">
            <p role="status" aria-live="polite" className="sr-only">
              {statusText}
            </p>
            {!project ? (
              <div className="grid min-h-0 flex-1 content-center justify-items-center gap-4 overflow-y-auto">
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  className="group grid w-full max-w-xl place-items-center gap-3 rounded-2xl border border-dashed border-input bg-card/60 px-6 py-12 text-center outline-none transition-[border-color,background-color] duration-300 hover:border-primary/70 hover:bg-primary/[0.04] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:px-16 sm:py-16"
                >
                  <span className="grid size-12 place-items-center rounded-xl border border-hairline-strong bg-card text-primary-ink transition-transform duration-500 group-hover:-translate-y-0.5">
                    <UploadSimple weight="bold" className="size-6" />
                  </span>
                  <span className="grid gap-1">
                    <span className="text-xl font-semibold tracking-tight">Escolher arquivo .3mf</span>
                    <span className="text-muted-foreground">O Fatiô olha a peça e já devolve ajustada</span>
                  </span>
                </button>
                {fileError && (
                  <Alert variant="destructive" className="max-w-xl">
                    <WarningOctagon weight="duotone" />
                    <AlertTitle>Não consegui usar este arquivo</AlertTitle>
                    <AlertDescription>{fileError}</AlertDescription>
                  </Alert>
                )}
                {NAVEGADOR_INTERNO && (
                  <p className="max-w-xl text-center text-sm text-warn">Este navegador pode não baixar o arquivo. Toque nos três pontinhos e em abrir no navegador.</p>
                )}
                <button type="button" onClick={loadExample} className="rounded px-2 py-2 text-sm text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">
                  Ver um exemplo
                </button>
                <ParceiroLateral className="w-48 max-lg:hidden" />
              </div>
            ) : (
              <div
                onPointerMove={trackSpot}
                className="spotlight relative flex min-h-0 flex-1 overflow-hidden rounded-[1.4rem] border border-hairline-strong bg-card shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
              >
                {/* Quem rola é esta caixa de dentro: se fosse a de fora, a borda acesa rolaria junto */}
                <div className="flex min-h-0 min-w-0 flex-1 flex-col max-lg:overflow-y-auto lg:flex-row">
                {/* A peça e para que ela serve */}
                <section aria-label="Sua peça" className={cn("grid shrink-0 content-start gap-4 p-4 sm:p-6 lg:w-[380px] lg:overflow-y-auto lg:border-r lg:border-hairline", ia && "max-lg:hidden")}>
                  <div className="flex items-center gap-3.5 lg:grid lg:gap-4">
                    <span className="relative grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-[radial-gradient(circle_at_50%_55%,#4b4f58,#1b1c20_78%)] lg:h-[clamp(140px,calc(46dvh-160px),300px)] lg:w-full">
                      {miniatura ? <img src={miniatura} alt="" className="absolute inset-0 size-full object-contain" /> : <Cube weight="duotone" className="size-10 text-primary-ink lg:size-16" />}
                    </span>
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="grid min-w-0 flex-1">
                        <span className="truncate font-medium" title={fileName}>{fileName}</span>
                        <span className="text-sm text-muted-foreground">
                          {[lido?.printer.replace("Bambu Lab ", ""), lido?.nozzle && "bico " + lido.nozzle.replace(".", ","), [...new Set(lido?.types)].join(" e ")].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <Button variant="ghost" className="h-11 shrink-0 px-3 text-muted-foreground hover:text-foreground" onClick={() => fileInput.current?.click()}>
                        Trocar
                      </Button>
                    </span>
                  </div>
                  {!ia && !isExample && (
                    <Field orientation="horizontal" className="gap-3">
                      <Label htmlFor="fPrinter" className="shrink-0 text-base font-medium">Sua impressora</Label>
                      <NativeSelect id="fPrinter" value={impressora} onChange={(e) => escolherImpressora(e.target.value)} className="h-11 w-full rounded-xl bg-background/60 text-base dark:bg-background/60">
                        {[...new Set([lido?.printer ?? "", ...IMPRESSORAS])].map((n) => (
                          <option key={n} value={n}>{n.replace("Bambu Lab ", "") || "Escolha"}</option>
                        ))}
                      </NativeSelect>
                    </Field>
                  )}
                  {!ia && (
                    <fieldset>
                      <legend className="mb-2.5 font-medium">Para que serve a peça?</legend>
                      <div className="grid grid-cols-2 gap-2">
                        {USES.map((u) => (
                          <label
                            key={u.id}
                            className="flex min-h-11 cursor-pointer items-center rounded-xl border border-input px-3 py-2 text-[15px] leading-tight text-foreground/85 transition-colors hover:border-primary/60 has-checked:border-primary has-checked:bg-primary/10 has-checked:text-foreground has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
                          >
                            <input type="radio" name="uso" value={u.id} checked={uso === u.id} onChange={() => escolherUso(u.id)} className="sr-only" />
                            {u.label}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  )}
                  <ParceiroLateral className="w-full max-lg:hidden" />
                </section>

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
                  {!ia ? (
                    <m.section key="pronto" aria-labelledby="s1" {...panel} className="flex min-w-0 flex-1 flex-col lg:min-h-0">
                      <div className="flex-1 px-4 pb-4 sm:px-6 lg:overflow-y-auto lg:p-8">
                        {medindo ? (
                          <h2 id="s1" className="flex items-center gap-3 py-4 text-xl font-semibold tracking-tight">
                            <CircleNotch weight="bold" className="size-6 animate-spin text-primary-ink" />
                            Olhando a peça…
                          </h2>
                        ) : (
                          <>
                            <h2 id="s1" ref={headingRef} tabIndex={-1} className="text-[26px] leading-tight font-semibold tracking-[-0.03em] outline-none lg:text-[34px]">
                              {downloaded ? "Arquivo baixado." : !auto.items.length ? (auto.warnings.length || auto.swap ? "As configurações estão boas." : "Já está bem ajustado.") : ativos.length ? `Pronto. ${ativos.length === 1 ? "Fizemos 1 ajuste" : `Fizemos ${ativos.length} ajustes`}.` : "Nenhum ajuste marcado."}
                            </h2>
                            {/* De outra impressora: o aviso toma o lugar do "clique em fatiar", que aqui estaria errado */}
                            {auto.swap ? <Aviso>{auto.swap}</Aviso> : (
                            <p className="mt-1.5 text-muted-foreground lg:text-[17px]">
                              {downloaded ? "Agora abra no Bambu Studio e clique em fatiar." : !auto.items.length ? (auto.warnings.length ? "Não mudamos nada, mas veja o aviso antes de imprimir." : "Não achamos nada para mudar. Pode usar o seu arquivo como está.") : ativos.length ? "Baixe, abra no Bambu Studio e clique em fatiar." : "Marque pelo menos um para baixar."}
                            </p>
                            )}
                            <ul className="mt-3 divide-y divide-hairline">
                              {auto.items.map((it) => {
                                const ligado = !fora.includes(it.key)
                                const suporte = it.key === "enable_support"
                                return (
                                  <li key={it.key}>
                                    <label className="flex cursor-pointer items-start gap-3.5 py-3.5">
                                      <Checkbox
                                        checked={ligado}
                                        onCheckedChange={() => alternar(it.key)}
                                        aria-label={it.title}
                                        className="mt-0.5 size-6 rounded-lg border-[1.5px] border-muted-foreground/70 data-[state=checked]:border-primary data-[state=checked]:bg-transparent data-[state=checked]:text-primary-ink dark:data-[state=checked]:bg-transparent"
                                      />
                                      <span className="grid min-w-0 flex-1 gap-0.5">
                                        <span className={cn("font-medium", !ligado && "text-muted-foreground")}>{it.title}</span>
                                        <span className={cn("text-[15px] leading-snug text-muted-foreground", !ligado && suporte && "text-warn")}>
                                          {ligado ? it.reason : suporte ? "Desligado. A parte que fica no ar pode cair." : "Fica como estava no arquivo."}
                                        </span>
                                        {ligado && it.conflicts.length > 0 && <span className="text-sm text-warn">Não vale para: {it.conflicts.join(", ")}. Já tem ajuste próprio.</span>}
                                      </span>
                                      <span className="shrink-0 pt-0.5 text-right text-sm text-muted-foreground tabular-nums max-sm:hidden">
                                        {suporte ? (
                                          <span className={cn(ligado && "text-foreground")}>{ligado ? "ligado" : "desligado"}</span>
                                        ) : /\d/.test(String(it.after)) ? (
                                          <>
                                            {fmtVal(it.spec, it.before).replaceAll(".", ",")}
                                            {ligado && <> → <span className="text-foreground">{fmtVal(it.spec, it.after).replaceAll(".", ",")}</span></>}
                                          </>
                                        ) : null}
                                      </span>
                                    </label>
                                  </li>
                                )
                              })}
                            </ul>
                            {auto.warnings.map((w) => <Aviso key={w}>{w}</Aviso>)}
                          </>
                        )}
                      </div>
                      {!medindo && (
                        <div className="sticky bottom-0 z-10 grid gap-1 border-t border-hairline bg-card px-4 pt-3 pb-2 sm:px-6 lg:px-8 lg:pt-4">
                          {isExample || !auto.items.length ? (
                            <Button size="lg" className="btn-hot h-13 rounded-xl text-base" onClick={() => fileInput.current?.click()}>
                              <UploadSimple weight="bold" />
                              {isExample ? "Agora com o meu arquivo" : "Otimizar outro arquivo"}
                            </Button>
                          ) : (
                            <Button size="lg" className="btn-hot h-13 rounded-xl text-base" onClick={download} disabled={busy || !ativos.length}>
                              {busy ? <CircleNotch weight="bold" className="animate-spin" /> : downloaded ? <CheckCircle weight="bold" /> : <DownloadSimple weight="bold" />}
                              {busy ? "Gerando…" : downloaded ? "Baixar de novo" : "Baixar arquivo ajustado"}
                            </Button>
                          )}
                          <div className="flex flex-wrap justify-center gap-x-3 sm:gap-x-5">
                            <LinkAcao onClick={() => trocarTela(true)}>Refinar com <span className="max-[359px]:hidden">a minha </span>IA</LinkAcao>
                            {!isExample && auto.items.length > 0 && <LinkAcao onClick={() => fileInput.current?.click()}>Otimizar outro arquivo</LinkAcao>}
                          </div>
                        </div>
                      )}
                    </m.section>
                  ) : (
                    <m.section key="ia" aria-labelledby="s2" {...panel} className="flex min-w-0 flex-1 flex-col lg:min-h-0">
                      <div className="grid flex-1 content-start gap-5 p-4 sm:p-6 lg:overflow-y-auto lg:p-8">
                        <h2 id="s2" ref={headingRef} tabIndex={-1} className="text-[26px] leading-tight font-semibold tracking-[-0.03em] outline-none">
                          {downloaded ? (auto.swap ? "Arquivo baixado." : "Arquivo baixado. Abra no Bambu Studio e clique em fatiar.") : applied ? "Confira o que a IA sugeriu" : "Refinar com a sua IA"}
                        </h2>
                        {!applied ? (
                          <>
                            <div className="grid gap-3 sm:grid-cols-2">
                              <Field className="gap-2">
                                <Label htmlFor="fBrand" className="font-normal text-muted-foreground">Marca do filamento</Label>
                                <NativeSelect id="fBrand" value={marca} onChange={(e) => escolherMarca(e.target.value)} className="h-11 bg-background/60 max-lg:text-base dark:bg-background/60">
                                  {BRANDS.map((b) => (
                                    <option key={b}>{b}</option>
                                  ))}
                                </NativeSelect>
                              </Field>
                              <Field className="gap-2">
                                <Label htmlFor="fNotes" className="font-normal text-muted-foreground">O que você quer melhorar?</Label>
                                <Input id="fNotes" autoComplete="off" value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Ex.: vai ficar no sol" className="h-11 bg-background/60 md:text-base lg:text-sm dark:bg-background/60" />
                              </Field>
                            </div>
                            <div className="grid gap-2.5">
                              <p className="font-medium">1. Copie o resumo e cole na sua IA</p>
                              <div className="flex flex-wrap gap-2">
                                <Button size="lg" className={cn("h-12 rounded-xl max-sm:w-full", !paste.trim() && "btn-hot")} variant={paste.trim() ? "outline" : "default"} onClick={copySummary}>
                                  {copied ? <Check weight="bold" /> : <Copy weight="bold" />}
                                  {copied ? "Copiado" : "Copiar resumo"}
                                </Button>
                                {IAS.map((a) => (
                                  <Button key={a.nome} size="lg" variant="outline" className="h-12 rounded-xl px-3.5 max-sm:flex-1" asChild>
                                    <a href={a.href} target="_blank" rel="noopener noreferrer" onClick={() => track("clique_externo", { destino: a.destino })}>
                                      {a.nome}
                                      <ArrowUpRight />
                                    </a>
                                  </Button>
                                ))}
                              </div>
                              <details ref={detalhesResumo} className="text-sm text-muted-foreground">
                                <summary className="w-fit cursor-pointer py-1.5 hover:text-foreground">Ver o que é copiado</summary>
                                <textarea id="summary" readOnly value={summary} aria-label="Resumo do projeto para a IA" spellCheck={false} className="mt-1 block h-40 w-full resize-none rounded-xl border border-hairline-strong bg-background/70 p-3 font-mono text-[12.5px] leading-relaxed outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40" />
                              </details>
                            </div>
                            <div className="grid gap-2.5">
                              <Label htmlFor="paste" className="text-base font-medium">2. Cole aqui a resposta dela</Label>
                              <Textarea id="paste" value={paste} spellCheck={false} autoComplete="off" onChange={(e) => setPaste(e.target.value)} className="field-sizing-fixed h-28 resize-none bg-background/60 text-base md:text-base lg:text-sm dark:bg-background/60" />
                              {applyError && (
                                <Alert variant="destructive">
                                  <WarningOctagon weight="duotone" />
                                  <AlertTitle>Não consegui ler a resposta</AlertTitle>
                                  <AlertDescription>{applyError} Copie a resposta inteira da IA e tente de novo.</AlertDescription>
                                </Alert>
                              )}
                            </div>
                          </>
                        ) : (
                          <div className="grid content-start gap-3">
                            {auto.swap && <Aviso>{auto.swap}</Aviso>}
                            <div role="status" className="flex flex-wrap items-center gap-2 text-sm">
                              <Badge className="tabular-nums">{counts.change + (counts.change === 1 ? " mudança nova" : " mudanças novas")}</Badge>
                              {counts.same > 0 && <Badge variant="secondary" className="tabular-nums">{counts.same + (counts.same === 1 ? " já estava assim" : " já estavam assim")}</Badge>}
                              {counts.bad > 0 && <Badge variant="destructive" className="tabular-nums">{counts.bad + (counts.bad === 1 ? " ignorada" : " ignoradas")}</Badge>}
                            </div>
                    <ul className="grid gap-2">
                      {items.map((it, i) => (
                        <m.li
                          key={i}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.45, delay: Math.min(i, 12) * 0.045, ease: EASE }}
                        >
                          <label
                            htmlFor={"chk" + i}
                            className={cn(
                              "grid cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 rounded-xl border px-4 py-3 transition-[border-color,background-color,opacity] duration-200",
                              it.status === "change" ? "border-hairline-strong bg-background/50 hover:border-primary/50" : "cursor-default border-hairline bg-transparent",
                              it.status === "change" && !checked[i] && "opacity-60"
                            )}
                          >
                            <Checkbox
                              id={"chk" + i}
                              className="mt-0.5"
                              checked={!!checked[i]}
                              disabled={it.status !== "change"}
                              aria-label={"Aplicar " + (it.spec ? it.spec.label : it.key)}
                              onCheckedChange={(v) => setChecked((c) => ({ ...c, [i]: v === true }))}
                            />
                            <span className="grid min-w-0 gap-1.5">
                              <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                <span className={cn("font-medium", !it.spec && "font-mono text-sm")} translate={it.spec ? undefined : "no"}>{it.spec ? it.spec.label : it.key}</span>
                              </span>
                              {it.status === "change" && (
                                <span className="flex flex-wrap items-center gap-2 font-mono text-[13px] tabular-nums">
                                  <span className="rounded-md bg-del-bg px-1.5 py-0.5 text-del line-through decoration-del/60">{fmtVal(it.spec, it.before)}</span>
                                  <ArrowRight aria-label="para" className="size-3.5 text-muted-foreground" />
                                  <span className="rounded-md bg-add-bg px-1.5 py-0.5 font-semibold text-add">{fmtVal(it.spec, it.after)}</span>
                                </span>
                              )}
                              {it.status === "same" && <span className="font-mono text-[13px] text-muted-foreground tabular-nums">{fmtVal(it.spec, it.before)}</span>}
                              {it.msg && <span className="text-[13px] text-destructive">{it.msg}</span>}
                              {it.reason && <span className="max-w-[70ch] text-sm text-muted-foreground">{it.reason}</span>}
                              {it.conflicts.length > 0 && (
                                <span className="text-[13px] text-warn">Ajuste próprio em: {it.conflicts.join(", ")}. Nesses objetos o valor global é ignorado.</span>
                              )}
                            </span>
                            <Badge variant={STATUS_VARIANT[it.status]}>{STATUS_LABEL[it.status]}</Badge>
                          </label>
                        </m.li>
                      ))}
                    </ul>

                    {conflictItems.length > 0 && (
                      <Field orientation="horizontal" className="rounded-xl border border-warn/30 bg-warn-bg p-3 text-warn">
                        <Checkbox id="rmOv" checked={removeOv} onCheckedChange={(v) => setRemoveOv(v === true)} />
                        <FieldContent>
                          <FieldLabel htmlFor="rmOv">Remover os ajustes próprios dos objetos</FieldLabel>
                          <FieldDescription className="text-inherit opacity-80">
                            {[...new Set(conflictItems.flatMap((it) => it.conflicts.map((c) => `${c} (${it.spec?.label ?? it.key})`)))].join(", ")}
                          </FieldDescription>
                        </FieldContent>
                      </Field>
                    )}
                          </div>
                        )}
                      </div>
                      <Acoes>
                        <Button variant="ghost" className="h-11 text-muted-foreground hover:text-foreground" onClick={() => (applied ? (setApplied(false), setDownloaded(false)) : trocarTela(false))}>
                          <ArrowLeft />
                          Voltar
                        </Button>
                        {applied && !isExample && <LinkAcao onClick={() => fileInput.current?.click()}>Otimizar outro arquivo</LinkAcao>}
                        {!applied ? (
                          <Button size="lg" className={cn("h-12 rounded-xl px-5 max-sm:flex-1", paste.trim() && "btn-hot")} onClick={applyResponse} disabled={!paste.trim()}>
                            Conferir resposta
                          </Button>
                        ) : (
                          <Button size="lg" className="btn-hot h-12 rounded-xl px-5 max-sm:w-full" onClick={isExample ? () => fileInput.current?.click() : download} disabled={!isExample && (busy || (!selected.length && !ativos.length))}>
                            {busy ? <CircleNotch weight="bold" className="animate-spin" /> : isExample ? <UploadSimple weight="bold" /> : <DownloadSimple weight="bold" />}
                            {busy ? "Gerando…" : isExample ? "Agora com o meu arquivo" : "Baixar arquivo ajustado"}
                          </Button>
                        )}
                      </Acoes>
                    </m.section>
                  )}
                </AnimatePresence>
                </div>
              </div>
            )}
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
