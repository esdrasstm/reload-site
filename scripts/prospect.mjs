/**
 * Prospecção da Reload: encontra no Google Maps (Places API, Text Search)
 * negócios locais estabelecidos que ainda não têm site próprio e gera uma
 * planilha priorizada, com a primeira mensagem de WhatsApp pronta para abrir
 * e enviar à mão.
 *
 * Só entram negócios que fazem sentido para um site ou landing page:
 *   - segmentos em que o cliente pesquisa antes de contratar (saúde,
 *     advocacia, reformas, eventos…);
 *   - sem site, ou com o perfil apontando só para Instagram, Facebook,
 *     Linktree, WhatsApp ou um site gratuito/provisório;
 *   - com avaliações suficientes para mostrar que o negócio existe e roda.
 *
 * Uso:
 *   node scripts/prospect.mjs --regiao df-centro [--segmento odonto,advocacia]
 *                             [--area "Guará"] [--paginas 2] [--simular]
 *   node scripts/prospect.mjs --atualizar prospeccao/leads-<data>.csv
 *     reescreve as mensagens com os textos atuais, mantendo status e notas.
 *
 * Saída: prospeccao/leads-<data>.csv (Excel, ";"). Ficam de fora os lugares
 * em prospeccao/exportados.txt (preenchido a cada execução), cada linha de
 * prospeccao/nao-contatar.txt (place id ou telefone) e quem já está na
 * prospecção do Agendio, para a mesma pessoa não receber duas abordagens.
 * Buscas concluídas vão para prospeccao/buscas-feitas.txt: uma execução
 * interrompida pela cota continua de onde parou.
 * A pasta e o .env.local (GOOGLE_PLACES_API_KEY) ficam fora do git.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

const OUT_DIR = "prospeccao";
const SUPPRESSION_FILE = join(OUT_DIR, "nao-contatar.txt");
const EXPORTED_FILE = join(OUT_DIR, "exportados.txt");
const DONE_FILE = join(OUT_DIR, "buscas-feitas.txt");
const AGENDIO_EXPORTED = "../agenda-estetica/prospeccao/exportados.txt";

const SITE = "https://reloadestudios.com.br";
const OFERTAS = {
  site: { nome: "site", artigo: "um site", url: `${SITE}/criacao-de-sites/` },
  landing: { nome: "landing page", artigo: "uma landing page", url: `${SITE}/landing-page/` },
};

// busca: como o cliente procura no Google (entra na mensagem).
// minAvaliacoes: abaixo disso o negócio ainda é pequeno demais para investir.
const SEGMENTOS = [
  { id: "odonto", rotulo: "Odontologia", queries: ["clínica odontológica", "dentista"], oferta: "site", busca: "dentista", ticket: true },
  { id: "fisio", rotulo: "Fisioterapia", queries: ["clínica de fisioterapia"], oferta: "site", busca: "fisioterapia", ticket: true },
  { id: "nutri", rotulo: "Nutrição", queries: ["nutricionista"], oferta: "landing", busca: "nutricionista" },
  { id: "psico", rotulo: "Psicologia", queries: ["clínica de psicologia"], oferta: "landing", busca: "psicólogo" },
  { id: "vet", rotulo: "Veterinária", queries: ["clínica veterinária"], oferta: "site", busca: "clínica veterinária", ticket: true },
  { id: "advocacia", rotulo: "Advocacia", queries: ["escritório de advocacia"], oferta: "site", busca: "advogado", ticket: true },
  { id: "contabil", rotulo: "Contabilidade", queries: ["escritório de contabilidade"], oferta: "site", busca: "contador", ticket: true },
  { id: "arquitetura", rotulo: "Arquitetura e interiores", queries: ["escritório de arquitetura", "design de interiores"], oferta: "site", busca: "arquiteto", ticket: true },
  { id: "planejados", rotulo: "Móveis planejados", queries: ["móveis planejados"], oferta: "landing", busca: "móveis planejados", ticket: true },
  { id: "reformas", rotulo: "Reformas", queries: ["empresa de reformas"], oferta: "landing", busca: "empresa de reforma", ticket: true },
  { id: "solar", rotulo: "Energia solar", queries: ["energia solar"], oferta: "landing", busca: "energia solar", ticket: true },
  { id: "vidracaria", rotulo: "Vidraçaria", queries: ["vidraçaria"], oferta: "landing", busca: "vidraçaria" },
  { id: "dedetizacao", rotulo: "Dedetização", queries: ["dedetizadora"], oferta: "landing", busca: "dedetização" },
  { id: "eventos", rotulo: "Eventos", queries: ["buffet infantil", "espaço para eventos"], oferta: "landing", busca: "espaço para festa", ticket: true, nomeTem: /buffet|espa[çc]o|festa|evento|casamento|recep[çc]|ch[áa]cara|sal[ãa]o|mans[ãa]o|toca/i },
  { id: "foto", rotulo: "Fotografia", queries: ["fotógrafo"], oferta: "landing", busca: "fotógrafo" },
  { id: "pilates", rotulo: "Pilates", queries: ["estúdio de pilates"], oferta: "landing", busca: "pilates" },
  { id: "idiomas", rotulo: "Idiomas", queries: ["escola de idiomas"], oferta: "landing", busca: "curso de inglês" },
];

// prep: preposição usada na mensagem ("dentista na Asa Sul").
const area = (nome, prep) => ({ nome, prep, cidade: `${nome}, Brasília - DF` });
const REGIOES = {
  "df-centro": [
    area("Asa Sul", "na"), area("Asa Norte", "na"), area("Sudoeste", "no"),
    area("Lago Sul", "no"), area("Lago Norte", "no"), area("Águas Claras", "em"),
    area("Taguatinga", "em"), area("Guará", "no"),
  ],
  "df-satelites": [
    area("Vicente Pires", "em"), area("Ceilândia", "em"), area("Samambaia", "em"),
    area("Gama", "no"), area("Sobradinho", "em"), area("Planaltina", "em"),
    area("Riacho Fundo", "no"), area("Recanto das Emas", "no"),
    area("Santa Maria", "em"), area("Núcleo Bandeirante", "no"),
    area("Jardim Botânico", "no"), area("Park Way", "no"),
  ],
};

// Links que não são um site próprio: o negócio ainda precisa de um.
const SEM_SITE_PROPRIO = [
  ["instagram.com", "só Instagram"],
  ["facebook.com", "só Facebook"],
  ["fb.com", "só Facebook"],
  ["linktr.ee", "só Linktree"],
  ["linkin.bio", "só link da bio"],
  ["bio.link", "só link da bio"],
  ["beacons.ai", "só link da bio"],
  ["taplink", "só link da bio"],
  ["wa.me", "só WhatsApp"],
  ["whatsapp.com", "só WhatsApp"],
  ["business.site", "site do Google desativado"],
  ["negocio.site", "site do Google desativado"],
  ["sites.google.com", "site gratuito"],
  ["wixsite.com", "site gratuito"],
  ["webnode", "site gratuito"],
  ["godaddysites.com", "site gratuito"],
  ["ueniweb.com", "site gratuito"],
  ["blogspot.", "site gratuito"],
  ["wordpress.com", "site gratuito"],
  ["doctoralia.com", "só perfil no Doctoralia"],
  ["jusbrasil.com", "só perfil no Jusbrasil"],
];

/** null quando o link é um site próprio (o negócio fica de fora). */
function situacaoDoSite(website) {
  if (!website) return "sem site";
  const url = website.toLowerCase();
  return SEM_SITE_PROPRIO.find(([dominio]) => url.includes(dominio))?.[1] ?? null;
}

function normalizePhone(input) {
  let d = String(input).replace(/\D/g, "");
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  if (!/^[1-9][1-9](9\d{8}|[2-5]\d{7})$/.test(d)) return null;
  return `+55${d}`;
}
const formatPhone = (e164) => {
  const m = e164 && /^\+55(\d{2})(\d{4,5})(\d{4})$/.exec(e164);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : e164 ?? "";
};
const isMobile = (e164) => !!e164 && /^\+55\d{2}9\d{8}$/.test(e164);

/**
 * Pontos: quanto maior, melhor o primeiro contato. O alvo é o negócio que já
 * roda bem (dezenas de avaliações, nota boa), atende no celular e não tem
 * site nenhum, num segmento em que o cliente pesquisa antes de contratar.
 */
function pontuar(lead, segmento) {
  let p = 0;
  if (lead.avaliacoes >= 30 && lead.avaliacoes <= 400) p += 3;
  else if (lead.avaliacoes > 400) p += 2;
  else p += 1;
  if ((lead.nota ?? 0) >= 4.6) p += 1;
  if (lead.celular) p += 2;
  if (lead.situacao === "sem site" || lead.situacao.includes("desativado")) p += 1;
  if (segmento.ticket) p += 1;
  return p;
}
const prioridade = (p) => (p >= 7 ? "A" : p >= 5 ? "B" : "C");

// Resultados que a busca traz mas não são o segmento (o "buffet" que é
// restaurante self-service, por exemplo).
const FORA_DO_ALVO = /restaurante|self.?service|lanchonete|pizzaria|churrascaria|hamburgueria|padaria|bar/i;
const TIPOS_FORA = /restaurant|food|cafe|bar|bakery|meal/;

/** "Toro Advocacia| Escritório de Advocacia" → "Toro Advocacia". */
function nomeCurto(nome) {
  return nome.split(/\s*[|:–—]\s*|\s+-\s+/)[0].trim() || nome;
}

const MIN_AVALIACOES = 12;
const MIN_NOTA = 4.2;

function toLead(place, segmento, area) {
  if (place.businessStatus && place.businessStatus !== "OPERATIONAL") return null;
  const nome = place.displayName?.text?.trim();
  if (!nome) return null;
  if (FORA_DO_ALVO.test(nome) || TIPOS_FORA.test(place.primaryType ?? "")) return null;
  if (segmento.nomeTem && !segmento.nomeTem.test(nome)) return null;
  const situacao = situacaoDoSite(place.websiteUri ?? null);
  if (!situacao) return null;
  const avaliacoes = place.userRatingCount ?? 0;
  const nota = place.rating ?? null;
  if (avaliacoes < MIN_AVALIACOES || (nota ?? 0) < MIN_NOTA) return null;
  const raw = place.internationalPhoneNumber ?? place.nationalPhoneNumber;
  const telefone = raw ? normalizePhone(raw) : null;
  if (!telefone) return null;
  const lead = {
    placeId: place.id,
    nome,
    segmento,
    area,
    endereco: place.formattedAddress ?? "",
    telefone,
    celular: isMobile(telefone),
    link: place.websiteUri ?? "",
    situacao,
    nota,
    avaliacoes,
    mapsUrl: place.googleMapsUri ?? "",
  };
  lead.pontos = pontuar(lead, segmento);
  lead.prioridade = prioridade(lead.pontos);
  return lead;
}

// ---- Mensagens (sem preço, prazo ou resultado prometido) -------------------

const notaBR = (n) => n.toFixed(1).replace(".", ",");

function observacaoDoSite(lead) {
  if (lead.situacao === "sem site") return "Reparei que no perfil de vocês no Google não aparece um site";
  if (lead.situacao.startsWith("só"))
    return `Reparei que o link do perfil leva ${lead.situacao.replace(/^só /, "só para o ")}, sem um site de vocês`;
  if (lead.situacao.includes("desativado"))
    return "Reparei que o link do site no perfil é do Google Sites para empresas, que o Google desativou, então quem clica não encontra nada";
  return "Reparei que o link do perfil leva para um site gratuito, sem domínio próprio";
}

function mensagem1(lead) {
  const o = OFERTAS[lead.segmento.oferta];
  return [
    `Oi, tudo bem? Aqui é o Esdras, da Reload Estúdios 🙂 Vi o perfil de vocês no Google (${lead.avaliacoes} avaliações e nota ${notaBR(lead.nota)}, parabéns pelo trabalho!).`,
    "",
    `${observacaoDoSite(lead)}. Muita gente pesquisa "${lead.segmento.busca} ${lead.area.prep} ${lead.area.nome}" antes de chamar, e um site com os serviços, fotos, avaliações e o botão do WhatsApp ajuda quem chega pela busca a confiar e entrar em contato.`,
    "",
    `A Reload cria ${o.artigo === "um site" ? "sites" : "landing pages"} para negócios aqui de Brasília. Dá uma olhada em alguns trabalhos: ${o.url}`,
    "",
    `Posso te mostrar uma ideia de como ficaria ${o.artigo} de vocês? Se não fizer sentido agora, é só me falar que eu não te chamo mais.`,
  ].join("\n");
}

function lembreteDia3(lead) {
  const o = OFERTAS[lead.segmento.oferta];
  return `Oi! Passando só para saber se você viu minha mensagem sobre ${o.artigo} de vocês. Se quiser, te mando um esboço rápido para você ver se faz sentido, sem compromisso.`;
}

function ultimaDia7(lead) {
  return `Oi, última mensagem, prometo 🙂 Se em algum momento pensar em ter um site, é só me chamar aqui. Sucesso por aí!`;
}

const waLink = (phone, text) => `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;

// ---- Planilha -----------------------------------------------------------------

function csvCell(v) {
  const t = v === null || v === undefined ? "" : String(v);
  return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

const COLUNAS = [
  ["prioridade", (l) => l.prioridade],
  ["pontos", (l) => l.pontos],
  ["nome", (l) => l.nome],
  ["segmento", (l) => l.segmento.rotulo],
  ["oferta", (l) => OFERTAS[l.segmento.oferta].nome],
  ["situacao_do_site", (l) => l.situacao],
  ["link_atual", (l) => l.link],
  ["bairro", (l) => l.area.nome],
  ["whatsapp", (l) => formatPhone(l.telefone)],
  ["celular", (l) => (l.celular ? "sim" : "não")],
  ["nota", (l) => (l.nota === null ? "" : notaBR(l.nota))],
  ["avaliacoes", (l) => l.avaliacoes],
  ["endereco", (l) => l.endereco],
  ["google_maps", (l) => l.mapsUrl],
  ["abrir_whatsapp", (l) => (l.celular ? waLink(l.telefone, mensagem1(l)) : "")],
  ["status", () => ""],
  ["data_contato", () => ""],
  ["observacoes", () => ""],
  ["mensagem_1", (l) => mensagem1(l)],
  ["lembrete_dia_3", (l) => lembreteDia3(l)],
  ["ultima_dia_7", (l) => ultimaDia7(l)],
  ["place_id", (l) => l.placeId],
];

// ---- Execução -------------------------------------------------------------

function loadEnv() {
  if (!existsSync(".env.local")) return;
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

function readLines(file) {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
}

function loadSkipList() {
  const skip = new Set();
  for (const file of [SUPPRESSION_FILE, EXPORTED_FILE, AGENDIO_EXPORTED]) {
    for (const v of readLines(file)) skip.add(normalizePhone(v) ?? v);
  }
  return skip;
}

const FIELDS = [
  "places.id", "places.displayName", "places.formattedAddress",
  "places.nationalPhoneNumber", "places.internationalPhoneNumber",
  "places.websiteUri", "places.rating", "places.userRatingCount",
  "places.googleMapsUri", "places.businessStatus", "places.primaryType", "nextPageToken",
].join(",");

async function searchText(apiKey, textQuery, pageToken) {
  const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": FIELDS },
    body: JSON.stringify({ textQuery, languageCode: "pt-BR", regionCode: "BR", pageSize: 20, ...(pageToken ? { pageToken } : {}) }),
  });
  if (!res.ok) throw new Error(`Places API ${res.status}: ${await res.text()}`);
  return res.json();
}

const ORDEM = { A: 0, B: 1, C: 2 };

/** Lê a nossa própria planilha (";", células entre aspas podem ter quebra de linha). */
function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ";") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows.filter((r) => r.length > 1);
}

/**
 * --atualizar <planilha>: reescreve as mensagens com os textos atuais e tira
 * as linhas que hoje ficariam de fora do alvo, mantendo status e observações.
 */
function atualizar(file) {
  const [header, ...rows] = parseCsv(readFileSync(file, "utf8").replace(/^﻿/, ""));
  const col = (row, nome) => row[header.indexOf(nome)] ?? "";
  const areas = Object.values(REGIOES).flat();
  const mantidas = [];
  let removidas = 0;
  for (const row of rows) {
    const segmento = SEGMENTOS.find((s) => s.rotulo === col(row, "segmento"));
    const fora = FORA_DO_ALVO.test(col(row, "nome")) || (segmento.nomeTem && !segmento.nomeTem.test(col(row, "nome")));
    if (fora && !col(row, "status")) { removidas++; continue; }
    const a = areas.find((x) => x.nome === col(row, "bairro")) ?? area(col(row, "bairro"), "em");
    const telefone = normalizePhone(col(row, "whatsapp"));
    const lead = {
      nome: col(row, "nome"), segmento, area: a, telefone,
      celular: col(row, "celular") === "sim", situacao: col(row, "situacao_do_site"),
      nota: Number(col(row, "nota").replace(",", ".")), avaliacoes: Number(col(row, "avaliacoes")),
    };
    for (const [nome, get] of COLUNAS) {
      if (["oferta", "abrir_whatsapp", "mensagem_1", "lembrete_dia_3", "ultima_dia_7"].includes(nome))
        row[header.indexOf(nome)] = String(get(lead) ?? "");
    }
    mantidas.push(row);
  }
  const linhas = [header, ...mantidas].map((r) => r.map(csvCell).join(";"));
  writeFileSync(file, `﻿${linhas.join("\r\n")}\r\n`, "utf8");
  console.log(`${mantidas.length} linhas atualizadas, ${removidas} fora do alvo removidas: ${file}`);
}

async function main() {
  const { values } = parseArgs({
    options: {
      regiao: { type: "string" },
      area: { type: "string", multiple: true },
      segmento: { type: "string" },
      paginas: { type: "string", default: "2" },
      simular: { type: "boolean", default: false },
      atualizar: { type: "string" },
    },
  });
  if (values.atualizar) return atualizar(values.atualizar);

  const areas = [];
  for (const id of values.regiao?.split(",").map((s) => s.trim()) ?? []) {
    if (!REGIOES[id]) throw new Error(`Região "${id}" não existe. Regiões: ${Object.keys(REGIOES).join(", ")}`);
    areas.push(...REGIOES[id]);
  }
  for (const nome of values.area ?? []) {
    const conhecida = Object.values(REGIOES).flat().find((a) => a.nome === nome);
    areas.push(conhecida ?? area(nome, "em"));
  }
  if (areas.length === 0) throw new Error(`Informe --regiao (${Object.keys(REGIOES).join(", ")}) ou --area "Guará"`);

  const wanted = values.segmento?.split(",").map((s) => s.trim());
  const segmentos = SEGMENTOS.filter((s) => !wanted || wanted.includes(s.id));
  if (segmentos.length === 0) throw new Error(`Segmentos: ${SEGMENTOS.map((s) => s.id).join(", ")}`);
  const paginas = Math.min(3, Math.max(1, Number(values.paginas) || 2));

  const buscas = [];
  for (const a of areas)
    for (const s of segmentos)
      for (const q of s.queries) buscas.push({ segmento: s, area: a, query: `${q} em ${a.cidade}` });

  if (values.simular) {
    for (const b of buscas) console.log(`- ${b.query}`);
    console.log(`\n${buscas.length} buscas × até ${paginas} páginas = no máximo ${buscas.length * paginas} requisições.`);
    return;
  }

  loadEnv();
  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) throw new Error("Configure GOOGLE_PLACES_API_KEY em .env.local");

  mkdirSync(OUT_DIR, { recursive: true });
  const skip = loadSkipList();
  const feitas = new Set(readLines(DONE_FILE));
  const pendentes = buscas.filter((b) => !feitas.has(b.query));
  if (pendentes.length < buscas.length) console.log(`${buscas.length - pendentes.length} buscas já feitas; faltam ${pendentes.length}.`);

  const leads = new Map();
  const vistos = new Set();
  const phones = new Set();
  let requests = 0, total = 0, comSite = 0, pulados = 0, stopped = null;

  try {
    for (const b of pendentes) {
      let token;
      let achados = 0;
      for (let page = 0; page < paginas; page++) {
        const res = await searchText(apiKey, b.query, token);
        requests++;
        for (const place of res.places ?? []) {
          if (vistos.has(place.id)) continue;
          vistos.add(place.id);
          total++;
          if (!situacaoDoSite(place.websiteUri ?? null)) { comSite++; continue; }
          const lead = toLead(place, b.segmento, b.area);
          if (!lead) continue;
          if (skip.has(lead.placeId) || skip.has(lead.telefone)) { pulados++; continue; }
          if (phones.has(lead.telefone)) continue;
          phones.add(lead.telefone);
          leads.set(place.id, lead);
          achados++;
        }
        token = res.nextPageToken;
        if (!token) break;
      }
      appendFileSync(DONE_FILE, `${b.query}\n`);
      console.log(`${b.query}: ${achados} sem site próprio`);
    }
  } catch (err) {
    stopped = err instanceof Error ? err.message : String(err);
  }

  if (stopped) {
    console.error(stopped.includes("RESOURCE_EXHAUSTED")
      ? "\nA cota da Places API acabou. Rode o mesmo comando depois: ele continua de onde parou."
      : `\nBusca interrompida: ${stopped}`);
  }
  if (leads.size === 0) {
    console.log("Nenhum negócio novo; nenhuma planilha gerada.");
    if (stopped) process.exitCode = 1;
    return;
  }

  const ordenados = [...leads.values()].sort(
    (a, b) => ORDEM[a.prioridade] - ORDEM[b.prioridade] || b.pontos - a.pontos || b.avaliacoes - a.avaliacoes,
  );
  const stamp = new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-");
  const file = join(OUT_DIR, `leads-${stamp}.csv`);
  const linhas = [COLUNAS.map(([n]) => n).join(";"), ...ordenados.map((l) => COLUNAS.map(([, g]) => csvCell(g(l))).join(";"))];
  writeFileSync(file, `﻿${linhas.join("\r\n")}\r\n`, "utf8");
  appendFileSync(EXPORTED_FILE, ordenados.map((l) => `${l.placeId}\n${l.telefone}\n`).join(""));

  const n = (p) => ordenados.filter((l) => l.prioridade === p).length;
  console.log(`\n${total} negócios vistos; ${comSite} já têm site próprio.`);
  console.log(`${ordenados.length} leads novos (A: ${n("A")}, B: ${n("B")}, C: ${n("C")}); ${pulados} já contatados ou na lista do Agendio.`);
  console.log(`${requests} requisições à Places API.`);
  console.log(`Planilha: ${file}`);
  if (stopped) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
