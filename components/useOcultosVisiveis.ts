"use client";

// Módulos ocultos (só T.I.) que a pessoa logada pode ver. Começa vazio: até a
// resposta chegar, nenhum módulo oculto aparece (não pisca para quem não pode).
import { useEffect, useState } from "react";

let cache: Promise<string[]> | null = null;

export function carregarOcultosVisiveis(): Promise<string[]> {
  if (!cache) {
    cache = fetch("/api/acesso", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => (Array.isArray(j.ocultosVisiveis) ? j.ocultosVisiveis : []))
      .catch(() => { cache = null; return []; });
  }
  return cache;
}

export function useOcultosVisiveis(): string[] {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => { carregarOcultosVisiveis().then(setIds); }, []);
  return ids;
}
