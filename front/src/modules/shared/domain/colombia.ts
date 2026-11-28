// Colombia as the store asks for it: identity documents and departments (with the codes orders always used).

export const documentTypes = [
  { value: "CC", label: "Cédula de ciudadanía" }, { value: "NIT", label: "NIT" }, { value: "CE", label: "Cédula de extranjería" }, { value: "PA", label: "Pasaporte" }, { value: "TI", label: "Tarjeta de identidad" },
] as const

/** Departments with the codes the orders have always used (ISO 3166-2:CO). */
export const departments: { code: string; name: string }[] = [
  ["CO-DC", "Bogotá, D. C."], ["CO-AMA", "Amazonas"], ["CO-ANT", "Antioquia"], ["CO-ARA", "Arauca"], ["CO-ATL", "Atlántico"], ["CO-BOL", "Bolívar"], ["CO-BOY", "Boyacá"], ["CO-CAL", "Caldas"],
  ["CO-CAQ", "Caquetá"], ["CO-CAS", "Casanare"], ["CO-CAU", "Cauca"], ["CO-CES", "Cesar"], ["CO-CHO", "Chocó"], ["CO-COR", "Córdoba"], ["CO-CUN", "Cundinamarca"], ["CO-GUA", "Guainía"],
  ["CO-GUV", "Guaviare"], ["CO-HUI", "Huila"], ["CO-LAG", "La Guajira"], ["CO-MAG", "Magdalena"], ["CO-MET", "Meta"], ["CO-NAR", "Nariño"], ["CO-NSA", "Norte de Santander"], ["CO-PUT", "Putumayo"],
  ["CO-QUI", "Quindío"], ["CO-RIS", "Risaralda"], ["CO-SAP", "San Andrés y Providencia"], ["CO-SAN", "Santander"], ["CO-SUC", "Sucre"], ["CO-TOL", "Tolima"], ["CO-VAC", "Valle del Cauca"], ["CO-VAU", "Vaupés"], ["CO-VID", "Vichada"],
].map(([code, name]) => ({ code, name }))

/** "Antioquia" for "CO-ANT"; the code itself when it is not one of them (older orders). */
export const departmentName = (code: string | null | undefined) => departments.find((d) => d.code === code)?.name ?? code ?? ""

/** The natural regions, to find and set departments in groups (the panel's delivery prices). */
export const regions: { id: string; name: string; codes: string[] }[] = [
  { id: "andina", name: "Andina", codes: ["CO-DC", "CO-ANT", "CO-BOY", "CO-CAL", "CO-CUN", "CO-HUI", "CO-NSA", "CO-QUI", "CO-RIS", "CO-SAN", "CO-TOL"] },
  { id: "caribe", name: "Caribe", codes: ["CO-ATL", "CO-BOL", "CO-CES", "CO-COR", "CO-LAG", "CO-MAG", "CO-SUC"] },
  { id: "pacifica", name: "Pacífica", codes: ["CO-CHO", "CO-VAC", "CO-CAU", "CO-NAR"] },
  { id: "orinoquia", name: "Orinoquía", codes: ["CO-ARA", "CO-CAS", "CO-MET", "CO-VID"] },
  { id: "amazonia", name: "Amazonía", codes: ["CO-AMA", "CO-CAQ", "CO-GUA", "CO-GUV", "CO-PUT", "CO-VAU"] },
  { id: "insular", name: "Insular", codes: ["CO-SAP"] },
]
