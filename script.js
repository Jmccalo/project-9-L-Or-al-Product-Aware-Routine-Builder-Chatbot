/*******************************************************
 * L’Oréal Smart Product Advisor
 * script.js
 *
 * Features:
 * - Renders chat bubbles (user/assistant)
 * - Shows "You asked:" before each assistant answer
 * - Maintains conversation history array
 * - Calls either OpenAI directly (dev) OR Cloudflare Worker (prod)
 *******************************************************/

/* ===== DOM elements ===== */
const chatForm = document.getElementById("chatForm");
const userInput = document.getElementById("userInput");
const chatWindow = document.getElementById("chatWindow");
const lastQuestionWrapper = document.getElementById("lastQuestionWrapper");
const lastQuestionText = document.getElementById("lastQuestionText");

/* ===== CONFIG =====
   Set this to true AFTER you deploy your Cloudflare Worker,
   and update WORKER_URL below.
*/
const USE_CLOUDFLARE = true; // change to true when deployed
const WORKER_URL = "https://black-fog-b475.jmccalo.workers.dev/"; // replace after deploy

/* ===== Conversation history =====
   We will send this entire array to OpenAI each time.
   That gives us multi-turn memory (LevelUp: Maintain Conversation History).
*/
const messages = [
  {
    role: "system",
    content:
      "You are L’Oréal’s Smart Product Advisor. You help with skincare, makeup, haircare, and fragrance. You suggest routines, explain why ingredients matter, and recommend product types for different concerns. You answer in a warm, encouraging tone like a beauty advisor in-store.\n\nRules:\n1. Only answer beauty questions (skin concerns, product recommendations, application tips, ingredients, fragrance preferences, hair routines).\n2. If the user asks about anything unrelated (homework, sports, math, coding, etc.), politely refuse and steer them back to beauty.\n3. You do not invent specific L’Oréal product SKUs if you're not sure. It’s okay to say “a lightweight, oil-free moisturizer from L’Oréal that’s good for combination skin,” instead of a fake product name.\n4. Keep answers short and scannable. Use friendly, human language.",
  },
];

/* ===== Utility: timestamp formatter ===== */
function formatTimestamp(dateObj) {
  // We'll do something like "10:42 PM"
  let hours = dateObj.getHours();
  const minutes = dateObj.getMinutes().toString().padStart(2, "0");
  const ampm = hours >= 12 ? "PM" : "AM";
  hours = hours % 12;
  if (hours === 0) hours = 12;
  return `${hours}:${minutes} ${ampm}`;
}

/* ===== Render a message bubble into the chat window =====
   role: "user" or "assistant"
   text: string
*/
function renderMessage(role, text) {
  const row = document.createElement("div");
  row.classList.add("message-row");
  row.classList.add(role === "user" ? "user" : "assistant");

  const bubble = document.createElement("div");
  bubble.classList.add("message-bubble");
  bubble.textContent = text;

  const ts = document.createElement("span");
  ts.classList.add("timestamp");
  ts.textContent = formatTimestamp(new Date());

  row.appendChild(bubble);
  row.appendChild(ts);

  chatWindow.appendChild(row);

  // scroll to bottom so newest message is visible
  chatWindow.scrollTop = chatWindow.scrollHeight;
}

/* ===== Update the "You asked:" card ===== */
function updateYouAskedCard(questionText) {
  lastQuestionText.textContent = questionText;
  lastQuestionWrapper.classList.remove("hidden");
}

/* ===== Call OpenAI directly (DEV MODE ONLY) =====
   Requires secrets.js to define: const OPENAI_API_KEY = "sk-....";
   DO NOT SHIP THIS TO GITHUB PAGES.
*/
async function callOpenAI_DANGEROUS_FOR_DEV_ONLY() {
  const body = {
    model: "gpt-4o-mini", // lightweight, fast reasoning model
    messages: messages,
  };

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    console.error("OpenAI error:", response.status, await response.text());
    throw new Error("Issue contacting OpenAI.");
  }

  const data = await response.json();
  // assistant text lives here:
  return data.choices[0].message.content;
}

/* ===== Call Cloudflare Worker (SAFE FOR PROD) =====
   The Worker will forward our messages to OpenAI using a secret key.
*/
async function callWorker() {
  const body = {
    messages: messages,
  };

  const response = await fetch(WORKER_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    console.error("Worker error:", response.status, await response.text());
    throw new Error("Issue contacting Cloudflare Worker.");
  }

  const data = await response.json();
  // We will design the worker to return { reply: "..." }
  return data.reply;
}

/* ===== Main chat submit handler ===== */
chatForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  const userText = userInput.value.trim();
  if (!userText) return;

  // 1. Clear input field for next question
  userInput.value = "";

  // 2. Push user's message to array and render bubble
  messages.push({
    role: "user",
    content: userText,
  });
  renderMessage("user", userText);

  // 3. Update the "You asked:" card with this question (LevelUp)
  updateYouAskedCard(userText);

  // 4. Temporary "thinking..." bubble for assistant
  const tempRow = document.createElement("div");
  tempRow.classList.add("message-row", "assistant");
  const tempBubble = document.createElement("div");
  tempBubble.classList.add("message-bubble");
  tempBubble.textContent = "…";
  const tempTs = document.createElement("span");
  tempTs.classList.add("timestamp");
  tempTs.textContent = formatTimestamp(new Date());
  tempRow.appendChild(tempBubble);
  tempRow.appendChild(tempTs);
  chatWindow.appendChild(tempRow);
  chatWindow.scrollTop = chatWindow.scrollHeight;

  let assistantReplyText = "";

  try {
    // 5. Call either OpenAI direct (dev) or Cloudflare (prod)
    if (USE_CLOUDFLARE) {
      assistantReplyText = await callWorker();
    } else {
      assistantReplyText = await callOpenAI_DANGEROUS_FOR_DEV_ONLY();
    }
  } catch (err) {
    console.error(err);
    assistantReplyText =
      "Sorry, I'm having trouble right now. Please try again in a moment.";
  }

  // 6. Remove the temp "…" bubble
  chatWindow.removeChild(tempRow);

  // 7. Add assistant reply to conversation memory and render final bubble
  messages.push({
    role: "assistant",
    content: assistantReplyText,
  });
  renderMessage("assistant", assistantReplyText);
});

/* ===== Initial greeting in the chat window ===== */
renderMessage(
  "assistant",
  "👋 Hi! I’m your L’Oréal beauty advisor. Tell me about your skin, hair, or fragrance vibe and I’ll suggest a routine."
);
