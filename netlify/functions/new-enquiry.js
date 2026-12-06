// Netlify Function: forwards website enquiries to the owner's WhatsApp via Meta WhatsApp Cloud API.
// Configure these Netlify environment variables (never put secrets in frontend code):
// WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, OWNER_WHATSAPP_TO, WHATSAPP_GRAPH_API_VERSION
exports.handler = async (event) => {
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS"
  };
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (event.httpMethod !== "POST") return { statusCode: 405, headers, body: JSON.stringify({ error: "Method not allowed" }) };

  let data;
  try { data = JSON.parse(event.body || "{}"); }
  catch { return { statusCode: 400, headers, body: JSON.stringify({ error: "Invalid request" }) }; }

  const name = String(data.name || "").trim().slice(0, 80);
  const phone = String(data.phone || "").trim().slice(0, 20);
  const address = String(data.address || "").trim().slice(0, 500);
  const work = String(data.work || "").trim().slice(0, 1000);
  const language = data.language === "en-IN" ? "English" : "Hindi";
  if (!name || !phone || !address || !work) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: "Please provide name, mobile number, address and work required." }) };
  }

  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const recipient = String(process.env.OWNER_WHATSAPP_TO || "").replace(/\\D/g, "");
  const version = process.env.WHATSAPP_GRAPH_API_VERSION;
  if (!token || !phoneNumberId || !recipient || !version) {
    return { statusCode: 503, headers, body: JSON.stringify({ error: "WhatsApp Cloud API is not configured yet." }) };
  }

  const message = [
    "New Customer Enquiry - Shahjad Glass & Paints",
    "",
    "Name: " + name,
    "Mobile: " + phone,
    "Address: " + address,
    "Work required: " + work,
    "Language: " + language,
    "Received: " + new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
  ].join("\\n");

  try {
    const response = await fetch("https://graph.facebook.com/" + version + "/" + phoneNumberId + "/messages", {
      method: "POST",
      headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: recipient,
        type: "text",
        text: { preview_url: false, body: message }
      })
    });
    const result = await response.json();
    if (!response.ok) {
      console.error("WhatsApp API error", response.status, result);
      return { statusCode: 502, headers, body: JSON.stringify({ error: "WhatsApp could not accept the enquiry message." }) };
    }
    return { statusCode: 200, headers, body: JSON.stringify({ ok: true, messageId: result.messages?.[0]?.id || null }) };
  } catch (error) {
    console.error("WhatsApp forwarding failed", error);
    return { statusCode: 502, headers, body: JSON.stringify({ error: "WhatsApp forwarding failed." }) };
  }
};
