const mongoose = require("mongoose");
const { Schema } = mongoose;

const RefreshTokenSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: [true, "userId is required for refresh token"],
      index: true,
    },
    tokenHash: {
      type: String,
      required: [true, "tokenHash is required"],
      unique: true,
    },
    familyId: {
      type: String,
      required: [true, "familyId is required"],
      index: true,
    },
    expiresAt: {
      type: Date,
      required: [true, "expiresAt is required"],
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    replacedByHash: {
      type: String,
      default: null,
    },
    ipAddress: {
      type: String,
      trim: true,
      maxlength: 64,
    },
    userAgent: {
      type: String,
      trim: true,
      maxlength: 300,
    },
  },
  {
    timestamps: true,
  }
);

// Automatically expire refresh tokens in MongoDB once expiresAt passes
RefreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = { RefreshTokenSchema };
