// Cloudflare Worker: loreal-beauty-advisor
// MAKE SURE you added OPENAI_API_KEY as a secret in your Worker
// (Workers Dashboard > Settings > Variables and Secrets)

export default {
  async fetch(request, env) {
    // --- CORS headers so GitHub Pages / localhost can call this Worker ---
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Content-Type": "application/json",
    };

    // --- Handle preflight CORS ---
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    // --- Only allow POST for real work ---
    if (request.method !== "POST") {
      return new Response(JSON.stringify({ error: "POST only." }), {
        status: 405,
        headers: corsHeaders,
      });
    }

    // --- Parse request body from browser ---
    let body;
    try {
      body = await request.json();
    } catch (err) {
      return new Response(
        JSON.stringify({ error: "Invalid JSON in request." }),
        { status: 400, headers: corsHeaders }
      );
    }

    const { messages } = body;

    if (!messages || !Array.isArray(messages)) {
      return new Response(
        JSON.stringify({ error: "Missing messages array." }),
        { status: 400, headers: corsHeaders }
      );
    }

    // --- Call OpenAI chat completions ---
    // model: We'll use gpt-4o-mini (cheaper/faster) or gpt-4o if you want full quality.
    // Note: we send conversation history INCLUDING the system prompt.
    const openAIRequestBody = {
      model: "gpt-4o-mini",
      messages: messages,
      max_completion_tokens: 300,
    };

    let openAIResponse;
    try {
      openAIResponse = await fetch(
        "https://api.openai.com/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${env.OPENAI_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(openAIRequestBody),
        }
      );
    } catch (err) {
      // fetch to OpenAI failed (network issue, etc.)
      return new Response(
        JSON.stringify({
          error: "Failed to reach OpenAI.",
          detail: err.message,
        }),
        { status: 502, headers: corsHeaders }
      );
    }

    if (!openAIResponse.ok) {
      const errText = await openAIResponse.text();
      return new Response(
        JSON.stringify({
          error: "OpenAI returned an error.",
          status: openAIResponse.status,
          detail: errText,
        }),
        { status: 500, headers: corsHeaders }
      );
    }

    const data = await openAIResponse.json();

    // Safely pull the assistant's reply text
    const replyText =
      data?.choices?.[0]?.message?.content ??
      "I'm sorry — I wasn't able to generate a response.";

    // Return a simplified response that the browser can read easily
    return new Response(JSON.stringify({ reply: replyText }), {
      status: 200,
      headers: corsHeaders,
    });
  },
};
