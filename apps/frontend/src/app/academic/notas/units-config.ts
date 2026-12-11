export type GradesUnitSlug = "uni" | "uniego" | "raizes" | "florence"

export interface GradesUnitConfig {
  slug: GradesUnitSlug
  label: string
  shortLabel: string
  badge: string
  description: string
}

export const GRADES_UNITS: GradesUnitConfig[] = [
  {
    slug: "uni",
    label: "UniEVANGÉLICA",
    shortLabel: "UniEVANGÉLICA",
    badge: "ONLINE UNI",
    description:
      "Espelhamento e integração de notas VA1, VA2 e VA3 das turmas 100% online da UniEVANGÉLICA.",
  },
  {
    slug: "uniego",
    label: "FAEGO / UNIEGO",
    shortLabel: "FAEGO / UNIEGO",
    badge: "ONLINE UNIEGO",
    description:
      "Espelhamento e integração de notas VA1, VA2 e VA3 das turmas 100% online da FAEGO / UNIEGO.",
  },
  {
    slug: "raizes",
    label: "Faculdade Raízes",
    shortLabel: "RAÍZES",
    badge: "ONLINE RAÍZES",
    description:
      "Espelhamento e integração de notas VA1, VA2 e VA3 das turmas 100% online da Faculdade Raízes.",
  },
  {
    slug: "florence",
    label: "FLORENCE (EEFN)",
    shortLabel: "FLORENCE",
    badge: "ONLINE FLORENCE",
    description:
      "Espelhamento e integração de notas VA1, VA2 e VA3 das turmas 100% online da Escola de Enfermagem Florence Nightingale (EEFN).",
  },
]

export const GRADES_UNIT_BY_SLUG: Record<GradesUnitSlug, GradesUnitConfig> = {
  uni: GRADES_UNITS[0],
  uniego: GRADES_UNITS[1],
  raizes: GRADES_UNITS[2],
  florence: GRADES_UNITS[3],
}
