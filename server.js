const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");
const MODEL_NAME = "deepseek-v3.2";
const SYSTEM_PROMPT =
  "You are a helpful AI assistant. Give clear, direct, and useful answers.";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
};

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function collectBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";

    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 1_000_000) {
        reject(new Error("Request body too large."));
        req.destroy();
      }
    });

    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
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

async function handleChat(req, res) {
  let parsedBody;

  try {
    const rawBody = await collectBody(req);
    parsedBody = JSON.parse(rawBody || "{}");
  } catch (error) {
    return sendJson(res, 400, { error: "Invalid JSON body." });
  }

  const apiKey = typeof parsedBody.apiKey === "string" ? parsedBody.apiKey.trim() : "";
  const messages = Array.isArray(parsedBody.messages) ? parsedBody.messages : [];

  if (!apiKey) {
    return sendJson(res, 400, { error: "API key is required." });
  }

  if (!messages.length) {
    return sendJson(res, 400, { error: "At least one message is required." });
  }

  try {
    const upstreamResponse = await fetch("https://agentrouter.org/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: MODEL_NAME,
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
        temperature: 0.7,
      }),
    });

    const payload = await upstreamResponse.json().catch(() => ({}));

    if (!upstreamResponse.ok) {
      return sendJson(res, upstreamResponse.status, {
        error: payload?.error?.message || payload?.message || "Upstream request failed.",
      });
    }

    const reply = extractAssistantText(payload);

    if (!reply) {
      return sendJson(res, 502, { error: "Model returned an empty response." });
    }

    return sendJson(res, 200, { reply, model: MODEL_NAME });
  } catch (error) {
    return sendJson(res, 500, {
      error: "Failed to connect to AgentRouter. Check network access and API key.",
    });
  }
}

function serveStatic(req, res) {
  const requestPath = req.url === "/" ? "/index.html" : req.url;
  const safePath = path.normalize(requestPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    sendJson(res, 403, { error: "Forbidden." });
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      if (error.code === "ENOENT") {
        sendJson(res, 404, { error: "Not found." });
        return;
      }

      sendJson(res, 500, { error: "Failed to read file." });
      return;
    }

    const extension = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[extension] || "application/octet-stream";

    res.writeHead(200, { "Content-Type": contentType });
    res.end(content);
  });
}

const server = http.createServer((req, res) => {
  if (!req.url) {
    sendJson(res, 400, { error: "Invalid request." });
    return;
  }

  if (req.method === "POST" && req.url === "/api/chat") {
    handleChat(req, res);
    return;
  }

  if (req.method === "GET") {
    serveStatic(req, res);
    return;
  }

  sendJson(res, 405, { error: "Method not allowed." });
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
