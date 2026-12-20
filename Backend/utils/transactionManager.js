const mongoose = require("mongoose");
const { ServiceError } = require("./ServiceError");

/**
 * In-process FIFO mutex registry keyed by resource identifier (e.g., "invoice:<id>").
 * Serializes concurrent payment mutations targeting the same financial document
 * within a single Node.js worker process as a first line of defense before database
 * optimistic concurrency (__v) and multi-document transactions.
 */
const activeDocumentLocks = new Map();

/**
 * Executes an async function under an exclusive per-document FIFO lock.
 * @param {string} lockKey - Unique resource key (e.g. `invoice:${invoiceId}`)
 * @param {Function} fn - Async callback
 */
async function withDocumentLock(lockKey, fn) {
  const previousLock = activeDocumentLocks.get(lockKey) || Promise.resolve();

  let releaseCurrentLock;
  const currentLock = new Promise((resolve) => {
    releaseCurrentLock = resolve;
  });

  const chainedLock = previousLock.then(() => currentLock);
  activeDocumentLocks.set(lockKey, chainedLock);

  await previousLock;

  try {
    return await fn();
  } finally {
    releaseCurrentLock();
    if (activeDocumentLocks.get(lockKey) === chainedLock) {
      activeDocumentLocks.delete(lockKey);
    }
  }
}

/**
 * Inspects the active Mongoose connection to determine whether the MongoDB deployment
 * supports multi-document ACID transactions (requires Replica Set or Sharded Cluster mongos).
 *
 * @param {mongoose.Connection} [conn=mongoose.connection]
 * @returns {Promise<{ supported: boolean, topologyType: string, setName: string|null }>}
 */
async function checkTransactionSupport(conn = mongoose.connection) {
  if (!conn || conn.readyState !== 1 || !conn.db) {
    return {
      supported: false,
      topologyType: "DISCONNECTED",
      setName: null,
    };
  }

  try {
    const hello = await conn.db.admin().command({ hello: 1 });
    const isReplicaSet = Boolean(hello.setName);
    const isMongos = hello.msg === "isdbgrid";
    const supported = isReplicaSet || isMongos;

    return {
      supported,
      topologyType: isMongos
        ? "SHARDED_CLUSTER"
        : isReplicaSet
        ? "REPLICA_SET"
        : "STANDALONE",
      setName: hello.setName || null,
    };
  } catch (err) {
    return {
      supported: false,
      topologyType: "UNKNOWN",
      setName: null,
    };
  }
}

/**
 * Detects whether a MongoDB driver error indicates that multi-document transactions
 * are unsupported by the underlying deployment (e.g., standalone mongod).
 */
function isTransactionUnsupportedError(err) {
  if (!err) return false;
  const msg = String(err.message || "");
  return (
    err.code === 20 ||
    err.codeName === "IllegalOperation" ||
    msg.includes("Transaction numbers are only allowed on a replica set member or mongos") ||
    msg.includes("transactions are not supported")
  );
}

/**
 * Executes a financial unit of work inside an atomic transaction.
 *
 * Design Guarantees:
 * 1. Never silently falls back to an unsafe non-transactional read-then-write sequence.
 * 2. When running against a MongoDB connection, starts a ClientSession and transaction,
 *    commits on success, and aborts on any error.
 * 3. If the MongoDB topology does not support multi-document transactions (e.g., a
 *    standalone mongod without a replica set), fails safely with 503 TRANSACTION_UNSUPPORTED.
 * 4. Supports an explicit `sessionAdapter` for deterministic unit/integration testing
 *    of rollback and concurrency semantics.
 *
 * @param {Function} workFn - Async callback receiving `(session, txContext)`
 * @param {Object} [options]
 * @param {Object} [options.sessionAdapter] - Optional explicit transaction session adapter
 * @param {mongoose.Connection} [options.connection] - Mongoose connection (defaults to mongoose.connection)
 */
async function executeInTransaction(workFn, options = {}) {
  if (typeof workFn !== "function") {
    throw new Error("executeInTransaction requires a callback function");
  }

  // If an explicit sessionAdapter is provided (e.g. controlled test transaction unit-of-work)
  if (options.sessionAdapter) {
    const adapter = options.sessionAdapter;
    const rollbackActions = [];
    const txContext = {
      registerCompensation(undoFn) {
        if (typeof undoFn === "function") {
          rollbackActions.push(undoFn);
        }
      },
    };

    await adapter.startTransaction();
    try {
      const result = await workFn(adapter.session || null, txContext);
      await adapter.commitTransaction();
      return result;
    } catch (err) {
      // Execute registered LIFO compensating rollbacks before aborting adapter
      for (let i = rollbackActions.length - 1; i >= 0; i--) {
        try {
          await rollbackActions[i]();
        } catch (_) {
          // Best-effort compensation
        }
      }
      await adapter.abortTransaction();
      throw err;
    }
  }

  const conn = options.connection || mongoose.connection;
  if (!conn || conn.readyState !== 1) {
    throw new ServiceError(
      "Database connection is not active. Cannot start financial transaction.",
      "DATABASE_DISCONNECTED",
      503
    );
  }

  const topology = await checkTransactionSupport(conn);
  if (!topology.supported) {
    throw new ServiceError(
      `Multi-document ACID transactions require a MongoDB Replica Set or Sharded Cluster (detected ${topology.topologyType}). Refusing to execute unsafe non-transactional financial write.`,
      "TRANSACTION_UNSUPPORTED",
      503,
      { topologyType: topology.topologyType }
    );
  }

  const session = await conn.startSession();
  const txContext = {
    registerCompensation() {},
  };

  try {
    session.startTransaction({
      readConcern: { level: "snapshot" },
      writeConcern: { w: "majority" },
    });

    const result = await workFn(session, txContext);
    await session.commitTransaction();
    return result;
  } catch (err) {
    if (session.inTransaction()) {
      try {
        await session.abortTransaction();
      } catch (_) {
        // Ignore secondary abort errors
      }
    }

    if (isTransactionUnsupportedError(err)) {
      throw new ServiceError(
        "MongoDB deployment does not support multi-document transactions (Replica Set or mongos required). Financial write aborted safely.",
        "TRANSACTION_UNSUPPORTED",
        503
      );
    }

    throw err;
  } finally {
    await session.endSession();
  }
}

module.exports = {
  withDocumentLock,
  checkTransactionSupport,
  isTransactionUnsupportedError,
  executeInTransaction,
};
