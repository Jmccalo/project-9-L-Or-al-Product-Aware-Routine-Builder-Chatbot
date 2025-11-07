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
// --- Product Routine Builder Logic ---

let allProducts = [];
let selectedProducts =
  JSON.parse(localStorage.getItem("selectedProducts")) || [];

// Load product data
fetch("products.json")
  .then((res) => res.json())
  .then((data) => {
    allProducts = data;
    displayProducts(allProducts);
    renderSelected();
  });

// Display products in grid
function displayProducts(list) {
  const grid = document.getElementById("productGrid");
  grid.innerHTML = "";
  list.forEach((prod) => {
    const card = document.createElement("div");
    card.className = "product-card";
    if (selectedProducts.find((p) => p.name === prod.name))
      card.classList.add("selected");
    card.innerHTML = `
      <h4>${prod.brand}</h4>
      <p>${prod.name}</p>
      <small>${prod.category}</small>
    `;
    card.addEventListener("click", () => {
      toggleSelect(prod);

      // Brief highlight flash
      card.classList.add("selected");
      setTimeout(() => card.classList.remove("selected"), 300);
    });

    grid.appendChild(card);
  });
}

// Filter by category
document.getElementById("categorySelect").addEventListener("change", (e) => {
  const cat = e.target.value;
  const filtered =
    cat === "all" ? allProducts : allProducts.filter((p) => p.category === cat);
  displayProducts(filtered);
});

// Select/unselect products
function toggleSelect(product) {
  const index = selectedProducts.findIndex((p) => p.name === product.name);
  if (index >= 0) selectedProducts.splice(index, 1);
  else selectedProducts.push(product);
  localStorage.setItem("selectedProducts", JSON.stringify(selectedProducts));
  renderSelected();
}

// Update selected list
function renderSelected() {
  const list = document.getElementById("selectedList");
  list.innerHTML = selectedProducts.map((p) => `<li>${p.name}</li>`).join("");
}

// Clear selections
document.getElementById("clearSelections").addEventListener("click", () => {
  selectedProducts = [];
  localStorage.removeItem("selectedProducts");
  renderSelected();
});

// Generate Routine
const generateBtn = document.getElementById("generateRoutine");

generateBtn.addEventListener("click", async () => {
  if (selectedProducts.length === 0) {
    alert("Please select at least one product first.");
    return;
  }

  // Disable button + show loading text
  generateBtn.disabled = true;
  const originalText = generateBtn.textContent;
  generateBtn.textContent = "Generating... ⏳";

  const prompt = `Create a personalized beauty routine using these L’Oréal products: ${selectedProducts
    .map((p) => p.name)
    .join(", ")}.`;

  try {
    const response = await fetch(WORKER_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [
          {
            role: "system",
            content: "You are a helpful L’Oréal beauty advisor.",
          },
          { role: "user", content: prompt },
        ],
      }),
    });

    const data = await response.json();
    renderMessage(
      "assistant",
      data.reply || "Sorry, I couldn’t generate a routine."
    );
  } catch (err) {
    console.error("Routine generation failed:", err);
    renderMessage(
      "assistant",
      "⚠️ Sorry, something went wrong while generating your routine."
    );
  } finally {
    // Re-enable button + reset text
    generateBtn.disabled = false;
    generateBtn.textContent = originalText;
  }
});

/* ===== Initial greeting in the chat window ===== */
renderMessage(
  "assistant",
  "👋 Hi! I’m your L’Oréal beauty advisor. Tell me about your skin, hair, or fragrance vibe and I’ll suggest a routine."
);
