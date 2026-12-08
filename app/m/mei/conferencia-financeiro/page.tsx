import { redirect } from "next/navigation";

// A conferência passou para dentro do Sistema MEI (Controle e relatórios > Divergências Financeiro).
export default function Page() {
  redirect("/m/mei/sistema");
}
