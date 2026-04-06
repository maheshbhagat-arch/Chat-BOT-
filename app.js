const STORAGE_KEY = "agentrouter_api_key";
const MODEL_NAME = "deepseek-v3.2";
const API_URL = "https://agentrouter.org/v1/chat/completions";
const SYSTEM_PROMPT =
  "You are a helpful AI assistant. Give clear, direct, and useful answers.";

const messagesElement = document.getElementById("messages");
const messageTemplate = document.getElementById("messageTemplate");
const chatForm = document.getElementById("chatForm");
const messageInput = document.getElementById("messageInput");
const sendButton = document.getElementById("sendButton");
const apiStatus = document.getElementById("apiStatus");
const newChatButton = document.getElementById("newChatButton");
const settingsModal = document.getElementById("settingsModal");
const openSettingsButton = document.getElementById("openSettingsButton");
const closeSettingsButton = document.getElementById("closeSettingsButton");
const saveSettingsButton = document.getElementById("saveSettingsButton");
const apiKeyInput = document.getElementById("apiKeyInput");

let conversation = [];

function getSavedApiKey() {
  return localStorage.getItem(STORAGE_KEY) || "";
}

function setSavedApiKey(value) {
  localStorage.setItem(STORAGE_KEY, value);
  updateApiStatus();
}

function updateApiStatus() {
  const key = getSavedApiKey();
  apiStatus.textContent = key ? `Saved (${maskKey(key)})` : "Not saved";
  apiStatus.classList.toggle("muted", !key);
}

function maskKey(value) {
  if (value.length <= 8) {
    return "hidden";
  }

  return `${value.slice(0, 4)}...${value.slice(-4)}`;
}

function appendMessage(role, content) {
  const node = messageTemplate.content.firstElementChild.cloneNode(true);
  node.classList.add(role);
  node.querySelector(".message-role").textContent = role === "user" ? "You" : "AI";
  node.querySelector(".message-body").textContent = content;
  messagesElement.appendChild(node);
  messagesElement.scrollTop = messagesElement.scrollHeight;
}

function renderWelcome() {
  messagesElement.innerHTML = "";
  appendMessage(
    "assistant",
    "API key save karo, phir message bhejo. Main DeepSeek model se response launga."
  );
}

function openSettings() {
  apiKeyInput.value = getSavedApiKey();
  settingsModal.classList.remove("hidden");
  settingsModal.setAttribute("aria-hidden", "false");
  setTimeout(() => apiKeyInput.focus(), 0);
}

function closeSettings() {
  settingsModal.classList.add("hidden");
  settingsModal.setAttribute("aria-hidden", "true");
}

function autoResize() {
  messageInput.style.height = "auto";
  messageInput.style.height = `${Math.min(messageInput.scrollHeight, 180)}px`;
}

function extractAssistantText(payload) {
  const choice = payload?.choices?.[0];
  const message = choice?.message;

  if (!message) {
    return "";
  }

  if (typeof message.content === "string") {
    return message.content;
  }

  if (Array.isArray(message.content)) {
    return message.content
      .map((part) => (typeof part?.text === "string" ? part.text : ""))
      .join("")
      .trim();
  }

  return "";
}

async function sendMessage(event) {
  event.preventDefault();

  const content = messageInput.value.trim();
  const apiKey = getSavedApiKey();

  if (!apiKey) {
    openSettings();
    return;
  }

  if (!content) {
    return;
  }

  conversation.push({ role: "user", content });
  appendMessage("user", content);
  messageInput.value = "";
  autoResize();

  sendButton.disabled = true;
  sendButton.textContent = "Thinking...";

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: MODEL_NAME,
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...conversation],
        temperature: 0.7,
      }),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data?.error?.message || data?.message || "Request failed.");
    }

    const reply = extractAssistantText(data);

    if (!reply) {
      throw new Error("Model returned an empty response.");
    }

    conversation.push({ role: "assistant", content: reply });
    appendMessage("assistant", reply);
  } catch (error) {
    const fallback = `Error: ${error.message}`;
    conversation.push({ role: "assistant", content: fallback });
    appendMessage("assistant", fallback);
  } finally {
    sendButton.disabled = false;
    sendButton.textContent = "Send";
  }
}

chatForm.addEventListener("submit", sendMessage);
messageInput.addEventListener("input", autoResize);

messageInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    chatForm.requestSubmit();
  }
});

newChatButton.addEventListener("click", () => {
  conversation = [];
  renderWelcome();
});

openSettingsButton.addEventListener("click", openSettings);
closeSettingsButton.addEventListener("click", closeSettings);

saveSettingsButton.addEventListener("click", () => {
  const key = apiKeyInput.value.trim();
  if (!key) {
    localStorage.removeItem(STORAGE_KEY);
  } else {
    setSavedApiKey(key);
  }

  updateApiStatus();
  closeSettings();
});

settingsModal.addEventListener("click", (event) => {
  if (event.target === settingsModal) {
    closeSettings();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !settingsModal.classList.contains("hidden")) {
    closeSettings();
  }
});

updateApiStatus();
renderWelcome();
autoResize();
