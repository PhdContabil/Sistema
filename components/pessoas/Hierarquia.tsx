import { GESTORES, iniciais } from "@/lib/pessoas/equipe";
import { listarColaboradores, SETORES_PHD } from "@/lib/pessoas/colaboradores";

// Organograma lido do cadastro (pessoas_perfil), que o Júnior mantém em "Gerenciar colaboradores".
export default async function Hierarquia() {
  // Só entra no organograma quem tem função definida (o Júnior completa em "Gerenciar colaboradores").
  const todos = (await listarColaboradores(false).catch(() => [])).filter((p) => !!p.funcao);
  const gestores = todos.filter((p) => p.setor === "Gestores");
  const setores = SETORES_PHD.filter((s) => s !== "Gestores")
    .map((s) => ({ nome: s, pessoas: todos.filter((p) => p.setor === s) }))
    .filter((s) => s.pessoas.length);
  const formacaoGestor = (nome: string) => GESTORES.find((g) => nome.toLowerCase().includes(g.nome.split(" ")[0].toLowerCase()))?.formacao;
  const total = todos.length;
  return (
    <div className="organograma">
      <div className="org-nivel">
        <div className="org-rotulo mono">Gestores</div>
        <div className="org-linha">
          {gestores.map((g) => (
            <div key={g.id} className="org-card gestor">
              <span className="org-av mono">{iniciais(g.nome)}</span>
              <div>
                <div className="org-nome">{g.nome}</div>
                <div className="org-func">{g.funcao}</div>
                {formacaoGestor(g.nome) && <div className="org-form">{formacaoGestor(g.nome)}</div>}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="org-tronco" />

      <div className="org-nivel">
        <div className="org-rotulo mono">Setores · {setores.length} · {total} pessoas no total</div>
        <div className="org-setores">
          {setores.map((s) => (
            <div key={s.nome} className="org-setor">
              <div className="org-setor-head">
                {s.nome}
                <span className="org-qtd mono">{s.pessoas.length}</span>
              </div>
              <ul className="org-lista">
                {s.pessoas.map((p) => (
                  <li key={p.id}>
                    <span className="org-av sm mono">{iniciais(p.nome)}</span>
                    <span>
                      <span className="org-nome sm">{p.nome}</span>
                      <span className="org-func sm">{p.funcao || ""}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
