const dns = require("dns");
const mongoose = require("mongoose");

const PUBLIC_DNS_SERVERS = ["8.8.8.8", "1.1.1.1", "8.8.4.4"];
const DEFAULT_CONNECT_OPTIONS = {
  family: 4,
  serverSelectionTimeoutMS: 10000,
  connectTimeoutMS: 10000,
};

let listenersAttached = false;
let switchedToPublicDns = false;
let backgroundReconnectTimer = null;

function isSrvDnsError(error) {
  const msg = String(error?.message || "");
  const code = String(error?.code || "");
  return (
    msg.includes("querySrv") ||
    msg.includes("queryTxt") ||
    ["ECONNREFUSED", "ETIMEOUT", "ENOTFOUND", "EREFUSED", "ESERVFAIL"].includes(code)
  );
}

function maybeEnablePublicDnsFallback(uri, error) {
  if (switchedToPublicDns || !uri.startsWith("mongodb+srv://") || !isSrvDnsError(error)) {
    return false;
  }

  try {
    dns.setServers(PUBLIC_DNS_SERVERS);
    switchedToPublicDns = true;
    console.warn(
      "DNS SRV lookup failed with system resolver; switched Node DNS to public fallback (8.8.8.8, 1.1.1.1)."
    );
    return true;
  } catch (_) {
    return false;
  }
}

function attachConnectionListeners() {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on("error", (err) => {
    console.error("MongoDB connection error:", err.message);
  });

  mongoose.connection.on("disconnected", () => {
    console.warn("MongoDB disconnected.");
  });

  mongoose.connection.on("reconnected", () => {
    console.log("MongoDB reconnected.");
  });
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Connects to MongoDB with IPv4 preference, transient-failure retries,
 * and automatic public-DNS fallback when `mongodb+srv://` SRV resolution fails.
 */
async function connectWithRetry(
  uri,
  { maxAttempts = 3, retryDelayMs = 1500, connectOptions = {} } = {}
) {
  attachConnectionListeners();
  const options = { ...DEFAULT_CONNECT_OPTIONS, ...connectOptions };
  let lastError = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await mongoose.connect(uri, options);
      return { connected: true, attempt, switchedToPublicDns };
    } catch (error) {
      lastError = error;
      maybeEnablePublicDnsFallback(uri, error);

      if (attempt < maxAttempts) {
        const delay = retryDelayMs * attempt;
        console.warn(
          `Database connection attempt ${attempt}/${maxAttempts} failed (${error.message}). Retrying in ${delay}ms...`
        );
        await sleep(delay);
      }
    }
  }

  throw lastError;
}

/**
 * Periodically retries MongoDB connection in the background so development
 * servers stay alive during temporary network or Atlas outages.
 */
function scheduleBackgroundReconnect(uri, onConnected, intervalMs = 10000) {
  if (backgroundReconnectTimer || !uri) return;

  const scheduleNext = () => {
    backgroundReconnectTimer = setTimeout(async () => {
      backgroundReconnectTimer = null;

      if (mongoose.connection.readyState === 1) {
        if (typeof onConnected === "function") onConnected();
        return;
      }

      try {
        await connectWithRetry(uri, { maxAttempts: 1 });
        console.log("MongoDB Connected");
        if (typeof onConnected === "function") onConnected();
      } catch (error) {
        console.warn(`Background MongoDB reconnect failed: ${error.message}`);
        scheduleNext();
      }
    }, intervalMs);

    if (typeof backgroundReconnectTimer.unref === "function") {
      backgroundReconnectTimer.unref();
    }
  };

  scheduleNext();
}

module.exports = {
  connectWithRetry,
  scheduleBackgroundReconnect,
  isSrvDnsError,
};
