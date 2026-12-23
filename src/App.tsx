import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m, useReducedMotion } from "motion/react"
import { toast } from "sonner"
import {
  ArrowCounterClockwise,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CaretLeft,
  ChatCircleText,
  ClipboardText,
  Check,
  CheckCircle,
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
import {
  buildModified,
  buildSummary,
  detect,
  evaluateChanges,
  extractJson,
  fmtVal,
  makeExample,
  openProject,
  type Change,
  type FormData3mf,
  type Project,
} from "@/lib/threemf"

// A cena 3D é pesada (Three.js): carrega à parte, depois do resto da página.
const PrintScene = lazy(() => import("@/components/print-scene"))

// Logo da marca em cor única, no laranja da página (gerado a partir do logo do catálogo).
const LOGO = import.meta.env.BASE_URL + "logo.png"
const INSTAGRAM = "https://instagram.com/nossoprojeto3d"

const OPT = {
  printer: ["Bambu Lab A1", "Bambu Lab A1 mini", "Bambu Lab P1S", "Bambu Lab P1P", "Bambu Lab P2S", "Bambu Lab P3C", "Bambu Lab X1", "Bambu Lab X1 Carbon", "Bambu Lab X1E", "Bambu Lab X2D", "Bambu Lab A2L", "Bambu Lab H2S", "Bambu Lab H2D", "Bambu Lab H2D Pro", "Bambu Lab H2C", "Bambu Lab H3C"],
  nozzle: ["0.2", "0.4", "0.6", "0.8"],
  ams: ["AMS lite (4 cores)", "AMS (4 cores)", "Mais de um AMS", "Sem AMS (1 cor)"],
  type: ["PLA", "PLA Silk", "PLA Matte", "PLA-CF", "PETG", "ABS", "ASA", "TPU", "PC", "PA"],
  use: ["Decorativa ou visual", "Funcional, uso leve", "Funcional, com esforço mecânico", "Protótipo rápido", "Miniatura com muitos detalhes", "Para vender, acabamento caprichado"],
  prio: ["Equilibrada", "Qualidade visual", "Resistência", "Velocidade", "Menos material"],
}
const BRANDS = ["Multifila", "Voolt3D", "Bambu Lab", "3D Lab", "Polymaker", "eSun", "Sunlu", "Creality", "Elegoo", "Overture", "Hatchbox", "Prusament", "Anycubic", "Outros"]
const DEFAULT_FORM: FormData3mf = {
  printer: "Bambu Lab A1",
  nozzle: "0.4",
  ams: "AMS lite (4 cores)",
  filType: "PLA",
  brand: "Multifila",
  use: "Decorativa ou visual",
  prio: "Equilibrada",
  notes: "",
}
const PREFS_KEY = "ajuste3mf.prefs"
// Campos que mudam de peça para peça: não ficam guardados no navegador e voltam ao padrão em cada visita
// e ao ajustar outro arquivo. O resto (impressora, bico, AMS, filamento e marca) é o setup e fica salvo.
const PIECE_FIELDS = { use: DEFAULT_FORM.use, prio: DEFAULT_FORM.prio, notes: DEFAULT_FORM.notes }

type View = 1 | 2 | 3

type Tela = "home" | "ferramenta"
const lerTela = (): Tela => (location.hash === "#ferramenta" ? "ferramenta" : "home")

const STEPS: { n: View; title: string; hint: string }[] = [
  { n: 1, title: "Arquivo", hint: "Envie o projeto e confira a impressão" },
  { n: 2, title: "Claude", hint: "Copie o resumo e peça os ajustes" },
  { n: 3, title: "Aplicar", hint: "Confira as mudanças e baixe" },
]

const STATUS_LABEL = { change: "Muda", same: "Já está assim", bad: "Ignorada" } as const
const STATUS_VARIANT = { change: "default", same: "secondary", bad: "destructive" } as const

const EASE = [0.22, 1, 0.36, 1] as const

function loadForm(): FormData3mf {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}")
    // Ignora campos da peça que versões antigas salvaram.
    const f = { ...DEFAULT_FORM, ...saved, ...PIECE_FIELDS } as FormData3mf
    if (!OPT.printer.includes(f.printer)) f.printer = DEFAULT_FORM.printer
    if (!OPT.nozzle.includes(f.nozzle)) f.nozzle = DEFAULT_FORM.nozzle
    if (!OPT.ams.includes(f.ams)) f.ams = DEFAULT_FORM.ams
    if (!OPT.type.includes(f.filType)) f.filType = DEFAULT_FORM.filType
    if (f.brand === "Volt3D") f.brand = "Voolt3D" // nome antigo, escrito errado
    if (!BRANDS.includes(f.brand)) f.brand = DEFAULT_FORM.brand
    if (!OPT.use.includes(f.use)) f.use = DEFAULT_FORM.use
    if (!OPT.prio.includes(f.prio)) f.prio = DEFAULT_FORM.prio
    return f
  } catch {
    return DEFAULT_FORM
  }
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

function SelectField({
  id,
  label,
  value,
  options,
  onChange,
  className,
}: {
  id: string
  label: string
  value: string
  options: string[]
  onChange: (v: string) => void
  className?: string
}) {
  return (
    <Field className={cn("gap-2", className)}>
      <Label htmlFor={id} className="text-[13px] font-normal text-muted-foreground">
        {label}
      </Label>
      <NativeSelect id={id} name={id} value={value} onChange={(e) => onChange(e.target.value)} className="h-10 bg-background/60 max-lg:text-base dark:bg-background/60">
        {(options.includes(value) ? options : [value, ...options]).map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </NativeSelect>
    </Field>
  )
}

/** Barra de ações da etapa, presa embaixo do painel. */
function Acoes({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 border-t border-hairline bg-card/95 px-4 py-3 backdrop-blur sm:px-6 lg:px-7">
      {children}
    </div>
  )
}

function Stepper({
  view,
  onSelect,
  reachable,
  done,
}: {
  view: View
  onSelect: (v: View) => void
  reachable: (v: View) => boolean
  done: (v: View) => boolean
}) {
  return (
    <nav aria-label="Etapas" className="shrink-0 lg:w-48">
      <ol className="grid grid-cols-3 gap-1.5 lg:grid-cols-1 lg:gap-1">
        {STEPS.map((s) => {
          const active = view === s.n
          const ok = done(s.n)
          const can = reachable(s.n)
          return (
            <li key={s.n}>
              <button
                type="button"
                disabled={!can}
                onClick={() => onSelect(s.n)}
                aria-current={active ? "step" : undefined}
                className={cn(
                  "group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed max-lg:justify-center lg:py-2.5",
                  active ? "bg-card text-foreground shadow-[inset_0_0_0_1px_var(--hairline-strong)]" : "text-muted-foreground",
                  can && !active && "hover:bg-card/60 hover:text-foreground"
                )}
              >
                <span
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-full border font-mono text-xs transition-[background-color,border-color,color,box-shadow] duration-300",
                    active && "border-primary bg-primary text-primary-foreground shadow-[0_0_16px_-4px_var(--primary)]",
                    !active && ok && "border-primary/60 text-primary-ink",
                    !active && !ok && "border-border"
                  )}
                >
                  {ok && !active ? <Check weight="bold" className="size-3.5" /> : s.n}
                </span>
                <span className="truncate text-sm font-medium">{s.title}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

function HeroTitle() {
  const words = "Deixe a IA ajustar seu fatiamento.".split(" ")
  return (
    <h1 id="hero-title" className="grid gap-[0.35em] font-semibold">
      <span className="sr-only">Fatiô: deixe a IA ajustar seu fatiamento.</span>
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
  const [form, setForm] = useState<FormData3mf>(loadForm)
  const [paste, setPaste] = useState("")
  const [items, setItems] = useState<Change[]>([])
  const [checked, setChecked] = useState<Record<number, boolean>>({})
  const [applied, setApplied] = useState(false)
  const [applyError, setApplyError] = useState("")
  const [removeOv, setRemoveOv] = useState(false)
  const [downloaded, setDownloaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState<View>(1)
  const [copied, setCopied] = useState(false)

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

  useEffect(() => {
    try {
      // Guarda só o setup; os campos da peça ficam só nesta visita.
      const { printer, nozzle, ams, filType, brand } = form
      localStorage.setItem(PREFS_KEY, JSON.stringify({ printer, nozzle, ams, filType, brand }))
    } catch {
      /* sem armazenamento */
    }
  }, [form])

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

  const set = <K extends keyof FormData3mf>(k: K, v: FormData3mf[K]) => setForm((f) => ({ ...f, [k]: v }))

  const summary = useMemo(() => (project ? buildSummary(project, form, fileName) : ""), [project, form, fileName])
  const detalhes = useMemo(() => {
    if (!project) return ""
    const n = project.objects.length
    const placas = project.plates || 1
    return [n === 1 ? "1 objeto" : n + " objetos", placas === 1 ? "1 placa" : placas + " placas", project.app].filter(Boolean).join(" · ")
  }, [project])

  const selected = items.filter((it, i) => it.status === "change" && checked[i])
  const conflictItems = selected.filter((it) => it.conflicts.length > 0)
  const counts = { change: 0, same: 0, bad: 0 }
  items.forEach((it) => counts[it.status]++)

  const reachable = (v: View) => v === 1 || !!project
  const done = (v: View) => (v === 1 ? !!project : v === 2 ? applied : downloaded)

  function abrirFerramenta() {
    if (location.hash === "#ferramenta") return
    veioDaHome.current = true
    location.hash = "ferramenta"
    track("abrir_ferramenta")
  }

  function voltarHome() {
    if (veioDaHome.current) {
      veioDaHome.current = false
      history.back()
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

  function goTo(v: View) {
    if (!reachable(v) || v === view) return
    focusOnEnter.current = true
    setView(v)
    scrollToTool()
  }

  async function handleBuffer(buf: ArrayBuffer, name: string, example: boolean) {
    setFileError("")
    try {
      const p = await openProject(buf)
      const d = detect(p)
      const low = d.printer.toLowerCase()
      const match = OPT.printer.filter((o) => low.startsWith(o.toLowerCase())).sort((a, b) => b.length - a.length)[0]
      setForm((f) => ({
        ...f,
        // Vale o que está no arquivo, mesmo fora das listas: o resumo nunca pode citar outra impressora ou filamento.
        printer: match ?? (d.printer || f.printer),
        nozzle: d.nozzle || f.nozzle,
        filType: d.types.length ? [...new Set(d.types)].join(" + ") : f.filType,
      }))
      setProject(p)
      setFileName(name)
      setIsExample(example)
      setItems([])
      setChecked({})
      setApplied(false)
      setApplyError("")
      setDownloaded(false)
      setPaste("")
      setView(1)
      track("arquivo_lido", { exemplo: example })
      toast.success("Arquivo lido: " + name)
      requestAnimationFrame(scrollToTool)
    } catch (e) {
      setProject(null)
      setApplied(false)
      setView(1)
      setFileError((e as Error).message)
      toast.error("Arquivo não aceito.")
      requestAnimationFrame(scrollToTool)
    }
  }

  async function onFile(file?: File) {
    if (!file) return
    if (!/\.3mf$/i.test(file.name)) {
      setFileError("Este não é um arquivo .3mf. Salve a peça como projeto no Bambu Studio e envie o .3mf.")
      setView(1)
      toast.error("Arquivo não aceito.")
      requestAnimationFrame(scrollToTool)
      return
    }
    let buf: ArrayBuffer
    try {
      buf = await file.arrayBuffer()
    } catch {
      setFileError("Não consegui ler o arquivo no navegador. Tente escolher de novo.")
      setView(1)
      toast.error("Arquivo não aceito.")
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
      toast.success("Resumo copiado. Cole no Claude.")
    } catch {
      const ta = document.getElementById("summary") as HTMLTextAreaElement | null
      ta?.focus()
      ta?.select()
      toast.info("Selecionei o texto. Use Ctrl+C para copiar.")
    }
  }

  function applyResponse() {
    setApplyError("")
    if (!project) return
    try {
      const result = evaluateChanges(project, extractJson(paste))
      setItems(result)
      setChecked(Object.fromEntries(result.map((it, i) => [i, it.status === "change"])))
      setApplied(true)
      setDownloaded(false)
      const n = result.filter((it) => it.status === "change").length
      track("resposta_conferida", { alteracoes: n })
      if (n) toast.success(n + (n === 1 ? " alteração pronta para conferir." : " alterações prontas para conferir."))
      else toast.info("Nenhuma alteração aplicável nesta resposta.")
    } catch (e) {
      setApplyError((e as Error).message)
      setApplied(false)
    }
  }

  async function download() {
    if (!project || !selected.length) return
    setBusy(true)
    try {
      const blob = await buildModified(project, selected, { removeOverrides: removeOv && conflictItems.length > 0 })
      const name = fileName.replace(/\.3mf$/i, "") + "-ajustado.3mf"
      saveBlob(blob, name)
      setDownloaded(true)
      track("3mf_baixado", { alteracoes: selected.length })
      toast.success(`${name} gerado com ${selected.length} ${selected.length === 1 ? "alteração" : "alterações"}. Abra no Bambu Studio e fatie de novo.`)
    } catch (e) {
      toast.error("Não consegui gerar o arquivo: " + (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  // Volta à etapa 1 para ajustar outro arquivo; mantém o setup e volta os campos da peça ao padrão
  function restart() {
    setProject(null)
    setFileName("")
    setIsExample(false)
    setFileError("")
    setItems([])
    setChecked({})
    setApplied(false)
    setApplyError("")
    setRemoveOv(false)
    setDownloaded(false)
    setPaste("")
    setForm((f) => ({ ...f, ...PIECE_FIELDS }))
    track("recomecar")
    focusOnEnter.current = true
    setView(1)
    requestAnimationFrame(scrollToTool)
  }

  const statusText = !project
    ? "Etapa 1 de 3: escolha o arquivo .3mf"
    : downloaded
      ? "Pronto: abra no Bambu Studio e fatie de novo"
      : `Etapa ${view} de 3: ${STEPS[view - 1].hint.toLowerCase()}`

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
                  <Button variant="ghost" size="icon" className="-ml-1 shrink-0 text-muted-foreground hover:text-foreground" onClick={voltarHome} aria-label="Voltar ao início">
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
                  Envie seu projeto do Bambu Studio, diga o que você precisa e receba o arquivo ajustado.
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
                    [ClipboardText, "Peça ao Claude"],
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
          {/* Ferramenta: uma etapa em foco por vez */}
          <main
            ref={toolRef}
            aria-label="Ferramenta"
            className="mx-auto flex h-dvh max-w-6xl flex-col gap-3 px-3 pt-[84px] pb-3 sm:px-6 lg:flex-row lg:gap-6 lg:pt-[96px] lg:pb-6"
          >
            {/* Coluna das etapas; no computador, o cupom fica no pé dela */}
            <div className="flex shrink-0 flex-col justify-between gap-4 lg:w-48">
              <Stepper view={view} onSelect={goTo} reachable={reachable} done={done} />
              <ParceiroLateral className="max-lg:hidden" />
            </div>
            <p role="status" aria-live="polite" className="sr-only">
              {statusText}
            </p>

            {/* Painel da etapa: corpo rola por dentro só se precisar; ações fixas embaixo */}
            <div
              onPointerMove={trackSpot}
              className="spotlight relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[1.4rem] border border-hairline-strong bg-card shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
            >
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
                {view === 1 && (
                  <m.section key="v1" aria-labelledby="s1" {...panel} className="flex min-h-0 flex-1 flex-col">
                    <h2 id="s1" ref={headingRef} tabIndex={-1} className="sr-only">
                      {project ? "Arquivo lido" : "Escolha o arquivo"}
                    </h2>
                    <div className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto p-4 sm:p-6 lg:p-7">
                      {!project ? (
                        <div className="grid h-full place-content-center gap-4 py-6">
                          <button
                            type="button"
                            onClick={() => fileInput.current?.click()}
                            className={cn(
                              "group grid w-full max-w-xl place-items-center gap-3 rounded-2xl border border-dashed border-input bg-background/50 px-8 py-12 text-center outline-none transition-[border-color,background-color] duration-300 hover:border-primary/70 hover:bg-primary/[0.04] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:px-16 sm:py-16",
                              dragOver && "border-primary bg-primary/[0.06]"
                            )}
                          >
                            <span className="grid size-12 place-items-center rounded-xl border border-hairline-strong bg-card text-primary-ink transition-transform duration-500 group-hover:-translate-y-0.5">
                              <UploadSimple weight="bold" className="size-6" />
                            </span>
                            <span className="grid gap-1">
                              <span className="font-medium">Escolher arquivo .3mf</span>
                              <span className="text-sm text-muted-foreground">ou arraste para qualquer lugar da página</span>
                            </span>
                          </button>
                          {fileError && (
                            <Alert variant="destructive" className="max-w-xl">
                              <WarningOctagon weight="duotone" />
                              <AlertTitle>Não consegui usar este arquivo</AlertTitle>
                              <AlertDescription>{fileError}</AlertDescription>
                            </Alert>
                          )}
                          <p className="text-center text-sm text-muted-foreground">
                            Sem um arquivo agora?{" "}
                            <button type="button" onClick={loadExample} className="rounded font-medium text-primary-ink underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                              Ver um exemplo
                            </button>
                          </p>
                        </div>
                      ) : (
                        <>
                          {/* Arquivo em uma linha */}
                          <div className="flex items-center gap-3 rounded-xl border border-hairline-strong bg-background/50 p-3">
                            <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-hairline-strong bg-card text-primary-ink">
                              <FileArrowUp weight="duotone" className="size-5" />
                            </span>
                            <span className="grid min-w-0 flex-1">
                              <span className="truncate font-medium">{fileName + (isExample ? " (exemplo)" : "")}</span>
                              <span className="truncate text-[13px] text-muted-foreground">{detalhes}</span>
                            </span>
                            <Button variant="ghost" size="sm" className="shrink-0 text-muted-foreground hover:text-foreground" onClick={() => fileInput.current?.click()}>
                              Trocar
                            </Button>
                          </div>
                          {fileError && (
                            <Alert variant="destructive">
                              <WarningOctagon weight="duotone" />
                              <AlertTitle>Não consegui usar este arquivo</AlertTitle>
                              <AlertDescription>{fileError}</AlertDescription>
                            </Alert>
                          )}
                          {project.sliced && (
                            <p className="-mt-2 flex items-center gap-2 px-1 text-[13px] text-warn">
                              <Warning weight="duotone" className="size-4 shrink-0" />
                              O fatiamento antigo sai do arquivo: fatie de novo no Bambu Studio.
                            </p>
                          )}

                          {/* Impressão: já vem preenchida com o que o app leu no arquivo */}
                          <fieldset className="grid gap-3">
                            <legend className="mb-3 text-sm font-semibold">Impressão</legend>
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                              <SelectField id="fPrinter" label="Impressora" value={form.printer} options={OPT.printer} onChange={(v) => set("printer", v)} className="col-span-2 sm:col-span-1" />
                              <SelectField id="fNozzle" label="Bico (mm)" value={form.nozzle} options={OPT.nozzle} onChange={(v) => set("nozzle", v)} />
                              <SelectField id="fAms" label="AMS" value={form.ams} options={OPT.ams} onChange={(v) => set("ams", v)} />
                              <SelectField id="fType" label="Tipo de filamento" value={form.filType} options={OPT.type} onChange={(v) => set("filType", v)} />
                              <SelectField id="fBrand" label="Marca" value={form.brand} options={BRANDS} onChange={(v) => set("brand", v)} />
                            </div>
                          </fieldset>

                          {/* A peça */}
                          <fieldset className="grid gap-3 border-t border-hairline pt-5">
                            <legend className="sr-only">Peça</legend>
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                              <SelectField id="fUse" label="Uso da peça" value={form.use} options={OPT.use} onChange={(v) => set("use", v)} className="col-span-2 sm:col-span-1" />
                              <SelectField id="fPrio" label="Prioridade" value={form.prio} options={OPT.prio} onChange={(v) => set("prio", v)} className="col-span-2 sm:col-span-1" />
                              <Field className="col-span-2 gap-2 sm:col-span-1">
                                <Label htmlFor="fNotes" className="text-[13px] font-normal text-muted-foreground">
                                  Observações (opcional)
                                </Label>
                                <Input
                                  id="fNotes"
                                  name="notes"
                                  autoComplete="off"
                                  className="h-10 bg-background/60 md:text-base lg:text-sm dark:bg-background/60"
                                  placeholder="Ex.: encaixe justo, vai ficar ao sol…"
                                  value={form.notes}
                                  onChange={(e) => set("notes", e.target.value)}
                                />
                              </Field>
                            </div>
                          </fieldset>
                        </>
                      )}
                    </div>
                    {project && (
                      <Acoes>
                        <span />
                        <Button size="lg" className="btn-hot h-11 rounded-xl px-5 max-sm:flex-1" onClick={() => goTo(2)}>
                          Continuar
                          <ArrowRight weight="bold" />
                        </Button>
                      </Acoes>
                    )}
                  </m.section>
                )}

                {view === 2 && project && (
                  <m.section key="v2" aria-labelledby="s2" {...panel} className="flex min-h-0 flex-1 flex-col">
                    <h2 id="s2" ref={headingRef} tabIndex={-1} className="sr-only">
                      Peça as sugestões ao Claude
                    </h2>
                    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-6 lg:flex-row lg:p-7">
                      <div className="flex min-h-[260px] min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-hairline-strong bg-background/70">
                        <div className="flex items-center justify-between gap-3 border-b border-hairline px-4 py-2">
                          <span className="truncate font-mono text-xs text-muted-foreground" translate="no">
                            resumo · {fileName}
                          </span>
                        </div>
                        <textarea
                          id="summary"
                          readOnly
                          value={summary}
                          aria-label="Resumo do projeto para o Claude"
                          spellCheck={false}
                          className="block min-h-0 w-full flex-1 resize-none bg-transparent p-4 font-mono text-[12.5px] leading-relaxed text-foreground/90 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:ring-inset"
                        />
                      </div>
                      <div className="grid content-start gap-2.5 lg:w-64">
                        <p className="pb-1 text-sm text-muted-foreground">Copie, cole numa conversa nova do Claude e traga a resposta.</p>
                        <Button size="lg" className="btn-hot h-12 rounded-xl" onClick={copySummary}>
                          {copied ? <Check weight="bold" /> : <Copy weight="bold" />}
                          {copied ? "Copiado" : "Copiar resumo"}
                        </Button>
                        <Button size="lg" variant="outline" className="h-12 rounded-xl" asChild>
                          <a href="https://claude.ai/new" target="_blank" rel="noopener noreferrer" onClick={() => track("clique_externo", { destino: "claude.ai" })}>
                            Abrir o Claude
                            <ArrowUpRight />
                          </a>
                        </Button>
                      </div>
                    </div>
                    <Acoes>
                      <Button variant="ghost" className="text-muted-foreground hover:text-foreground" onClick={() => goTo(1)}>
                        <ArrowLeft />
                        Arquivo
                      </Button>
                      <Button size="lg" variant="secondary" className="h-11 rounded-xl px-5" onClick={() => goTo(3)}>
                        Já tenho a resposta
                        <ArrowRight weight="bold" />
                      </Button>
                    </Acoes>
                  </m.section>
                )}

                {view === 3 && project && (
                  <m.section key="v3" aria-labelledby="s3" {...panel} className="flex min-h-0 flex-1 flex-col">
                    <h2 id="s3" ref={headingRef} tabIndex={-1} className="sr-only">
                      Aplique e baixe
                    </h2>
                    <div className={cn("flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-6 lg:overflow-hidden lg:p-7", applied ? "lg:flex-row" : "")}>
                      <div className={cn("flex flex-col gap-3 lg:min-h-0", applied ? "lg:w-72" : "flex-1")}>
                        <Label htmlFor="paste" className="text-[13px] font-normal text-muted-foreground">
                          Resposta do Claude
                        </Label>
                        <Textarea
                          id="paste"
                          name="paste"
                          value={paste}
                          spellCheck={false}
                          autoComplete="off"
                          onChange={(e) => setPaste(e.target.value)}
                          className={cn(
                            "field-sizing-fixed min-h-28 resize-none bg-background/60 font-mono text-base md:text-base lg:text-[12.5px] dark:bg-background/60",
                            applied ? "h-28 lg:h-auto lg:flex-1" : "h-48 flex-1"
                          )}
                          placeholder={'Cole aqui a resposta inteira, por exemplo:\n{"alteracoes":[{"chave":"layer_height","valor":"0.16","motivo":"mais detalhe nas curvas"}]}'}
                        />
                        <Button size="lg" variant={applied ? "outline" : "default"} className={cn("h-11 rounded-xl", !applied && "btn-hot")} onClick={applyResponse} disabled={!paste.trim()}>
                          {applied ? "Conferir de novo" : "Conferir alterações"}
                        </Button>
                        {applyError && (
                          <Alert variant="destructive">
                            <WarningOctagon weight="duotone" />
                            <AlertTitle>Não consegui ler a resposta</AlertTitle>
                            <AlertDescription>{applyError} Copie a resposta inteira do Claude e tente de novo.</AlertDescription>
                          </Alert>
                        )}
                      </div>

                      {applied && (
                        <div className="flex min-w-0 flex-col gap-3 lg:min-h-0 lg:flex-1">
                          {downloaded && (
                            <m.div
                              initial={{ opacity: 0, y: -8 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.5, ease: EASE }}
                              className="flex items-start gap-3 rounded-xl border border-add/30 bg-add-bg px-4 py-3 text-sm text-add"
                            >
                              <CheckCircle weight="duotone" className="mt-0.5 size-5 shrink-0" />
                              <p>Arquivo gerado. Abra no Bambu Studio e fatie de novo.</p>
                            </m.div>
                          )}
                          <div role="status" className="flex flex-wrap items-center gap-2 text-sm">
                            <Badge className="tabular-nums">{counts.change + (counts.change === 1 ? " pronta para aplicar" : " prontas para aplicar")}</Badge>
                            {counts.same > 0 && <Badge variant="secondary" className="tabular-nums">{counts.same + (counts.same === 1 ? " já estava assim" : " já estavam assim")}</Badge>}
                            {counts.bad > 0 && <Badge variant="destructive" className="tabular-nums">{counts.bad + (counts.bad === 1 ? " ignorada" : " ignoradas")}</Badge>}
                            {isExample && <span className="text-[13px] text-muted-foreground">Exemplo: o download libera com um arquivo seu.</span>}
                          </div>

                          {/* A lista rola por dentro; a página não cresce */}
                          <div className="grid content-start gap-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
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
                                        {it.spec && (
                                          <span className="font-mono text-xs text-muted-foreground" translate="no">
                                            {it.key}
                                          </span>
                                        )}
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
                                    {[...new Set(conflictItems.flatMap((it) => it.conflicts.map((c) => `${c} (${it.key})`)))].join(", ")}
                                  </FieldDescription>
                                </FieldContent>
                              </Field>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                    <Acoes>
                      <Button variant="ghost" className="text-muted-foreground hover:text-foreground" onClick={() => goTo(2)}>
                        <ArrowLeft />
                        Resumo
                      </Button>
                      {applied && (
                        <span className="flex flex-wrap justify-end gap-2 max-sm:w-full">
                          <Button size="lg" variant="outline" className="h-11 rounded-xl px-4 max-sm:flex-1" onClick={restart}>
                            <ArrowCounterClockwise weight="bold" />
                            Começar do zero
                          </Button>
                          <Button
                            size="lg"
                            className="btn-hot h-11 rounded-xl px-5 max-sm:flex-1"
                            onClick={download}
                            disabled={!selected.length || isExample || busy}
                            title={isExample ? "O download libera quando você usar um arquivo seu." : undefined}
                          >
                            {busy ? <CircleNotch weight="bold" className="animate-spin" /> : <DownloadSimple weight="bold" />}
                            {busy ? "Gerando…" : `Baixar 3MF${selected.length ? ` (${selected.length})` : ""}`}
                          </Button>
                        </span>
                      )}
                    </Acoes>
                  </m.section>
                )}
              </AnimatePresence>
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
