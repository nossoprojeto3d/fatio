import type { Change, Project } from "./threemf"
export type Peca = { id: string; altura: number; base: number; suporte: number; topoPlano: number; curvo: number; virar: "" | "invertida" | "outro" }
export type UseId = "decorar" | "chaveiro" | "dia" | "forca" | "calor" | "outro"
export const USES: { id: UseId; label: string; summary: string }[]
export function guardAi(changes: Change[], applied: Change[], pieces: Peca[] | null): Change[]
export function autoAdjust(p: Project, use: UseId, pieces: Peca[] | null, printer?: string): { items: (Change & { title: string })[]; warnings: string[]; swap: string }
export type Linha = Change & { title: string; from: "fatio" | "ia"; on: boolean }
export function joinChanges(p: Project, auto: (Change & { title: string })[], ai: Change[]): Linha[]
export const RULES: string[]
