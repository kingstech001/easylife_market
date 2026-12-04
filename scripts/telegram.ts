import dotenv from "dotenv";

dotenv.config({ path: ".env.local", quiet: true });
dotenv.config({ quiet: true });

class SetupError extends Error {}

async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token) {
    console.log("Create a bot with @BotFather using /newbot, then put its token in TELEGRAM_BOT_TOKEN in .env.local. Never use NEXT_PUBLIC_ for this token.");
    return;
  }
  if (!/^\d+:[A-Za-z0-9_-]+$/.test(token)) {
    throw new SetupError("TELEGRAM_BOT_TOKEN has an invalid format. Copy only the token from @BotFather, without a bot URL or a 'bot' prefix.");
  }
  async function telegram(method: string, payload: Record<string, unknown> = {}) {
    let response: Response;
    try {
      response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload), signal: AbortSignal.timeout(8000),
      });
    } catch (error: any) {
      const code = error?.cause?.code;
      if (["ENOTFOUND", "EAI_AGAIN"].includes(code)) throw new SetupError("Your computer could not resolve api.telegram.org. Check your internet connection or DNS settings.");
      if (code === "EACCES" || code === "EPERM") throw new SetupError("A network permission or firewall is blocking the connection to api.telegram.org.");
      if (error?.name === "TimeoutError" || ["ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT"].includes(code)) throw new SetupError("The connection to api.telegram.org timed out. Try another network or check your firewall/VPN.");
      throw new SetupError("Unable to connect securely to api.telegram.org. Check your connection, firewall, or VPN.");
    }
    if (response.status === 401 || response.status === 404) throw new SetupError("Telegram did not accept the bot token. Copy the current token from @BotFather into TELEGRAM_BOT_TOKEN in .env.local.");
    if (response.status === 409) throw new SetupError("Telegram getUpdates is unavailable: this bot has an active webhook or another program is reading its updates. Stop the other reader, or use a separate bot. No webhook was changed.");
    let result;
    try { result = await response.json(); } catch { throw new SetupError(`Telegram returned an unexpected response for ${method} (HTTP ${response.status}).`); }
    if (!response.ok || !result.ok) throw new SetupError(`Telegram rejected ${method} (HTTP ${response.status}). For a test message, check TELEGRAM_CHAT_ID and tap Start in your bot's chat.`);
    return result.result;
  }

  if (process.argv.includes("--test")) {
    if (!chatId) throw new SetupError("Set TELEGRAM_CHAT_ID before sending a test.");
    await telegram("sendMessage", { chat_id: chatId, text: "EasyLife order notifications are connected. New confirmed orders will appear here." });
    console.log("Test notification sent. Check Telegram on your phone.");
    return;
  }
  const retry = process.argv.find((argument) => argument.startsWith("--retry="));
  if (retry) {
    if (!chatId) throw new SetupError("Set TELEGRAM_CHAT_ID first.");
    const reference = retry.slice("--retry=".length).trim();
    if (!reference) throw new SetupError("Provide --retry=PAYMENT_REFERENCE.");
    const mongoose = (await import("mongoose")).default;
    try {
      const { notifyPaidOrder } = await import("../lib/notifications/telegram");
      console.log(`Order notification result: ${await notifyPaidOrder(reference)}`);
    } finally { await mongoose.disconnect(); }
    return;
  }

  const bot = await telegram("getMe");
  console.log(`Bot connected: @${bot.username}`);
  if (chatId) {
    console.log("Chat ID configured. Run npm run telegram:setup -- --test to send a test notification.");
    return;
  }
  const updates = await telegram("getUpdates", { timeout: 0, allowed_updates: ["message"] });
  const ids = [...new Set(updates.map((update: any) => update.message?.chat)
    .filter((chat: any) => chat?.type === "private").map((chat: any) => String(chat.id)))];
  if (ids.length) {
    console.log("Private chat IDs found:", ids.join(", "));
    console.log("Put your own chat ID in TELEGRAM_CHAT_ID in .env.local, then run npm run telegram:setup -- --test.");
  } else {
    console.log(`Open https://t.me/${bot.username} on your phone, tap Start, send a message, then run this command again to find your chat ID.`);
  }
}

main().catch((error) => {
  // Do not print raw fetch errors, which can contain a token-bearing URL.
  console.error(error instanceof SetupError ? error.message : "Telegram setup failed unexpectedly. No credentials were printed.");
  process.exitCode = 1;
});
