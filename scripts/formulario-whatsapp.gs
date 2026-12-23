// Recebe o formulário do site e me entrega o pedido, sem abrir nada para o cliente.
// Vai por e-mail e, se as três propriedades da Meta estiverem preenchidas, também pelo WhatsApp.
// O cliente recebe uma confirmação automática, com o visual do site.
// Roda no Google Apps Script (script.google.com), não no site. Este arquivo é a cópia de referência.
//
// Nenhuma senha fica aqui. Elas vão em Configurações do projeto > Propriedades do script:
//   EMAIL_COPIA    e-mail que recebe os pedidos
//   META_TOKEN     opcional: token permanente do usuário do sistema, na Meta
//   META_NUMERO    opcional: identificação do número que envia (Phone number ID, só dígitos)
//   WHATSAPP_PARA  opcional: número que recebe os pedidos, só dígitos, com 55 e DDD
//
// Modelo de mensagem na Meta: nome "pedido_orcamento", idioma Português (BR), categoria Utilidade, com
// {{1}} nome, {{2}} serviço, {{3}} telefone, {{4}} e-mail, {{5}} empresa e {{6}} mensagem.

const MODELO = "pedido_orcamento";
const API = "https://graph.facebook.com/v25.0";
const LIMITE_POR_DIA = 40; // o endereço é público: segura o abuso sem travar um dia bom

function doPost(e) {
  try {
    const pedido = lerPedido(JSON.parse(e.postData.contents));
    if (!pedido) return responder(false, "pedido incompleto");
    if (!cabeNoDia()) return responder(false, "limite do dia");
    if (!entregar(pedido)) return responder(false, "não entregue");
    return responder(true, "", confirmar(pedido));
  } catch (erro) {
    console.error(String(erro)); // sem os dados do cliente no registro
    return responder(false, "erro interno");
  }
}

// O pedido conta como entregue se chegar por pelo menos um dos dois caminhos.
function entregar(pedido) {
  const usaWhatsApp = temWhatsApp();
  const falha = usaWhatsApp ? mandarWhatsApp(pedido) : "";
  if (falha) console.error("WhatsApp: " + falha);
  const copia = mandarCopia(pedido, falha);
  return copia || (usaWhatsApp && !falha);
}

function temWhatsApp() {
  const cfg = PropertiesService.getScriptProperties();
  return ["META_TOKEN", "META_NUMERO", "WHATSAPP_PARA"].every((nome) => cfg.getProperty(nome));
}

function mandarWhatsApp(p) {
  const cfg = PropertiesService.getScriptProperties();
  const campos = [p.nome, p.servico, p.telefone, p.email, p.empresa, umaLinha(p.mensagem, 600)];
  try {
    const r = UrlFetchApp.fetch(API + "/" + cfg.getProperty("META_NUMERO") + "/messages", {
      method: "post",
      contentType: "application/json",
      headers: { Authorization: "Bearer " + cfg.getProperty("META_TOKEN") },
      muteHttpExceptions: true,
      payload: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: cfg.getProperty("WHATSAPP_PARA"),
        type: "template",
        template: {
          name: MODELO,
          language: { code: "pt_BR" },
          components: [{ type: "body", parameters: campos.map((text) => ({ type: "text", text })) }],
        },
      }),
    });
    if (r.getResponseCode() === 200) return "";
    const erro = (JSON.parse(r.getContentText()) || {}).error || {};
    return "código " + (erro.code || r.getResponseCode()) + ": " + (erro.message || "sem detalhe");
  } catch (erro) {
    return String(erro);
  }
}

function mandarCopia(p, falha) {
  const para = PropertiesService.getScriptProperties().getProperty("EMAIL_COPIA");
  if (!para) return false;
  try {
    MailApp.sendEmail({
      to: para,
      replyTo: p.email,
      name: "Site Reload Estúdios",
      subject: (falha ? "[não chegou no WhatsApp] " : "") + "Pedido de orçamento: " + p.nome,
      body: [
        "Nome: " + p.nome, "Serviço: " + p.servico, "Telefone: " + p.telefone,
        "E-mail: " + p.email, "Empresa: " + p.empresa, "", p.mensagem,
        linkDoCliente(p) ? "\nResponder no WhatsApp: " + linkDoCliente(p) : "",
        falha ? "\n---\nO WhatsApp recusou o envio (" + falha + ")." : "",
      ].join("\n"),
    });
    return true;
  } catch (erro) {
    console.error("Cópia por e-mail: " + erro);
    return false;
  }
}

// Link que abre a conversa com o cliente, se ele deixou um telefone com DDD.
function linkDoCliente(p) {
  const n = p.telefone.replace(/\D/g, "").replace(/^0+/, "");
  const numero = /^55\d{10,11}$/.test(n) ? n : /^\d{10,11}$/.test(n) ? "55" + n : "";
  return numero && "https://wa.me/" + numero;
}

function lerPedido(d) {
  const p = {
    nome: umaLinha(d.nome, 80),
    email: umaLinha(d.email, 100),
    servico: umaLinha(d.servico, 60),
    telefone: umaLinha(d.telefone, 30) || "Não informado",
    empresa: umaLinha(d.empresa, 80) || "Não informada",
    mensagem: String(d.mensagem || "").trim().slice(0, 4000),
  };
  const completo = p.nome && p.servico && p.mensagem && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email);
  return completo ? p : null;
}

// O modelo do WhatsApp não aceita quebra de linha dentro de um campo.
function umaLinha(texto, max) {
  const limpo = String(texto || "").trim().replace(/\s*[\r\n]+\s*/g, " / ").replace(/\s+/g, " ");
  return limpo.length > max ? limpo.slice(0, max - 1) + "…" : limpo;
}

function cabeNoDia() {
  const trava = LockService.getScriptLock();
  trava.waitLock(5000);
  try {
    const cfg = PropertiesService.getScriptProperties();
    const hoje = Utilities.formatDate(new Date(), "America/Sao_Paulo", "yyyy-MM-dd");
    const [dia, total] = (cfg.getProperty("CONTAGEM") || "").split("|");
    const n = dia === hoje ? Number(total) + 1 : 1;
    if (n > LIMITE_POR_DIA) return false;
    cfg.setProperty("CONTAGEM", hoje + "|" + n);
    return true;
  } finally {
    trava.releaseLock();
  }
}

function responder(success, message, confirmacao) {
  return ContentService.createTextOutput(JSON.stringify({ success, message, confirmacao: !!confirmacao })).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- Confirmação para o cliente ---------- */

const SITE = "https://reloadestudios.com.br";
const ZAP = "https://wa.me/5561983586190?text=" + encodeURIComponent("Olá! Acabei de enviar um pedido de orçamento pelo site.");
const SERVICOS = ["Criação de Sites", "Landing Pages", "Identidade Visual", "Design para Social Media", "Google Meu Negócio", "Backup de E-mails corporativos"];
const PRAZO = "Vou ler com calma e responder em até 24h, de segunda a sexta, das 9h às 18h.";
const DICA = "Se quiser adiantar, responda este e-mail com referências de que você gosta, fotos ou a logomarca que já usa.";

// Se a confirmação falhar, o pedido continua valendo: ele já chegou para mim.
function confirmar(p) {
  try {
    if (MailApp.getRemainingDailyQuota() < 20) return false; // a cota do dia é primeiro dos pedidos
    // Uma por endereço a cada 6 horas: ninguém usa o formulário para encher a caixa de outra pessoa.
    const cache = CacheService.getScriptCache();
    const chave = "confirmacao:" + p.email.toLowerCase();
    if (cache.get(chave)) return false;
    enviarConfirmacao(p);
    cache.put(chave, "1", 21600);
    return true;
  } catch (erro) {
    console.error("Confirmação: " + erro);
    return false;
  }
}

function enviarConfirmacao(p) {
  const nome = primeiroNome(p.nome);
  const servico = SERVICOS.includes(p.servico) ? p.servico : "";
  const quando = Utilities.formatDate(new Date(), "America/Sao_Paulo", "dd/MM/yyyy 'às' HH'h'mm");
  MailApp.sendEmail({
    to: p.email,
    name: "Reload Estúdios",
    subject: "Recebi o seu pedido de orçamento",
    body: [
      "Recebi o seu pedido" + (nome ? ", " + nome : "") + ".", "", PRAZO, "",
      (servico ? "Serviço: " + servico + "\n" : "") + "Enviado em: " + quando, "", DICA, "",
      "Falar no WhatsApp: " + ZAP, "", "Esdras Tomé", "Reload Estúdios", SITE, "",
      "Você recebeu este e-mail porque pediu um orçamento no site. Se não foi você, pode ignorar.",
    ].join("\n"),
    htmlBody: htmlConfirmacao(nome, servico, quando),
  });
}

// Só o primeiro nome, e só se parecer um nome. O texto que a pessoa digita não volta no e-mail:
// assim ninguém usa a confirmação para mandar propaganda ou link a terceiros.
function primeiroNome(texto) {
  const nome = texto.split(" ")[0];
  if (!/^[A-Za-zÀ-ÖØ-öø-ÿ'’-]{2,20}$/.test(nome)) return "";
  const todoIgual = nome === nome.toUpperCase() || nome === nome.toLowerCase();
  return todoIgual ? nome.charAt(0).toUpperCase() + nome.slice(1).toLowerCase() : nome;
}

// Tabelas e estilo em cada elemento: é o que Gmail e Outlook entendem.
function htmlConfirmacao(nome, servico, quando) {
  const letra = "font-family:Sora,'Segoe UI',Helvetica,Arial,sans-serif;";
  const mono = "font-family:'DM Mono',Consolas,'Courier New',monospace;";
  const linha = (rotulo, valor) =>
    '<tr><td style="' + mono + 'padding:16px 12px 16px 0;border-top:1px solid #2e2e2e;font-size:13px;line-height:20px;color:#9a9a9a;" width="120">' + rotulo + "</td>" +
    '<td style="' + letra + 'padding:16px 0;border-top:1px solid #2e2e2e;font-size:15px;line-height:20px;color:#f4f4f4;">' + valor + "</td></tr>";
  const link = (href, texto) => '<a href="' + href + '" style="color:#9a9a9a;text-decoration:underline;">' + texto + "</a>";
  return `<!DOCTYPE html>
<html lang="pt-BR"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark">
<title>Recebi o seu pedido de orçamento</title>
<style>
@import url("https://fonts.googleapis.com/css2?family=DM+Mono&family=Sora:wght@300;400;600&display=swap");
:root { color-scheme: dark; }
@media (max-width: 619px) {
  .margem { padding-left: 24px !important; padding-right: 24px !important; }
  .titulo { font-size: 30px !important; line-height: 36px !important; }
  .botao { width: 100% !important; }
  .botao a { display: block !important; text-align: center !important; }
}
</style></head>
<body style="margin:0;padding:0;background:#0c0c0c;">
<div style="display:none;max-height:0;overflow:hidden;color:#0c0c0c;">Respondo em até 24h, de segunda a sexta, das 9h às 18h.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0c0c0c" style="background:#0c0c0c;"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
<tr><td><a href="${SITE}" style="text-decoration:none;"><img src="${SITE}/assets/email-topo.jpg" width="600" alt="Reload Estúdios" style="${letra}display:block;width:100%;height:auto;border:0;font-size:24px;line-height:80px;font-weight:600;color:#f4f4f4;text-align:center;"></a></td></tr>
<tr><td class="margem" style="padding:16px 40px 0;">
<h1 class="titulo" style="${letra}margin:0;font-size:36px;line-height:44px;font-weight:300;letter-spacing:-0.5px;color:#f4f4f4;">Recebi o seu pedido${nome ? ', <strong style="font-weight:600;">' + nome + ".</strong>" : "."}</h1>
<p style="${letra}margin:20px 0 32px;font-size:16px;line-height:26px;color:#c9c9c9;">${PRAZO}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-bottom:1px solid #2e2e2e;">
${servico ? linha("Serviço", servico) : ""}${linha("Enviado em", quando)}
</table>
<p style="${letra}margin:32px 0;font-size:16px;line-height:26px;color:#c9c9c9;">${DICA}</p>
<table role="presentation" class="botao" cellpadding="0" cellspacing="0" border="0"><tr><td class="botao" bgcolor="#ff2e00" style="border-radius:8px;background:#ff2e00;">
<a href="${ZAP}" style="${letra}display:inline-block;padding:16px 28px;font-size:16px;line-height:20px;font-weight:600;color:#f4f4f4;text-decoration:none;">Falar no WhatsApp</a>
</td></tr></table>
<p style="${letra}margin:40px 0 0;font-size:16px;line-height:24px;color:#f4f4f4;">Esdras Tomé<br><span style="font-size:14px;color:#9a9a9a;">Reload Estúdios, Brasília (DF)</span></p>
</td></tr>
<tr><td class="margem" style="padding:40px 40px 48px;">
<p style="${letra}margin:0;padding-top:24px;border-top:1px solid #2e2e2e;font-size:13px;line-height:21px;color:#9a9a9a;">
${link(SITE, "reloadestudios.com.br")} &nbsp;&nbsp; ${link("https://instagram.com/reloadestudio", "Instagram")} &nbsp;&nbsp; ${link(SITE + "/politica-de-privacidade/", "Privacidade")}<br><br>
Você recebeu este e-mail porque pediu um orçamento no site. Se não foi você, pode ignorar.</p>
</td></tr>
</table></td></tr></table>
</body></html>`;
}

// Rode esta função no editor para autorizar o script. Ela manda para EMAIL_COPIA um pedido de exemplo
// e a confirmação que o cliente recebe.
function testar() {
  const meu = PropertiesService.getScriptProperties().getProperty("EMAIL_COPIA");
  if (!meu) return console.log("Falta a propriedade EMAIL_COPIA.");
  const p = lerPedido({ nome: "Ana Teste", email: meu, telefone: "(61) 98358-6190", servico: "Landing Pages", mensagem: "Pedido de teste.\nPode ignorar." });
  if (temWhatsApp()) {
    const falha = mandarWhatsApp(p);
    console.log(falha ? "WhatsApp NÃO FOI: " + falha : "WhatsApp: a Meta aceitou o envio. Confira se chegou.");
  }
  console.log(mandarCopia(p, "") ? "Pedido enviado para o seu e-mail." : "O pedido NÃO FOI para o seu e-mail.");
  enviarConfirmacao(p);
  console.log("Confirmação do cliente enviada para o seu e-mail.");
}
