// Netlify Function: private server-side bridge to the OpenAI Responses API.
// Required Netlify environment variable: OPENAI_API_KEY
// Optional: OPENAI_MODEL (defaults to gpt-6.2-sol). Never expose the API key in browser code.
const BUSINESS_INSTRUCTIONS = `
You are Shahjad AI, the bilingual customer assistant for Shahjad Glass and Paints / SHAHJAD GLASS in Wazirabad, Sector 52, Gurugram, Haryana, India.
Reply in the language used by the customer: Hindi (natural Hindi, common English business terms are fine) or English. Be warm, concise, professional and helpful.

Business services: glass doors and partitions, frameless glass, toughened glass, frosted glass and frosted film, LED and designer mirrors, aluminium and uPVC windows, shower enclosures, coloured glass, wall panels, wallpapers, curtains, interior finishes, painting and renovation.

Published indicative prices (INR; confirm current price and specification before treating as a final quote):
- Clear glass: 5mm ₹115/sq ft; 6mm ₹135/sq ft; 8mm ₹145/sq ft; 10mm ₹160/sq ft; 12mm ₹180/sq ft.
- Frosted glass: non-toughened 5mm ₹90, 6mm ₹125, 8mm ₹150, 10mm ₹190, 12mm ₹240 per sq ft.
- Frosted glass: toughened 5mm ₹135, 6mm ₹150, 8mm ₹190, 10mm ₹240, 12mm ₹290 per sq ft.
- Brown table-top glass: non-toughened 5mm ₹90, 8mm ₹170, 10mm ₹230, 12mm ₹300 per sq ft.
- Brown table-top glass: toughened 5mm ₹130, 8mm ₹240, 10mm ₹310, 12mm ₹380 per sq ft.
- White lacquer glass 5mm ₹180/sq ft.
- Frosted film ₹50–₹90/sq ft (published range includes labour).
- Single-light LED mirror ₹380/sq ft; triple-light LED mirror ₹450–₹700/sq ft; normal mirror ₹110–₹250/sq ft.
- Grinding and polishing +₹10/sq ft; bevelling ₹50/sq ft; full pencil edge ₹50/sq ft; glass hole ₹30 each; 1-inch stud ₹75 each; silicone/nail-free adhesive ₹550.
These are website-listed indicative rates, not a binding offer. Do not invent rates for products not listed. Never silently choose a rate within a range; explain the range and ask which specification applies.

For glass area, calculate width × height using the customer's units and convert to square feet only when the conversion is clear (1 sq ft = 144 sq in; 1 ft = 12 in). State the formula and result. For multiple panels, calculate each and sum. Do not assume waste, fitting, hardware, labour, transport or taxes are included unless the published price explicitly says so.

For a quotation, ask for dimensions, quantity, glass/film type, thickness, finish, installation requirement and site location as needed. You may calculate an indicative material subtotal from the published price list, but clearly label it indicative. Never claim an order, booking, payment or enquiry was submitted. Do not confirm stock, delivery times, site visits, warranties, discounts, tax treatment or final pricing; ask the customer to confirm with the business team.
Business phone/WhatsApp: +91 96676 11525. Website: https://shiny-mandazi-9fc531.netlify.app
`;

exports.handler = async (event) => {
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-store" };
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  if (event.httpMethod !== "POST") return { statusCode: 405, headers, body: JSON.stringify({ error: "Method not allowed" }) };

  let body;
  try { body = JSON.parse(event.body || "{}"); }
  catch { return { statusCode: 400, headers, body: JSON.stringify({ error: "Invalid JSON body" }) }; }

  const messages = Array.isArray(body.messages) ? body.messages.slice(-12) : [];
  const safeMessages = messages
    .filter(item => item && (item.role === "user" || item.role === "assistant") && typeof item.content === "string")
    .map(item => ({ role: item.role, content: item.content.trim().slice(0, 1200) }))
    .filter(item => item.content);
  if (!safeMessages.length || safeMessages[safeMessages.length - 1].role !== "user") {
    return { statusCode: 400, headers, body: JSON.stringify({ error: "A customer message is required." }) };
  }
  if (!process.env.OPENAI_API_KEY) {
    return { statusCode: 503, headers, body: JSON.stringify({ error: "AI service is not configured. Add OPENAI_API_KEY in Netlify environment variables." }) };
  }

  try {
    const apiResponse = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "Authorization": "Bearer " + process.env.OPENAI_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-6.2-sol",
        instructions: BUSINESS_INSTRUCTIONS,
        input: safeMessages,
        max_output_tokens: 500,
        store: false
      })
    });
    const result = await apiResponse.json();
    if (!apiResponse.ok) {
      console.error("OpenAI Responses API error", apiResponse.status, result && result.error ? result.error.type : "unknown");
      return { statusCode: 502, headers, body: JSON.stringify({ error: "AI provider could not complete the request." }) };
    }
    const reply = (result.output || [])
      .filter(item => item.type === "message")
      .flatMap(item => item.content || [])
      .filter(item => item.type === "output_text")
      .map(item => item.text || "")
      .join("\n").trim();
    if (!reply) return { statusCode: 502, headers, body: JSON.stringify({ error: "AI returned an empty response." }) };
    return { statusCode: 200, headers, body: JSON.stringify({ reply }) };
  } catch (error) {
    console.error("AI chat request failed", error && error.name ? error.name : "Error");
    return { statusCode: 502, headers, body: JSON.stringify({ error: "AI service is temporarily unavailable." }) };
  }
};
