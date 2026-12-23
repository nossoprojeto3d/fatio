import type { Change, Project } from "./threemf"
export type Peca = { id: string; altura: number; base: number; suporte: number; topoPlano: number; curvo: number; virar: "" | "invertida" | "outro" }
export type UseId = "decorar" | "dia" | "forca" | "vender"
export const USES: { id: UseId; label: string; summary: string }[]
export function autoAdjust(p: Project, use: UseId, pieces: Peca[] | null): { items: (Change & { title: string })[]; warnings: string[] }
