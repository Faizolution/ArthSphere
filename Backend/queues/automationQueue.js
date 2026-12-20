const { Queue, Worker } = require("bullmq");
const IORedis = require("ioredis");
const {
  processDueRecurringRules,
  sendOverdueAndUpcomingReminders,
} = require("../services/automationService");
const { emitBusinessEvent } = require("../services/eventBusService");
const { getCacheHealth } = require("../utils/redisClient");

const QUEUE_NAME = "arthsphere-automation";
const inMemoryJobs = new Map();

let queueInstance = null;
let workerInstance = null;
let bullConnection = null;

async function executeJobHandler(name, data) {
  if (name === "dispatch-reminders") {
    const result = await sendOverdueAndUpcomingReminders({
      businessId: data.businessId,
      recipientOverrideEmail: data.recipientOverrideEmail,
    });
    await emitBusinessEvent({
      businessId: data.businessId,
      type: "REMINDERS_DISPATCHED",
      payload: {
        remindersSent: result.remindersSent,
        cashAlertTriggered: result.cashAlertTriggered,
      },
    });
    return result;
  }

  if (name === "run-recurring-rules") {
    const asOfDate = data.asOfDate ? new Date(data.asOfDate) : new Date();
    const result = await processDueRecurringRules({
      businessId: data.businessId,
      asOfDate,
    });
    await emitBusinessEvent({
      businessId: data.businessId,
      type: "LEDGER_UPDATED",
      payload: {
        source: "recurring-rules-job",
        processedCount: result.processedCount,
      },
    });
    return result;
  }

  throw new Error(`Unsupported automation job type: ${name}`);
}

function shouldUseBullMq() {
  const health = getCacheHealth();
  return Boolean(
    process.env.REDIS_URL &&
      process.env.DISABLE_REDIS !== "true" &&
      health.connected
  );
}

function getBullResources() {
  if (!shouldUseBullMq()) return null;
  if (!bullConnection) {
    bullConnection = new IORedis(process.env.REDIS_URL, {
      maxRetriesPerRequest: null,
    });
    bullConnection.on("error", () => {});
  }
  if (!queueInstance) {
    queueInstance = new Queue(QUEUE_NAME, { connection: bullConnection });
  }
  if (!workerInstance) {
    workerInstance = new Worker(
      QUEUE_NAME,
      async (job) => executeJobHandler(job.name, job.data),
      { connection: bullConnection }
    );
    workerInstance.on("error", () => {});
  }
  return { queue: queueInstance, worker: workerInstance };
}

/**
 * Enqueues an automation background job on BullMQ when Redis is active,
 * falling back to tracked asynchronous execution in Node when Redis is absent.
 */
async function enqueueAutomationJob({ name, businessId, data = {} }) {
  const payload = { ...data, businessId: String(businessId) };
  const bull = getBullResources();

  if (bull) {
    const job = await bull.queue.add(name, payload, {
      removeOnComplete: 50,
      removeOnFail: 50,
    });
    return {
      jobId: String(job.id),
      name,
      queueMode: "bullmq",
      status: "queued",
    };
  }

  const jobId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const record = {
    jobId,
    businessId: String(businessId),
    name,
    queueMode: "in-memory",
    status: "queued",
    createdAt: new Date().toISOString(),
    result: null,
    error: null,
  };
  inMemoryJobs.set(jobId, record);

  setImmediate(async () => {
    try {
      record.status = "active";
      record.result = await executeJobHandler(name, payload);
      record.status = "completed";
      record.completedAt = new Date().toISOString();
    } catch (err) {
      record.status = "failed";
      record.error = err.message;
      record.completedAt = new Date().toISOString();
    }
  });

  return {
    jobId,
    name,
    queueMode: "in-memory",
    status: "queued",
  };
}

async function getAutomationJobStatus({ businessId, jobId }) {
  if (String(jobId).startsWith("local-")) {
    const rec = inMemoryJobs.get(String(jobId));
    if (!rec || rec.businessId !== String(businessId)) return null;
    return rec;
  }

  const bull = getBullResources();
  if (!bull) return null;
  const job = await bull.queue.getJob(jobId);
  if (!job || String(job.data?.businessId) !== String(businessId)) return null;

  const state = await job.getState();
  return {
    jobId: String(job.id),
    businessId: String(businessId),
    name: job.name,
    queueMode: "bullmq",
    status: state,
    result: job.returnvalue || null,
    error: job.failedReason || null,
  };
}

async function closeQueueResources() {
  if (workerInstance) {
    await workerInstance.close();
    workerInstance = null;
  }
  if (queueInstance) {
    await queueInstance.close();
    queueInstance = null;
  }
  if (bullConnection) {
    try {
      await bullConnection.quit();
    } catch (_) {
      bullConnection.disconnect();
    }
    bullConnection = null;
  }
  inMemoryJobs.clear();
}

module.exports = {
  enqueueAutomationJob,
  getAutomationJobStatus,
  closeQueueResources,
};
