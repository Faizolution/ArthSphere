const mongoose = require("mongoose");
const { Schema } = mongoose;

const BusinessMembershipSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: [true, "User ID is required for membership"],
      index: true,
    },
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: [true, "Business ID is required for membership"],
      index: true,
    },
    role: {
      type: String,
      enum: {
        values: ["OWNER", "ADMIN", "MEMBER", "VIEWER"],
        message: "Role {VALUE} is not a valid membership role",
      },
      default: "OWNER",
    },
  },
  {
    timestamps: true,
  }
);

// Compound unique index preventing duplicate memberships for the same user and business
BusinessMembershipSchema.index({ userId: 1, businessId: 1 }, { unique: true });

module.exports = { BusinessMembershipSchema };
