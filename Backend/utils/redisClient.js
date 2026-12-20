const Redis = require("ioredis");

const memoryStore = new Map();
let redisClient = null;
let redisReady = false;

function isRedisEnabled() {
  return Boolean(process.env.REDIS_URL && process.env.DISABLE_REDIS !== "true");
}

function getRedisClient() {
  if (!isRedisEnabled()) return null;
  if (redisClient) return redisClient;

  redisClient = new Redis(process.env.REDIS_URL, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    retryStrategy: () => null,
  });

  redisClient.on("ready", () => {
    redisReady = true;
  });
  redisClient.on("close", () => {
    redisReady = false;
  });
  redisClient.on("error", () => {
    redisReady = false;
  });

  redisClient.connect().catch(() => {
    redisReady = false;
  });

  return redisClient;
}

function sweepExpiredMemoryKey(key) {
  const entry = memoryStore.get(key);
  if (!entry) return null;
  if (entry.expiresAt && entry.expiresAt <= Date.now()) {
    memoryStore.delete(key);
    return null;
  }
  return entry.value;
}

async function getCachedJson(key) {
  const client = getRedisClient();
  if (client && redisReady) {
    try {
      const raw = await client.get(key);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      // Fallback to memory store
    }
  }

  const cached = sweepExpiredMemoryKey(key);
  return cached !== null ? JSON.parse(cached) : null;
}

async function setCachedJson(key, value, ttlSeconds = 300) {
  const serialized = JSON.stringify(value);
  const client = getRedisClient();

  if (client && redisReady) {
    try {
      await client.set(key, serialized, "EX", ttlSeconds);
      return;
    } catch (_) {
      // Fallback to memory store
    }
  }

  memoryStore.set(key, {
    value: serialized,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
}

async function deleteCacheKeysByPrefix(prefix) {
  for (const key of Array.from(memoryStore.keys())) {
    if (key.startsWith(prefix)) {
      memoryStore.delete(key);
    }
  }

  const client = getRedisClient();
  if (client && redisReady) {
    try {
      const keys = await client.keys(`${prefix}*`);
      if (keys.length > 0) {
        await client.del(...keys);
      }
    } catch (_) {
      // Ignore transient cache invalidation failures
    }
  }
}

function buildBusinessCacheKey(scope, businessId, suffix = "") {
  const base = `arthsphere:${String(businessId)}:${scope}`;
  return suffix ? `${base}:${suffix}` : base;
}

async function invalidateBusinessCache(businessId) {
  if (!businessId) return;
  await deleteCacheKeysByPrefix(`arthsphere:${String(businessId)}:`);
}

function clearAllMemoryCache() {
  memoryStore.clear();
}

function getCacheHealth() {
  return {
    configured: isRedisEnabled(),
    connected: redisReady,
    mode: redisReady ? "redis" : "memory-fallback",
    memoryEntries: memoryStore.size,
  };
}

async function closeRedis() {
  if (redisClient) {
    try {
      await redisClient.quit();
    } catch (_) {
      redisClient.disconnect();
    } finally {
      redisClient = null;
      redisReady = false;
    }
  }
}

module.exports = {
  getRedisClient,
  getCachedJson,
  setCachedJson,
  deleteCacheKeysByPrefix,
  buildBusinessCacheKey,
  invalidateBusinessCache,
  clearAllMemoryCache,
  getCacheHealth,
  closeRedis,
};
