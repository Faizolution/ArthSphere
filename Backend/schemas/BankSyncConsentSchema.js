const mongoose = require("mongoose");
const { Schema } = mongoose;

const CONSENT_STATUSES = [
  "PENDING",
  "ACTIVE",
  "REJECTED",
  "REVOKED",
  "EXPIRED",
  "FAILED",
];

const BankSyncConsentSchema = new Schema(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true,
    },
    provider: {
      type: String,
      default: "PLAID",
      uppercase: true,
      enum: ["PLAID", "SETU_AA"],
      trim: true,
    },
    mode: {
      type: String,
      enum: ["plaid-sandbox", "setu-live", "sandbox-simulated"],
      required: true,
    },
    vua: {
      type: String,
      required: [true, "Account label or VUA is required"],
      trim: true,
      maxlength: 120,
    },
    externalConsentId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    externalAccessToken: {
      type: String,
      trim: true,
      select: false,
    },
    consentUrl: {
      type: String,
      trim: true,
    },
    status: {
      type: String,
      enum: CONSENT_STATUSES,
      default: "PENDING",
      uppercase: true,
    },
    dataRangeFrom: {
      type: Date,
      required: true,
    },
    dataRangeTo: {
      type: Date,
      required: true,
    },
    lastSessionId: {
      type: String,
      trim: true,
    },
    lastSyncedAt: {
      type: Date,
      default: null,
    },
    syncedTxnCount: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

BankSyncConsentSchema.index({ businessId: 1, createdAt: -1 });

module.exports = { BankSyncConsentSchema, CONSENT_STATUSES };
