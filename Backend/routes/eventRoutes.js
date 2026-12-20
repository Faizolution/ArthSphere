const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const businessContextMiddleware = require("../middleware/businessContextMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");
const { subscribeBusinessEvents } = require("../services/eventBusService");

const router = express.Router();

router.use(authMiddleware, businessContextMiddleware);

/**
 * GET /api/events/stream
 * Server-Sent Events (SSE) stream pushing real-time ledger updates, payment settlements,
 * anomaly alerts, and reconciliation notifications scoped to the authenticated business.
 */
router.get(
  "/stream",
  roleMiddleware(["OWNER", "ADMIN", "MEMBER", "VIEWER"]),
  (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");

    if (typeof res.flushHeaders === "function") {
      res.flushHeaders();
    }

    const writeSse = (eventName, data, id) => {
      if (id) res.write(`id: ${id}\n`);
      res.write(`event: ${eventName}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    writeSse("CONNECTED", {
      businessId: String(req.businessId),
      connectedAt: new Date().toISOString(),
    });

    const unsubscribe = subscribeBusinessEvents(req.businessId, (evt) => {
      writeSse(evt.type, evt, evt.id);
    });

    const heartbeat = setInterval(() => {
      res.write(": heartbeat\n\n");
    }, 25000);
    if (typeof heartbeat.unref === "function") {
      heartbeat.unref();
    }

    req.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
      res.end();
    });
  }
);

module.exports = router;
