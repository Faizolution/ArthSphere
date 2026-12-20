const cron = require("node-cron");
const mongoose = require("mongoose");
const { processDueRecurringRules } = require("../services/automationService");

let scheduledTask = null;

/**
 * Starts daily automation cron jobs (only invoked by startServer() in Backend/index.js).
 */
function startAutomationScheduler() {
  if (process.env.DISABLE_CRON === "true" || scheduledTask) {
    return scheduledTask;
  }

  scheduledTask = cron.schedule("0 8 * * *", async () => {
    if (mongoose.connection.readyState !== 1) {
      return;
    }
    try {
      const result = await processDueRecurringRules();
      if (result.processedCount > 0) {
        console.log(
          `[Scheduler] Processed ${result.processedCount} recurring financial rules.`
        );
      }
    } catch (err) {
      console.error("[Scheduler] Recurring rule execution failed:", err.message);
    }
  });

  return scheduledTask;
}

module.exports = { startAutomationScheduler };
