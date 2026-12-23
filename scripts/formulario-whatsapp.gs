// Recebe o formulário do site e me entrega o pedido, sem abrir nada para o cliente.
// Vai por e-mail e, se as três propriedades da Meta estiverem preenchidas, também pelo WhatsApp.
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
    return responder(entregar(pedido), "");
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

function responder(success, message) {
  return ContentService.createTextOutput(JSON.stringify({ success, message })).setMimeType(ContentService.MimeType.JSON);
}

// Rode esta função no editor para autorizar o script e mandar um pedido de exemplo.
function testar() {
  const p = lerPedido({ nome: "Teste do site", email: "teste@example.com", telefone: "(61) 98358-6190", servico: "Landing Pages", mensagem: "Pedido de teste.\nPode ignorar." });
  if (temWhatsApp()) {
    const falha = mandarWhatsApp(p);
    console.log(falha ? "WhatsApp NÃO FOI: " + falha : "WhatsApp: a Meta aceitou o envio. Confira se chegou.");
  }
  console.log(mandarCopia(p, "") ? "E-mail enviado. Confira a sua caixa de entrada." : "E-mail NÃO FOI: confira a propriedade EMAIL_COPIA.");
}
