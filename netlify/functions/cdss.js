export default async (req) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return new Response(
      JSON.stringify({ error: "GEMINI_API_KEY is not set in Netlify Environment Variables." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  try {
    const { prompt } = await req.json();
    if (!prompt) {
      return new Response(
        JSON.stringify({ error: "Missing clinical prompt." }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Automatic support for Groq keys (gsk_...) as a zero-cost fallback
    if (apiKey.startsWith("gsk_")) {
      const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: "llama-3.3-70b-versatile",
          messages: [{ role: "user", content: prompt }],
          temperature: 0.4
        })
      });

      const groqData = await groqRes.json();
      if (!groqRes.ok) {
        return new Response(
          JSON.stringify({ error: groqData.error?.message || "Groq API error" }),
          { status: groqRes.status, headers: { "Content-Type": "application/json" } }
        );
      }

      const reply = groqData.choices?.[0]?.message?.content || "No response generated.";
      return new Response(JSON.stringify({ reply }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }

    // Standard Google Gemini API (supports both AIza... and AQ... keys via header)
    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }]
        })
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return new Response(
        JSON.stringify({ error: data.error?.message || "Gemini API error" }),
        { status: response.status, headers: { "Content-Type": "application/json" } }
      );
    }

    const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || "No response generated.";
    return new Response(JSON.stringify({ reply }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
};
