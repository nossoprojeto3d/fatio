export type Spec = { key: string; label: string; group: string; type: string; unit?: string; min?: number; max?: number; list?: string[] }
export type Change = {
  key: string
  spec?: Spec
  reason: string
  before: unknown
  after: unknown
  status: "change" | "same" | "bad"
  msg: string
  conflicts: string[]
  risky?: boolean
}
export type Pedido = { printer?: string; brand: string; use: string }
export type Project = {
  zip: unknown
  cfg: Record<string, unknown>
  modelXml: string
  app: string
  objects: { id: string; name: string; overrides: string[] }[]
  plates: number
  sliced: boolean
  fixedLayers: boolean
  /** Bico escolhido pela pessoa ("0.6"). Vazio: o do arquivo. */
  nozzle?: string
  /** Tipo de filamento escolhido pela pessoa ("PETG"). Vazio: o do arquivo. */
  material?: string
  /** A capa do projeto (peça montada) ou uma imagem por placa. */
  thumbs: Blob[]
}
export function openProject(buf: ArrayBuffer | Uint8Array): Promise<Project>
export function detect(p: Project): { printer: string; nozzle: string; types: string[]; names: string[]; colours: string[] }
export type Achados = {
  pieces: { id: string; altura: number; base: number; suporte: number; topoPlano: number; curvo: number }[] | null
  applied: Change[]
  warnings: string[]
  rules: string[]
}
export function buildSummary(p: Project, f: Pedido, fileName: string, found?: Achados): string
export function extractJson(text: string): unknown
export function evaluateChanges(p: Project, data: unknown): Change[]
export function applyChanges(p: Project, accepted: Change[]): Project
export function buildModified(p: Project, accepted: Change[], opts?: { removeOverrides?: boolean }): Promise<Blob>
export function makeExample(): Promise<ArrayBuffer>
export function fmtVal(spec: Spec | undefined, v: unknown): string
export const GROUPS: string[]
