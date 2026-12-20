const EventEmitter = require("events");
const { invalidateBusinessCache } = require("../utils/redisClient");

const bus = new EventEmitter();
bus.setMaxListeners(200);

function channelForBusiness(businessId) {
  return `business:${String(businessId)}`;
}

/**
 * Invalidates cached analytics for a business and notifies any connected SSE listeners.
 */
async function emitBusinessEvent({ businessId, type, payload = {} }) {
  if (!businessId) return null;

  await invalidateBusinessCache(businessId);

  const event = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    businessId: String(businessId),
    type: String(type || "LEDGER_UPDATED"),
    timestamp: new Date().toISOString(),
    payload,
  };

  bus.emit(channelForBusiness(businessId), event);
  return event;
}

function subscribeBusinessEvents(businessId, handler) {
  const channel = channelForBusiness(businessId);
  bus.on(channel, handler);
  return () => bus.off(channel, handler);
}

function getListenerCount(businessId) {
  return bus.listenerCount(channelForBusiness(businessId));
}

module.exports = {
  emitBusinessEvent,
  subscribeBusinessEvents,
  getListenerCount,
};
