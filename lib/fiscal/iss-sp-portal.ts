// Cliente HTTP da NFS-e da Prefeitura de São Paulo (nfe.prefeitura.sp.gov.br)
// para as Guias de Pagamento (DAMSP) — SERVIDOR.
//
// Sem navegador: o sistema é ASP.NET WebForms (cada ação é um POST do
// formulário com __VIEWSTATE) e o login é o Login Único (pmspauth, OAuth) com
// a Senha Web. Caminho mapeado em 12/2026, sem CAPTCHA:
//   login.aspx -> POST /connect/login -> pmspauth /account/login (Username,
//   Password, __RequestVerificationToken) -> /connect/callback -> contribuinte/
//   guias.aspx (POST ddlInscricao/ddlExercicio/ddlMes + Guias=rbPendentes)
//   "Guias a emitir": link guia.aspx?inscricao&exercicio&mes -> POST
//     ckEmitidas/ckRetidas + btGerarGuia -> guiaprint.aspx?guia=N
//   "Guias emitidas": link guia.aspx?guia=N
//   PDF: guiaprint.aspx?guia=N + POST __EVENTTARGET=ctl00$cphBase$btExportar
//
// O pmspauth não envia o certificado intermediário (Sectigo OV R36): vai junto.
import https from "node:https";
import tls from "node:tls";

const NFE = "https://nfe.prefeitura.sp.gov.br";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const SECTIGO_OV_R36 = `-----BEGIN CERTIFICATE-----
MIIGTDCCBDSgAwIBAgIQLBo8dulD3d3/GRsxiQrtcTANBgkqhkiG9w0BAQwFADBf
MQswCQYDVQQGEwJHQjEYMBYGA1UEChMPU2VjdGlnbyBMaW1pdGVkMTYwNAYDVQQD
Ey1TZWN0aWdvIFB1YmxpYyBTZXJ2ZXIgQXV0aGVudGljYXRpb24gUm9vdCBSNDYw
HhcNMjEwMzIyMDAwMDAwWhcNMzYwMzIxMjM1OTU5WjBgMQswCQYDVQQGEwJHQjEY
MBYGA1UEChMPU2VjdGlnbyBMaW1pdGVkMTcwNQYDVQQDEy5TZWN0aWdvIFB1Ymxp
YyBTZXJ2ZXIgQXV0aGVudGljYXRpb24gQ0EgT1YgUjM2MIIBojANBgkqhkiG9w0B
AQEFAAOCAY8AMIIBigKCAYEApkMtJ3R06jo0fceI0M52B7K+TyMeGcv2BQ5AVc3j
lYt76TvHIu/nNe22W/RJXX9rWUD/2GE6GF5x0V4bsY7K3IeJ8E7+KzG/TGboySfD
u+F52jqQBbY62ofhYjMeiAbLI02+FqwHeM8uIrUtcX8b2RCxF358TB0NHVccAXZc
FYgZndZCeXxjuca7pJJ20LLUnXtgXcjAE1vY4WvbReW0W6mkeZyNGdmpTcFs5Y+s
yy6LtE5Zocji9J9NlNnReox2RWVyEXpA1ChZ4gqN+ZpVSIQ0HBorVFbBKyhdZyEX
gZgNSNtBRwxqwIzJePJhYd4ZUhO1vk+/uP3nwDk0p95q/j7naXNCSvESnrHPypaB
WRK066nKfPRPi9m9kIOhMdYfS8giFRTcdgL24Ycilj7ecAK9Trh0VbjwouJ4WH+x
bt47u68ZFCD/ac55I0DNHkCpaPruj6e9Rmr7K46wZDAYXuEAqB7tGG/jd6JAA+H2
O44CV98NRsU213f1kScIZntNAgMBAAGjggGBMIIBfTAfBgNVHSMEGDAWgBRWc1hk
lfmSGrASKgRieaFAFYghSTAdBgNVHQ4EFgQU42Z0u3BojSxdTg6mSo+bNyKcgpIw
DgYDVR0PAQH/BAQDAgGGMBIGA1UdEwEB/wQIMAYBAf8CAQAwHQYDVR0lBBYwFAYI
KwYBBQUHAwEGCCsGAQUFBwMCMBsGA1UdIAQUMBIwBgYEVR0gADAIBgZngQwBAgIw
VAYDVR0fBE0wSzBJoEegRYZDaHR0cDovL2NybC5zZWN0aWdvLmNvbS9TZWN0aWdv
UHVibGljU2VydmVyQXV0aGVudGljYXRpb25Sb290UjQ2LmNybDCBhAYIKwYBBQUH
AQEEeDB2ME8GCCsGAQUFBzAChkNodHRwOi8vY3J0LnNlY3RpZ28uY29tL1NlY3Rp
Z29QdWJsaWNTZXJ2ZXJBdXRoZW50aWNhdGlvblJvb3RSNDYucDdjMCMGCCsGAQUF
BzABhhdodHRwOi8vb2NzcC5zZWN0aWdvLmNvbTANBgkqhkiG9w0BAQwFAAOCAgEA
BZXWDHWC3cubb/e1I1kzi8lPFiK/ZUoH09ufmVOrc5ObYH/XKkWUexSPqRkwKFKr
7r8OuG+p7VNB8rifX6uopqKAgsvZtZsq7iAFw04To6vNcxeBt1Eush3cQ4b8nbQR
MQLChgEAqwhuXp9P48T4QEBSksYav7+aFjNySsLYlPzNqVM3RNwvBdvp6vgDtGwc
xlKQZVuuNVIaoYyls8swhxDeSHKpRdxRauTLZ+pl+wGvy0pnrLEJGSz9mOEmfbod
e/XopR2NGqaHJ6bIjyxPu6UtyQGI26En7UAEozACrHz06Nx2jTAY9E6NeB6XuobE
wLK025ZRmvglcURG1BrV24tGHHTgxCe8M3oGlpUSMTKQ2dkgljZVYt+gKdFtWELZ
MuRdi+X3XsrR8LFz+aLUiDRfQqhmw3RxjIyVKvvu9UPYY1nsvxYmFnUSeM+2q1z/
iPUry+xDY9MC6+IhleKT094VKdFVp7LXH42+wvU+17lRolQ2mK2N/nBLVBwaIhib
QXw4VYKwB86Bc6eS6iqsc94KEgD/U4VsjmgfhK+Xp4NM+VYzTTa3QeV3p8xOM0cw
q1p8oZFA+OBcz3FYWpDIe5j0NWKlw9hXsTyPY/HeZUV59akskSOSRSmDfe8wJDPX
58uB9/7lud0G3x0pxQAcffP0ayKavNwDTw4UfJ34cEw=
-----END CERTIFICATE-----`;

let agente: https.Agent | null = null;
function agent() {
  return (agente ??= new https.Agent({ ca: [...tls.rootCertificates, SECTIGO_OV_R36], keepAlive: true, maxSockets: 4 }));
}

export class PrefeituraSpError extends Error {
  constructor(msg: string, public tipo: "login" | "portal" = "portal") { super(msg); this.name = "PrefeituraSpError"; }
}

interface Resposta { status: number; url: string; headers: Record<string, string | string[] | undefined>; corpo: Buffer }

/** Sessão: um cookie jar por login. */
export class SessaoSp {
  private jar = new Map<string, string>(); // "host|nome" -> valor

  private cookies(url: URL) {
    return [...this.jar.entries()].filter(([k]) => url.hostname.endsWith(k.split("|")[0])).map(([k, v]) => `${k.split("|")[1]}=${v}`).join("; ");
  }
  private guardar(url: URL, setCookie: string[] | string | undefined) {
    for (const c of ([] as string[]).concat(setCookie ?? [])) {
      const [kv] = c.split(";"); const i = kv.indexOf("=");
      if (i < 0) continue;
      const dom = /domain=\.?([^;]+)/i.exec(c)?.[1]?.trim() || url.hostname;
      const nome = kv.slice(0, i).trim(), valor = kv.slice(i + 1);
      if (/expires=Thu, 01[- ]Jan[- ]1970/i.test(c) || /max-age=0/i.test(c)) this.jar.delete(`${dom}|${nome}`);
      else this.jar.set(`${dom}|${nome}`, valor);
    }
  }

  private umPedido(url: URL, metodo: string, corpo?: string): Promise<Resposta> {
    return new Promise((resolve, reject) => {
      const headers: Record<string, string> = { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,application/pdf,*/*", "Accept-Language": "pt-BR" };
      const ck = this.cookies(url); if (ck) headers.Cookie = ck;
      if (corpo !== undefined) { headers["Content-Type"] = "application/x-www-form-urlencoded"; headers["Content-Length"] = String(Buffer.byteLength(corpo)); }
      const req = https.request(url, { method: metodo, agent: agent(), headers, timeout: 40_000 }, (res) => {
        const partes: Buffer[] = [];
        res.on("data", (d) => partes.push(d));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, url: url.href, headers: res.headers, corpo: Buffer.concat(partes) }));
      });
      req.on("timeout", () => req.destroy(new Error("tempo esgotado")));
      req.on("error", (e) => reject(new PrefeituraSpError(`Sem resposta da Prefeitura (${e.message}).`)));
      if (corpo !== undefined) req.write(corpo);
      req.end();
    });
  }

  /** GET/POST seguindo redirecionamentos (POST vira GET depois de 302/303). */
  async pedir(endereco: string, form?: Record<string, string>): Promise<Resposta> {
    let url = new URL(endereco, NFE), metodo = form ? "POST" : "GET";
    let corpo = form ? new URLSearchParams(form).toString() : undefined;
    for (let i = 0; i < 15; i++) {
      const r = await this.umPedido(url, metodo, corpo);
      this.guardar(url, r.headers["set-cookie"]);
      const loc = r.headers.location;
      if (r.status >= 300 && r.status < 400 && typeof loc === "string") {
        url = new URL(loc, url); metodo = "GET"; corpo = undefined; continue;
      }
      return r;
    }
    throw new PrefeituraSpError("Redirecionamentos demais na Prefeitura.");
  }
}

// ------------------------------------------------------------------ HTML
const desHtml = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)));
const texto = (html: string) => desHtml(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const attr = (tag: string, nome: string) => { const m = new RegExp(`\\b${nome}="([^"]*)"`, "i").exec(tag); return m ? desHtml(m[1]) : undefined; };

/** Campos ocultos de um formulário (VIEWSTATE e cia.). */
export function ocultos(html: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of html.matchAll(/<input\b[^>]*>/gi)) {
    if ((attr(m[0], "type") ?? "").toLowerCase() !== "hidden") continue;
    const n = attr(m[0], "name"); if (n) out[n] = attr(m[0], "value") ?? "";
  }
  return out;
}
function valorDoInput(html: string, nome: string) {
  for (const m of html.matchAll(/<input\b[^>]*>/gi)) if (attr(m[0], "name") === nome) return attr(m[0], "value") ?? "";
  return undefined;
}
const dataIso = (br: string) => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(br); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const numBR = (v: string) => Number(v.replace(/\./g, "").replace(",", ".")) || 0;
const MESES: Record<string, string> = { JAN: "01", FEV: "02", MAR: "03", ABR: "04", MAI: "05", JUN: "06", JUL: "07", AGO: "08", SET: "09", OUT: "10", NOV: "11", DEZ: "12" };

// ------------------------------------------------------------------ login
/** Entra com a Senha Web. Lança PrefeituraSpError("login") com a mensagem da Prefeitura se recusar. */
export async function entrar(usuario: string, senha: string): Promise<SessaoSp> {
  const s = new SessaoSp();
  await s.pedir("/login.aspx");
  const tela = await s.pedir("/connect/login", { qs: "" });
  const html = tela.corpo.toString("utf8");
  if (!/pmspauth/.test(tela.url) || !/name="Password"/.test(html)) throw new PrefeituraSpError("A tela de login da Prefeitura mudou (Senha Web não encontrada).");
  const form = /<form\b[^>]*>[\s\S]*?name="Password"[\s\S]*?<\/form>/i.exec(html)?.[0] ?? html;
  const acao = attr(/<form\b[^>]*>/i.exec(form)?.[0] ?? "", "action") || tela.url;
  const r = await s.pedir(new URL(acao, tela.url).href, { ...ocultos(form), Username: usuario.replace(/\D/g, ""), Password: senha });
  if (/pmspauth/.test(r.url)) {
    const h = r.corpo.toString("utf8");
    const msg = [...h.matchAll(/class="[^"]*(?:text-danger|validation-summary|alert)[^"]*"[^>]*>([\s\S]*?)<\/(?:div|span|li)>/gi)].map((m) => texto(m[1])).filter(Boolean)[0];
    throw new PrefeituraSpError(msg ? `Senha Web recusada: ${msg}` : "Senha Web recusada pela Prefeitura.", "login");
  }
  return s;
}

// ------------------------------------------------------------------ guias
export interface GuiaSp {
  ccm: string; razao: string;
  /** 'AAAA-MM' */
  competencia: string;
  situacao: "a_emitir" | "emitida";
  numero: string; valor: number; vencimento: string | null; emissao: string | null;
  /** Link da Prefeitura para emitir (a_emitir) ou abrir (emitida). */
  link: string;
}

export interface Contribuinte { ccm: string; razao: string }

export function lerGuias(html: string, c: Contribuinte): GuiaSp[] {
  const out: GuiaSp[] = [];
  for (const tr of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const linha = tr[1];
    if (/<table/i.test(linha)) {
      // linha com tabela aninhada (Seleção para Parcelamento): pega só até ela
    }
    const link = /href="(guia\.aspx\?[^"]+)"/i.exec(linha)?.[1];
    if (!link) continue;
    const tds = [...linha.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => texto(m[1]));
    const inc = /([A-Z]{3})\s*\/\s*(\d{4})/.exec(tds[0] ?? "");
    if (!inc || !MESES[inc[1]]) continue;
    const href = desHtml(link);
    const numero = /[?&]guia=(\d+)/.exec(href)?.[1] ?? "";
    out.push({
      ccm: c.ccm, razao: c.razao, competencia: `${inc[2]}-${MESES[inc[1]]}`,
      situacao: numero ? "emitida" : "a_emitir", numero: numero.replace(/^0+/, ""),
      vencimento: dataIso(tds[1] ?? ""), emissao: dataIso(tds[2] ?? ""), valor: numBR(tds[3] ?? ""),
      link: href,
    });
  }
  return out;
}

/** Contribuintes (CCMs) que este login enxerga em Guias de Pagamento. */
export async function contribuintes(s: SessaoSp): Promise<{ lista: Contribuinte[]; html: string }> {
  const r = await s.pedir("/contribuinte/guias.aspx");
  const html = r.corpo.toString("utf8");
  if (!/ddlInscricao/.test(html)) throw new PrefeituraSpError("Não abriu Guias de Pagamento (sessão expirada ou sem acesso).");
  const sel = /<select[^>]*ddlInscricao[^>]*>([\s\S]*?)<\/select>/i.exec(html)?.[1] ?? "";
  const lista = [...sel.matchAll(/<option[^>]*value="(\d+)"[^>]*>([^<]*)</gi)].map((m) => ({ ccm: m[1], razao: texto(m[2]).replace(/^[\d.\-]+\s*-\s*/, "") }));
  return { lista, html };
}

/** Guias (a emitir e emitidas pendentes de pagamento) de um CCM no mês. */
export async function listarGuias(s: SessaoSp, c: Contribuinte, ano: number, mes: number, htmlBase?: string): Promise<GuiaSp[]> {
  const base = htmlBase ?? (await s.pedir("/contribuinte/guias.aspx")).corpo.toString("utf8");
  const r = await s.pedir("/contribuinte/guias.aspx", {
    ...ocultos(base),
    "ctl00$body$ddlInscricao": c.ccm, "ctl00$body$ddlExercicio": String(ano), "ctl00$body$ddlMes": String(mes),
    "ctl00$body$Guias": "rbPendentes", "ctl00$body$btConsulta": "CONSULTAR",
  });
  return lerGuias(r.corpo.toString("utf8"), c).filter((g) => g.competencia === `${ano}-${String(mes).padStart(2, "0")}`);
}

/** Emite a guia "a emitir" (Emitidas + Retidas marcadas). Devolve o número da guia. */
export async function emitirGuia(s: SessaoSp, g: GuiaSp): Promise<string> {
  if (g.situacao !== "a_emitir") throw new PrefeituraSpError("Guia já emitida.");
  const tela = await s.pedir(`/contribuinte/${g.link}`);
  const html = tela.corpo.toString("utf8");
  if (!/btGerarGuia/.test(html)) throw new PrefeituraSpError("A tela da guia não tem o botão de emitir (mudou ou a guia não está mais pendente).");
  const form: Record<string, string> = {
    ...ocultos(html),
    "ctl00$body$tbDataPagamento": valorDoInput(html, "ctl00$body$tbDataPagamento") ?? "",
    "ctl00$body$btGerarGuia": valorDoInput(html, "ctl00$body$btGerarGuia") ?? "IMPRIMIR GUIA",
  };
  if (/name="ctl00\$body\$ckEmitidas"/.test(html)) form["ctl00$body$ckEmitidas"] = "on";
  if (/name="ctl00\$body\$ckRetidas"/.test(html)) form["ctl00$body$ckRetidas"] = "on";
  const r = await s.pedir(tela.url, form);
  const n = /guiaprint\.aspx\?guia=(\d+)/i.exec(r.url)?.[1] ?? /guiaprint\.aspx\?guia=(\d+)/i.exec(r.corpo.toString("utf8"))?.[1];
  if (!n) {
    const erro = /class="labelError"[^>]*>([^<]+)</i.exec(r.corpo.toString("utf8"))?.[1];
    throw new PrefeituraSpError(`A Prefeitura não devolveu o número da guia${erro ? `: ${texto(erro)}` : "."}`);
  }
  return n.replace(/^0+/, "");
}

/** PDF oficial do DAMSP (botão "Exportar para .PDF"). */
export async function pdfDaGuia(s: SessaoSp, numero: string): Promise<Buffer> {
  const url = `/contribuinte/guiaprint.aspx?guia=${numero}`;
  const tela = await s.pedir(url);
  const html = tela.corpo.toString("utf8");
  if (!/btExportar/.test(html)) throw new PrefeituraSpError("A página de impressão da guia não abriu.");
  const r = await s.pedir(url, { ...ocultos(html), __EVENTTARGET: "ctl00$cphBase$btExportar", __EVENTARGUMENT: "" });
  if (r.corpo.subarray(0, 5).toString() !== "%PDF-") throw new PrefeituraSpError("A Prefeitura não devolveu o PDF da guia.");
  return r.corpo;
}
