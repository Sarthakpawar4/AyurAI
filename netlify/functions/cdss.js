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

    // Optional Groq fallback if using a gsk_... key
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

    // Automatic fallback chain across Gemini models to bypass temporary 503 traffic spikes
    const models = [
      "gemini-3.5-flash-lite",
      "gemini-3-flash-preview",
      "gemini-2.5-flash-lite"
    ];

    let lastError = "Gemini API error";

    for (const model of models) {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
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
      if (response.ok) {
        const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || "No response generated.";
        return new Response(JSON.stringify({ reply }), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }

      lastError = data.error?.message || `Error on ${model}`;
      // If it's a temporary overload (503) or rate limit (429), immediately try the next model
      if (response.status === 503 || response.status === 429) {
        continue;
      }
      break;
    }

    return new Response(JSON.stringify({ error: lastError }), {
      status: 502,
      headers: { "Content-Type": "application/json" }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
};
