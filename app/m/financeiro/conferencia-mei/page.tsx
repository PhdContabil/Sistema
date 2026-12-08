import { redirect } from "next/navigation";

// Tela removida (08/12/2026): as divergências MEI x Financeiro ficam só no Sistema MEI.
export default function Page() {
  redirect("/m/financeiro");
}
