require("dotenv").config();

const express = require("express");
const path = require("path");
const mongoose = require("mongoose");
const cors = require("cors");
const helmet = require("helmet");
const swaggerUi = require("swagger-ui-express");
const YAML = require("yamljs");
const { z } = require("zod");

// Legacy models preserved for backward compatibility with trading prototype
const { HoldingsModel } = require("./model/HoldingsModel");
const { PositionsModel } = require("./model/PositionsModel");
const { OrdersModel } = require("./model/OrdersModel");

// Security & Context Middlewares
const authMiddleware = require("./middleware/authMiddleware");
const businessContextMiddleware = require("./middleware/businessContextMiddleware");
const roleMiddleware = require("./middleware/roleMiddleware");
const {
  sanitizeInputMiddleware,
  validateBody,
  createRateLimiters,
} = require("./middleware/securityMiddleware");
const { checkTransactionSupport } = require("./utils/transactionManager");
const { getCacheHealth } = require("./utils/redisClient");
const {
  connectWithRetry,
  scheduleBackgroundReconnect,
} = require("./utils/dbConnection");

// Routes
const authRoutes = require("./routes/authRoutes");
const customerRoutes = require("./routes/customerRoutes");
const supplierRoutes = require("./routes/supplierRoutes");
const invoiceRoutes = require("./routes/invoiceRoutes");
const supplierBillRoutes = require("./routes/supplierBillRoutes");
const operatingExpenseRoutes = require("./routes/operatingExpenseRoutes");
const businessMemberRoutes = require("./routes/businessMemberRoutes");
const businessRoutes = require("./routes/businessRoutes");
const ledgerRoutes = require("./routes/ledgerRoutes");
const auditRoutes = require("./routes/auditRoutes");
const webhookRoutes = require("./routes/webhookRoutes");
const automationRoutes = require("./routes/automationRoutes");
const reconciliationRoutes = require("./routes/reconciliationRoutes");
const forecastRoutes = require("./routes/forecastRoutes");
const reportRoutes = require("./routes/reportRoutes");
const eventRoutes = require("./routes/eventRoutes");
const openBankingRoutes = require("./routes/openBankingRoutes");
const { startAutomationScheduler } = require("./jobs/scheduler");

const openApiSpec = YAML.load(path.join(__dirname, "docs", "openapi.yaml"));

const app = express();

const PORT = parseInt(process.env.PORT, 10) || 3002;
const isProduction = process.env.NODE_ENV === "production";

function validateRuntimeConfig() {
  const uri = process.env.MONGO_URL;
  const jwtSecret = process.env.JWT_SECRET;

  if (!uri) {
    console.error("FATAL CONFIG ERROR: MONGO_URL environment variable is missing.");
    if (isProduction) {
      process.exit(1);
    }
  }

  if (!jwtSecret) {
    console.error("FATAL CONFIG ERROR: JWT_SECRET environment variable is missing.");
    if (isProduction) {
      process.exit(1);
    }
  } else if (
    isProduction &&
    (jwtSecret === "mysecretkey123" ||
      jwtSecret.includes("example") ||
      jwtSecret.length < 32)
  ) {
    console.error(
      "FATAL SECURITY ERROR: JWT_SECRET is using an insecure or default development value in production."
    );
    process.exit(1);
  }
}

// Security Headers
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

// CORS Configuration
const allowedOrigins = [
  process.env.FRONTEND_URL || "http://localhost:3000",
  process.env.DASHBOARD_URL || "http://localhost:3001",
  "http://localhost:3000",
  "http://localhost:3001",
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS origin not allowed: ${origin}`));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "x-business-id",
      "Idempotency-Key",
      "x-idempotency-key",
    ],
  })
);

// Strict JSON body size cap (capturing rawBody for webhook HMAC verification) & NoSQL guard
app.use(
  express.json({
    limit: "256kb",
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(sanitizeInputMiddleware);

// Rate Limiters
const { authRateLimiter, apiRateLimiter } = createRateLimiters();
app.use("/api/auth/login", authRateLimiter);
app.use("/api/auth/register", authRateLimiter);
app.use("/api", apiRateLimiter);

// API Health & Readiness Check
async function checkMlServiceHealth() {
  const mlUrl = process.env.ML_SERVICE_URL || "http://127.0.0.1:8001";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 800);
  if (typeof timer.unref === "function") timer.unref();
  try {
    const resp = await fetch(`${mlUrl}/health`, { signal: controller.signal });
    return { url: mlUrl, reachable: resp.ok };
  } catch (_) {
    return { url: mlUrl, reachable: false };
  } finally {
    clearTimeout(timer);
  }
}

app.get("/api/health", async (req, res) => {
  const dbConnected = mongoose.connection.readyState === 1;
  const [txSupport, mlHealth] = await Promise.all([
    dbConnected
      ? checkTransactionSupport(mongoose.connection)
      : Promise.resolve({ supported: false, topologyType: "DISCONNECTED" }),
    checkMlServiceHealth(),
  ]);

  res.status(200).json({
    status: dbConnected || !process.env.MONGO_URL ? "ok" : "degraded",
    service: "ArthSphere API",
    environment: process.env.NODE_ENV || "development",
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    database: {
      connected: dbConnected,
      topologyType: txSupport.topologyType,
      transactionsSupported: txSupport.supported,
    },
    cache: getCacheHealth(),
    mlService: mlHealth,
  });
});

// Root route (Backward compatible)
app.get("/", (req, res) => {
  res.send("ArthSphere Backend Running");
});

// OpenAPI / Swagger Documentation
app.get("/api/docs.json", (req, res) => res.status(200).json(openApiSpec));
app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));

// Core ArthSphere Routes
app.use("/api/auth", authRoutes);
app.use("/api/customers", customerRoutes);
app.use("/api/suppliers", supplierRoutes);
app.use("/api/invoices", invoiceRoutes);
app.use("/api/supplier-bills", supplierBillRoutes);
app.use("/api/operating-expenses", operatingExpenseRoutes);
app.use("/api/businesses/members", businessMemberRoutes);
app.use("/api/businesses", businessRoutes);
app.use("/api/ledger", ledgerRoutes);
app.use("/api/audit-logs", auditRoutes);
app.use("/api/webhooks", webhookRoutes);
app.use("/api/automation", automationRoutes);
app.use("/api/reconciliation", reconciliationRoutes);
app.use("/api/forecast", forecastRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/events", eventRoutes);
app.use("/api/open-banking", openBankingRoutes);

// ==========================================
// Legacy Stock Trading Endpoints (Deprecated)
// Disabled in production unless ENABLE_LEGACY_TRADING_ROUTES=true
// ==========================================
const legacyOrderSchema = z.object({
  name: z.string().trim().min(1, "Instrument name is required").max(50),
  qty: z.number().finite().positive("Quantity must be greater than 0"),
  price: z.number().finite().nonnegative("Price cannot be negative"),
  mode: z.enum(["BUY", "SELL"]),
});

const legacyGateMiddleware = (req, res, next) => {
  const flag = process.env.ENABLE_LEGACY_TRADING_ROUTES;
  const enabled = isProduction ? flag === "true" : flag !== "false";
  if (!enabled) {
    return res.status(404).json({
      error: {
        message: `Endpoint ${req.method} ${req.originalUrl} not found.`,
        code: "NOT_FOUND",
      },
    });
  }
  res.setHeader("X-Deprecated-Endpoint", "true");
  return next();
};

const legacyProdAuthMiddleware = (req, res, next) => {
  if (isProduction) {
    return authMiddleware(req, res, next);
  }
  return next();
};

app.get(
  "/allHoldings",
  legacyGateMiddleware,
  legacyProdAuthMiddleware,
  async (req, res, next) => {
    try {
      const allHoldings = await HoldingsModel.find({});
      res.status(200).json(allHoldings);
    } catch (error) {
      next(error);
    }
  }
);

app.get(
  "/allPositions",
  legacyGateMiddleware,
  legacyProdAuthMiddleware,
  async (req, res, next) => {
    try {
      const allPositions = await PositionsModel.find({});
      res.status(200).json(allPositions);
    } catch (error) {
      next(error);
    }
  }
);

app.post(
  "/newOrder",
  legacyGateMiddleware,
  authMiddleware,
  businessContextMiddleware,
  roleMiddleware(["OWNER", "ADMIN", "MEMBER"]),
  validateBody(legacyOrderSchema),
  async (req, res, next) => {
    try {
      const newOrder = new OrdersModel({
        name: req.body.name,
        qty: req.body.qty,
        price: req.body.price,
        mode: req.body.mode,
      });

      await newOrder.save();

      res.status(201).json({
        message: "Order saved successfully",
      });
    } catch (error) {
      next(error);
    }
  }
);

// 404 Handler for Unrecognized Endpoints
app.use((req, res) => {
  res.status(404).json({
    error: {
      message: `Endpoint ${req.method} ${req.originalUrl} not found.`,
      code: "NOT_FOUND",
    },
  });
});

// Centralized JSON Error Handler
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return res.status(400).json({
      error: {
        message: "Malformed JSON payload in request body.",
        code: "INVALID_JSON",
      },
    });
  }

  if (err.type === "entity.too.large") {
    return res.status(413).json({
      error: {
        message: "Request payload exceeds the 256kb limit.",
        code: "PAYLOAD_TOO_LARGE",
      },
    });
  }

  const statusCode = err.status || err.statusCode || 500;
  console.error("API Error:", err.message);

  const errorPayload = {
    message:
      isProduction && statusCode === 500
        ? "An unexpected internal server error occurred."
        : err.message || "Internal Server Error",
    code: err.code || "SERVER_ERROR",
  };

  if (err.details) {
    errorPayload.details = err.details;
    if (err.details.field) {
      errorPayload.field = err.details.field;
    }
  }

  res.status(statusCode).json({
    error: errorPayload,
  });
});

// Server Initialization
async function startServer() {
  validateRuntimeConfig();
  const uri = process.env.MONGO_URL;
  let dbConnected = false;

  if (uri) {
    try {
      await connectWithRetry(uri);
      dbConnected = true;
      console.log("MongoDB Connected");
    } catch (error) {
      console.error("Database connection failed:", error.message);
      if (isProduction) {
        process.exit(1);
      }
      console.warn(
        "Starting server in degraded mode (DB disconnected) and retrying MongoDB connection in the background..."
      );
      scheduleBackgroundReconnect(uri, () => {
        startAutomationScheduler();
      });
    }
  } else {
    console.warn(
      "Warning: MONGO_URL not provided. Server starting without database connection."
    );
  }

  app.listen(PORT, () => {
    console.log(`ArthSphere Backend running on port ${PORT}`);
    if (dbConnected || !uri) {
      startAutomationScheduler();
    }
  });
}

if (require.main === module) {
  startServer();
}

module.exports = app;
