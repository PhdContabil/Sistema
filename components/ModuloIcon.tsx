// Ícones line-style dos módulos do Hub — recriados do handoff de design
// (Hub Nucleo Contabil.dc.html): stroke branco, 22x22, stroke-width 2, round caps/joins.

function Svg({ children }: { children: React.ReactNode }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

const ICONS: Record<string, React.ReactNode> = {
  fiscal: (
    <Svg>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M9 13h6M9 17h6" />
    </Svg>
  ),
  pessoas: (
    <Svg>
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </Svg>
  ),
  trabalhista: (
    <Svg>
      <rect x="2" y="7" width="20" height="14" rx="2" />
      <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
    </Svg>
  ),
  financeiro: (
    <Svg>
      <line x1="12" y1="1" x2="12" y2="23" />
      <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
    </Svg>
  ),
  paralegal: (
    <Svg>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <circle cx="12" cy="15" r="2.5" />
    </Svg>
  ),
  contabil: (
    <Svg>
      <rect x="4" y="2" width="16" height="20" rx="2" />
      <line x1="8" y1="7" x2="16" y2="7" />
      <line x1="8" y1="11" x2="16" y2="11" />
      <line x1="8" y1="15" x2="12" y2="15" />
    </Svg>
  ),
  // Fachada de loja: o MEI é o pequeno negócio de uma pessoa só. Vitrine com
  // toldo se distingue bem dos outros ícones, que são documento, pasta e tela.
  mei: (
    <Svg>
      <path d="M3.5 9 5 4.6A1 1 0 0 1 6 4h12a1 1 0 0 1 .95.6L20.5 9" />
      <path d="M3.5 9h17" />
      <path d="M5 9v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9" />
      <path d="M9.5 21v-5.5h5V21" />
    </Svg>
  ),
  // Formulário com "R$": declaração de imposto de renda.
  irpf: (
    <Svg>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M12 11v7M14 12.5h-2.6a1.2 1.2 0 0 0 0 2.4h1.2a1.2 1.2 0 0 1 0 2.4H10" />
    </Svg>
  ),
  tecnologia: (
    <Svg>
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <line x1="8" y1="21" x2="16" y2="21" />
      <line x1="12" y1="17" x2="12" y2="21" />
    </Svg>
  ),
  // Aperto de mãos simplificado: duas pessoas ligadas — integração de cliente.
  integracao: (
    <Svg>
      <circle cx="8" cy="7" r="3" />
      <circle cx="16" cy="7" r="3" />
      <path d="M2 20v-1a5 5 0 0 1 5-5h2" />
      <path d="M22 20v-1a5 5 0 0 0-5-5h-2" />
      <path d="M9 17l3-3 3 3" />
    </Svg>
  ),
  societario: (
    <Svg>
      <path d="M3 21h18" />
      <path d="M5 21V7l7-4 7 4v14" />
      <path d="M9 21V12h6v9" />
    </Svg>
  ),
};

/** Ícone de relógio usado no card de destaque "Ponto Digital". */
export function IconePonto() {
  return (
    <Svg>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 3" />
    </Svg>
  );
}

/** Lupa sobre pasta — atalho "Empresas" (busca no SharePoint). */
export function IconeEmpresas() {
  return (
    <Svg>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v3" />
      <path d="M3 7v10a2 2 0 0 0 2 2h6" />
      <circle cx="16.5" cy="16.5" r="3.5" />
      <path d="M21 21l-2-2" />
    </Svg>
  );
}

export default function ModuloIcon({ id }: { id: string }) {
  return <>{ICONS[id] ?? null}</>;
}
