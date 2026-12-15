// Robô do Núcleo · ISS SP (DAMSP). A Prefeitura de SP derruba conexões vindas
// da nuvem, então quem fala com ela é este PC. Sem navegador: HTTP puro.
//
// Laço: pede ao Núcleo o próximo trabalho (empresa + Senha Web, só em
// memória), entra na NFS-e da Prefeitura, lê as guias do mês, emite as
// pendentes conforme a regra, baixa o PDF e devolve tudo ao Núcleo, que
// guarda e envia ao Zen e ao Tareffa. Sem trabalho: pergunta de novo em 1 min.
//
// Ativação: botão "Ativar robô neste PC" na tela Fiscal › ISS SP grava o
// token em iss-sp.json (nesta pasta). Sem o arquivo, o módulo fica parado.

const https = require('https');
const tls = require('tls');
const fs = require('fs');
const path = require('path');

const CONFIG = path.join(__dirname, 'iss-sp.json');
const NFE = 'https://nfe.prefeitura.sp.gov.br';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

// O login da Prefeitura (pmspauth) não envia o certificado intermediário.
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
const agent = new https.Agent({ ca: [...tls.rootCertificates, SECTIGO_OV_R36], keepAlive: true, maxSockets: 4 });

const estado = { ativo: false, site: '', ultimaConsulta: null, ultimoTrabalho: null, trabalhando: null, erro: null, feitos: 0 };

function lerConfig() { try { return JSON.parse(fs.readFileSync(CONFIG, 'utf8')); } catch { return null; } }
function gravarConfig(c) { fs.writeFileSync(CONFIG, JSON.stringify(c)); }

// ------------------------------------------------------------------ sessão HTTP
class Sessao {
  constructor() { this.jar = new Map(); }
  cookies(url) { return [...this.jar.entries()].filter(([k]) => url.hostname.endsWith(k.split('|')[0])).map(([k, v]) => `${k.split('|')[1]}=${v}`).join('; '); }
  guardar(url, sc) {
    for (const c of [].concat(sc || [])) {
      const [kv] = c.split(';'); const i = kv.indexOf('='); if (i < 0) continue;
      const dom = ((/domain=\.?([^;]+)/i.exec(c) || [])[1] || url.hostname).trim();
      const k = `${dom}|${kv.slice(0, i).trim()}`;
      if (/expires=Thu, 01[- ]Jan[- ]1970/i.test(c) || /max-age=0/i.test(c)) this.jar.delete(k); else this.jar.set(k, kv.slice(i + 1));
    }
  }
  um(url, metodo, corpo) {
    return new Promise((resolve, reject) => {
      const headers = { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,application/pdf,*/*', 'Accept-Language': 'pt-BR' };
      const ck = this.cookies(url); if (ck) headers.Cookie = ck;
      if (corpo !== undefined) { headers['Content-Type'] = 'application/x-www-form-urlencoded'; headers['Content-Length'] = String(Buffer.byteLength(corpo)); }
      const req = https.request(url, { method: metodo, agent, headers, timeout: 40000 }, (res) => {
        const p = []; res.on('data', (d) => p.push(d));
        res.on('end', () => resolve({ status: res.statusCode || 0, url: url.href, headers: res.headers, corpo: Buffer.concat(p) }));
      });
      req.on('timeout', () => req.destroy(new Error('tempo esgotado')));
      req.on('error', (e) => reject(new Error(`Sem resposta da Prefeitura (${e.message}).`)));
      if (corpo !== undefined) req.write(corpo);
      req.end();
    });
  }
  async pedir(endereco, form) {
    let url = new URL(endereco, NFE), metodo = form ? 'POST' : 'GET';
    let corpo = form ? new URLSearchParams(form).toString() : undefined;
    for (let i = 0; i < 15; i++) {
      const r = await this.um(url, metodo, corpo);
      this.guardar(url, r.headers['set-cookie']);
      if (r.status >= 300 && r.status < 400 && typeof r.headers.location === 'string') { url = new URL(r.headers.location, url); metodo = 'GET'; corpo = undefined; continue; }
      return r;
    }
    throw new Error('Redirecionamentos demais na Prefeitura.');
  }
}

// ------------------------------------------------------------------ HTML
const desHtml = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)));
const texto = (h) => desHtml(h.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const attr = (tag, nome) => { const m = new RegExp(`\\b${nome}="([^"]*)"`, 'i').exec(tag); return m ? desHtml(m[1]) : undefined; };
function ocultos(html) {
  const out = {};
  for (const m of html.matchAll(/<input\b[^>]*>/gi)) {
    if ((attr(m[0], 'type') || '').toLowerCase() !== 'hidden') continue;
    const n = attr(m[0], 'name'); if (n) out[n] = attr(m[0], 'value') || '';
  }
  return out;
}
function valorDoInput(html, nome) { for (const m of html.matchAll(/<input\b[^>]*>/gi)) if (attr(m[0], 'name') === nome) return attr(m[0], 'value') || ''; }
const dataIso = (br) => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(br || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const numBR = (v) => Number(String(v || '').replace(/\./g, '').replace(',', '.')) || 0;
const MESES = { JAN: '01', FEV: '02', MAR: '03', ABR: '04', MAI: '05', JUN: '06', JUL: '07', AGO: '08', SET: '09', OUT: '10', NOV: '11', DEZ: '12' };

// ------------------------------------------------------------------ Prefeitura
async function entrar(usuario, senha) {
  const s = new Sessao();
  await s.pedir('/login.aspx');
  const tela = await s.pedir('/connect/login', { qs: '' });
  const html = tela.corpo.toString('utf8');
  if (!/pmspauth/.test(tela.url) || !/name="Password"/.test(html)) throw new Error('A tela de login da Prefeitura mudou (Senha Web não encontrada).');
  const form = (/<form\b[^>]*>[\s\S]*?name="Password"[\s\S]*?<\/form>/i.exec(html) || [html])[0];
  const acao = attr((/<form\b[^>]*>/i.exec(form) || [''])[0], 'action') || tela.url;
  const r = await s.pedir(new URL(acao, tela.url).href, { ...ocultos(form), Username: String(usuario).replace(/\D/g, ''), Password: senha });
  if (/pmspauth/.test(r.url)) {
    const h = r.corpo.toString('utf8');
    const msg = [...h.matchAll(/class="[^"]*(?:text-danger|validation-summary|alert)[^"]*"[^>]*>([\s\S]*?)<\/(?:div|span|li)>/gi)].map((m) => texto(m[1])).filter(Boolean)[0];
    throw new Error(msg ? `Senha Web recusada: ${msg}` : 'Senha Web recusada pela Prefeitura.');
  }
  return s;
}

function lerGuias(html, c) {
  const out = [];
  for (const tr of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const link = (/href="(guia\.aspx\?[^"]+)"/i.exec(tr[1]) || [])[1];
    if (!link) continue;
    const tds = [...tr[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => texto(m[1]));
    const inc = /([A-Z]{3})\s*\/\s*(\d{4})/.exec(tds[0] || '');
    if (!inc || !MESES[inc[1]]) continue;
    const href = desHtml(link);
    const numero = ((/[?&]guia=(\d+)/.exec(href) || [])[1] || '').replace(/^0+/, '');
    out.push({ ccm: c.ccm, razao: c.razao, competencia: `${inc[2]}-${MESES[inc[1]]}`, situacao: numero ? 'emitida' : 'a_emitir', numero,
      vencimento: dataIso(tds[1]), emissao: dataIso(tds[2]), valor: numBR(tds[3]), link: href });
  }
  return out;
}

async function contribuintes(s) {
  const r = await s.pedir('/contribuinte/guias.aspx');
  const html = r.corpo.toString('utf8');
  if (!/ddlInscricao/.test(html)) throw new Error('Não abriu Guias de Pagamento (sessão expirada ou sem acesso).');
  const sel = (/<select[^>]*ddlInscricao[^>]*>([\s\S]*?)<\/select>/i.exec(html) || [])[1] || '';
  const lista = [...sel.matchAll(/<option[^>]*value="(\d+)"[^>]*>([^<]*)</gi)].map((m) => ({ ccm: m[1], razao: texto(m[2]).replace(/^[\d.\-]+\s*-\s*/, '') }));
  return { lista, html };
}

async function listarGuias(s, c, ano, mes, base) {
  const r = await s.pedir('/contribuinte/guias.aspx', {
    ...ocultos(base), 'ctl00$body$ddlInscricao': c.ccm, 'ctl00$body$ddlExercicio': String(ano), 'ctl00$body$ddlMes': String(mes),
    'ctl00$body$Guias': 'rbPendentes', 'ctl00$body$btConsulta': 'CONSULTAR',
  });
  const comp = `${ano}-${String(mes).padStart(2, '0')}`;
  return lerGuias(r.corpo.toString('utf8'), c).filter((g) => g.competencia === comp);
}

async function emitirGuia(s, g) {
  const tela = await s.pedir(`/contribuinte/${g.link}`);
  const html = tela.corpo.toString('utf8');
  if (!/btGerarGuia/.test(html)) throw new Error('A tela da guia não tem o botão de emitir (mudou ou a guia não está mais pendente).');
  const form = { ...ocultos(html), 'ctl00$body$tbDataPagamento': valorDoInput(html, 'ctl00$body$tbDataPagamento') || '', 'ctl00$body$btGerarGuia': valorDoInput(html, 'ctl00$body$btGerarGuia') || 'IMPRIMIR GUIA' };
  if (/name="ctl00\$body\$ckEmitidas"/.test(html)) form['ctl00$body$ckEmitidas'] = 'on';
  if (/name="ctl00\$body\$ckRetidas"/.test(html)) form['ctl00$body$ckRetidas'] = 'on';
  const r = await s.pedir(tela.url, form);
  const n = (/guiaprint\.aspx\?guia=(\d+)/i.exec(r.url) || /guiaprint\.aspx\?guia=(\d+)/i.exec(r.corpo.toString('utf8')) || [])[1];
  if (!n) { const e = (/class="labelError"[^>]*>([^<]+)</i.exec(r.corpo.toString('utf8')) || [])[1]; throw new Error(`A Prefeitura não devolveu o número da guia${e ? `: ${texto(e)}` : '.'}`); }
  return n.replace(/^0+/, '');
}

async function pdfDaGuia(s, numero) {
  const url = `/contribuinte/guiaprint.aspx?guia=${numero}`;
  const tela = await s.pedir(url);
  const html = tela.corpo.toString('utf8');
  if (!/btExportar/.test(html)) throw new Error('A página de impressão da guia não abriu.');
  const r = await s.pedir(url, { ...ocultos(html), __EVENTTARGET: 'ctl00$cphBase$btExportar', __EVENTARGUMENT: '' });
  if (r.corpo.subarray(0, 5).toString() !== '%PDF-') throw new Error('A Prefeitura não devolveu o PDF da guia.');
  return r.corpo;
}

/** Um trabalho do Núcleo -> resultado para devolver. A senha fica só nesta função. */
async function executar(t) {
  const [ano, mes] = t.competencia.split('-').map(Number);
  const res = { codigoempresa: t.codigoempresa, competencia: t.competencia, ok: true, ccms: [], guias: [] };
  try {
    const s = await entrar(t.usuario, t.senha);
    const { lista, html } = await contribuintes(s);
    if (!lista.length) throw new Error('O login não tem nenhum contribuinte (CCM) em Guias de Pagamento.');
    for (const c of lista) {
      res.ccms.push(c.ccm);
      for (const g of await listarGuias(s, c, ano, mes, html)) {
        if (g.situacao === 'a_emitir') {
          const noPrazo = !g.vencimento || g.vencimento >= t.hoje;
          if (t.forcarEmissao || (t.emitirAuto && noPrazo)) {
            g.numero = await emitirGuia(s, g); g.situacao = 'emitida'; g.emissao = t.hoje; g.emitidaAgora = true;
          }
        }
        if (g.situacao === 'emitida' && !t.comPdf.includes(g.numero)) g.pdfBase64 = (await pdfDaGuia(s, g.numero)).toString('base64');
        res.guias.push(g);
      }
    }
  } catch (e) {
    res.ok = false; res.erro = String(e.message || e);
  }
  return res;
}

// ------------------------------------------------------------------ laço
async function nucleo(cfg, metodo, corpo) {
  const r = await fetch(`${cfg.site}/api/fiscal/iss-sp/agente`, {
    method: metodo, headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(90000),
  });
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Núcleo HTTP ${r.status}`);
  return j;
}

let rodando = false;
/** Sem trabalho: a cada 1 min em dias úteis das 7h às 20h (Brasília); fora disso, a cada 15 min (economiza CPU do Núcleo). */
function intervaloOcioso() {
  const agora = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  const dia = agora.getDay(), hora = agora.getHours();
  return dia >= 1 && dia <= 5 && hora >= 7 && hora < 20 ? 60000 : 15 * 60000;
}
async function ciclo() {
  const cfg = lerConfig();
  estado.ativo = !!cfg;
  if (!cfg || rodando) return agendar(60000);
  rodando = true;
  let proximo = intervaloOcioso();
  try {
    estado.site = cfg.site;
    estado.ultimaConsulta = new Date().toISOString();
    const t = await nucleo(cfg, 'GET');
    estado.erro = null;
    if (t) {
      estado.trabalhando = t.nome;
      const r = await executar(t);
      t.senha = null;
      await nucleo(cfg, 'POST', r);
      estado.ultimoTrabalho = { empresa: t.nome, ok: r.ok, erro: r.erro || null, guias: r.guias.length, em: new Date().toISOString() };
      estado.feitos++;
      proximo = 1500; // tem fila: segue logo (com um respiro para a Prefeitura)
    }
  } catch (e) {
    estado.erro = String(e.message || e);
  } finally {
    estado.trabalhando = null;
    rodando = false;
  }
  agendar(proximo);
}
let timer = null;
function agendar(ms) { clearTimeout(timer); timer = setTimeout(ciclo, ms); }

function iniciar() { agendar(5000); }
function configurar(token, site) {
  if (!/^[a-f0-9]{64}$/.test(String(token || ''))) throw new Error('token inválido');
  gravarConfig({ token, site: site || 'https://system-contabilidade.vercel.app' });
  estado.ativo = true;
  agendar(1000);
}
function status() { return { ...estado, ativo: !!lerConfig() }; }

module.exports = { iniciar, configurar, status, executar };
