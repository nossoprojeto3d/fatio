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
  /** Impressora escolhida pela pessoa ("Bambu Lab A1 mini"). Vazio: a do arquivo. */
  printer?: string
  /** Tipo de filamento escolhido pela pessoa ("PETG"). Vazio: o do arquivo. */
  material?: string
  /** Material que o arquivo tinha antes de o Fatiô trocar. */
  swapped?: string
  /** A Bambu não tem perfil deste material para a impressora e o bico escolhidos. */
  noProfile?: boolean
  /** Placa da mesa escolhida pela pessoa ("Cool Plate"). Vazio: a do arquivo. */
  plate?: string
  /** Placas que a impressora da pessoa não aceita. */
  noPlates?: string[]
  /** Placa que o arquivo tinha antes de o Fatiô trocar. */
  plateFrom?: string
  /** O Fatiô não trocou a placa: a pessoa escolhe no Bambu Studio. */
  plateManual?: boolean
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
export type Materiais = {
  semPlaca: Record<string, string[]>
  impressoras: Record<string, Record<string, Record<string, string>>>
  base: Record<string, Record<string, string[]>>
  perfis: Record<string, { id: string; v: Record<string, string[]> }>
}
export function swapFilament(p: Project, table: Materiais | null, printer?: string): Project
/** "Bambu Lab", "Creality" ou vazio, pelo nome da impressora. */
export function brandOf(name?: string): string
export function otherBrand(p: Project, printer: string): boolean
export function slicer(p: Project): string
export const PLATES: Record<string, { key: string; nome: string }>
export function swapPlate(p: Project, table: Materiais | null): Project
export function extractJson(text: string): unknown
export function evaluateChanges(p: Project, data: unknown): Change[]
export function applyChanges(p: Project, accepted: Change[]): Project
export function buildModified(p: Project, accepted: Change[], opts?: { removeOverrides?: boolean }): Promise<Blob>
export function makeExample(): Promise<ArrayBuffer>
export function fmtVal(spec: Spec | undefined, v: unknown): string
export const GROUPS: string[]
