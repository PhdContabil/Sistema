import Workspace from "@/components/Workspace";
import PainelBI from "@/components/apps/PainelBI";

export const dynamic = "force-dynamic";

// Painel Power BI "Lucros por presunção" (ticket #1520), no mesmo formato do Painel MEI.
const URL_LUCROS_PRESUNCAO =
  "https://app.powerbi.com/view?r=eyJrIjoiYmExNWRiOTctMzUxYi00YWJiLWE4MTgtODZkMDRiZDAyOTU5IiwidCI6IjQyZmJlOWQwLThmNDItNGEzMS05ZmYyLTU0NzJmMmVkYmJlMCJ9&pageName=ReportSection";

export default function PainelLucrosPresuncaoPage() {
  return (
    <Workspace moduleId="contabil" appName="Painel: Lucros por Presunção">
      <PainelBI url={URL_LUCROS_PRESUNCAO} titulo="Painel: Lucros por Presunção" />
    </Workspace>
  );
}
