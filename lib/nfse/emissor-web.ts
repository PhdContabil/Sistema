// Cancelamento de NFS-e pelo Emissor Nacional WEB (www.nfse.gov.br/EmissorNacional) — SERVIDOR.
// Por que: na API (Sefin), o evento de cancelamento exige que o autor seja o prestador e que a
// assinatura seja do mesmo CNPJ (E0812/E0813) — com o certificado da PHD (procuração) não passa.
// No Emissor web, a PHD entra com o certificado, "representa" o cliente (procuração) e cancela:
// é o mesmo caminho que a pessoa faria à mão no portal.
import https from "node:https";
import type { Cert } from "./nacional";

type Resp = { s: number; b: Buffer; u: string };

function sessao(cert: Cert) {
  const agent = new https.Agent({ key: cert.keyPem, cert: cert.chainPem, keepAlive: true });
  const jar = new Map<string, string>();
  const req = (url: string, body?: string, saltos = 0): Promise<Resp> => new Promise((ok, ko) => {
    const r = https.request(url, {
      agent, method: body != null ? "POST" : "GET", timeout: 40_000,
      headers: {
        Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), "User-Agent": "Mozilla/5.0 (NucleoContabil)",
        ...(body != null ? { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest" } : {}),
      },
    }, (res) => {
      for (const sc of [res.headers["set-cookie"] ?? []].flat()) { const [kv] = sc.split(";"); const i = kv.indexOf("="); jar.set(kv.slice(0, i), kv.slice(i + 1)); }
      const p: Buffer[] = [];
      res.on("data", (d) => p.push(d));
      res.on("end", () => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && saltos < 8) {
          ok(req(new URL(res.headers.location, url).toString(), undefined, saltos + 1)); return;
        }
        ok({ s: res.statusCode ?? 0, b: Buffer.concat(p), u: url });
      });
    });
    r.on("timeout", () => r.destroy(new Error("tempo esgotado no Emissor Nacional")));
    r.on("error", ko);
    if (body != null) r.write(body);
    r.end();
  });
  return req;
}

const desHtml = (v: string) => v.replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&").replace(/&quot;/g, '"');

/** Cancela a NFS-e no Emissor Nacional web, representando o prestador (procuração para a PHD). */
export async function cancelarPeloEmissorWeb(p: { chave: string; cnpjPrestador: string; amb: 1 | 2; cMotivo: 1 | 2 | 9; justificativa: string; cert: Cert }):
  Promise<{ ok: true } | { ok: false; erro: string }> {
  const req = sessao(p.cert);
  const host = p.amb === 1 ? "nfse.gov.br" : "producaorestrita.nfse.gov.br";
  const B = `https://www.${host}/EmissorNacional/`;
  try {
    const login = await req(`https://certificado.${host}/EmissorNacional/Certificado`);
    if (!/Dashboard/i.test(login.u)) return { ok: false, erro: "Não consegui entrar no Emissor Nacional com o certificado da PHD." };
    let rep = await req(B + "ModalProcuracoes/IniciarRepresentacao/", `Inscricao=${p.cnpjPrestador}&InscricaoUsuarioRepresentado=`);
    if (!/"Sucesso":true/.test(rep.b.toString())) {
      // Às vezes a 1ª tentativa falha (representação anterior aberta): encerra e tenta de novo.
      await req(B + "ModalProcuracoes/EncerrarRepresentacao/", "");
      rep = await req(B + "ModalProcuracoes/IniciarRepresentacao/", `Inscricao=${p.cnpjPrestador}&InscricaoUsuarioRepresentado=`);
      if (!/"Sucesso":true/.test(rep.b.toString())) return { ok: false, erro: "O Emissor Nacional não deixou a PHD representar este cliente (confira a procuração eletrônica)." };
    }
    await req(B);
    const lista = (await req(B + "Notas/Emitidas")).b.toString();
    const pos = lista.indexOf(p.chave);
    if (pos < 0) return { ok: false, erro: "A nota não apareceu na lista de emitidas do Emissor Nacional." };
    const tr = lista.slice(lista.lastIndexOf("<tr", pos), pos);
    const chaveInterna = /data-chave="([^"]+)"/.exec(tr)?.[1];
    if (!chaveInterna) return { ok: false, erro: "Não achei a nota na tela do Emissor Nacional." };
    const modal = await req(B + "Notas/Emitidas/ModalCancelamento/", "chave=" + encodeURIComponent(chaveInterna));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let mj: any; try { mj = JSON.parse(modal.b.toString()); } catch { return { ok: false, erro: "Resposta inesperada do Emissor Nacional ao abrir o cancelamento." }; }
    if (!mj.Sucesso) return { ok: false, erro: String(mj.Mensagem || "O Emissor Nacional não permitiu cancelar esta nota.") };
    if (mj.TipoEvento === 101103) return { ok: false, erro: `${mj.Mensagem ?? ""} Neste caso só cancela com análise fiscal do município (pedir pelo portal).`.trim() };
    const html = String(mj.Html ?? mj.HTML ?? "");
    const campos = new URLSearchParams();
    for (const m of html.matchAll(/<input[^>]*name="([^"]+)"[^>]*value="([^"]*)"/g)) if (!campos.has(m[1])) campos.set(m[1], desHtml(m[2]));
    campos.set("MotivoCancelamento", String(p.cMotivo));
    campos.set("Justificativa", p.justificativa.trim().slice(0, 255));
    const env = await req(B + "Notas/Emitidas/CancelarNFSe", campos.toString());
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let ej: any; try { ej = JSON.parse(env.b.toString()); } catch { return { ok: false, erro: `Emissor Nacional HTTP ${env.s} ao cancelar.` }; }
    if (ej.AssinarPedRegEvento) return { ok: false, erro: "O Emissor Nacional pediu assinatura no navegador: cancele pelo portal e marque a nota como cancelada." };
    if (ej.Processado && ej.Sucesso) return { ok: true };
    const msg = String(ej.HTML ?? ej.Mensagem ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    return { ok: false, erro: msg.slice(0, 400) || "O Emissor Nacional não confirmou o cancelamento." };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "Falha ao falar com o Emissor Nacional." };
  } finally {
    await req(B + "ModalProcuracoes/EncerrarRepresentacao/", "").catch(() => null);
  }
}
