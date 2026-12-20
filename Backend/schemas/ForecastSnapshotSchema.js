const mongoose = require("mongoose");
const { Schema } = mongoose;

const SnapshotWeekSchema = new Schema(
  {
    weekNumber: { type: Number, required: true },
    weekStart: { type: String, required: true },
    weekEnd: { type: String, required: true },
    p10ClosingPaise: { type: Number, required: true },
    p50ClosingPaise: { type: Number, required: true },
    p90ClosingPaise: { type: Number, required: true },
  },
  { _id: false }
);

const ForecastSnapshotSchema = new Schema(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true,
    },
    asOfDate: {
      type: Date,
      required: true,
    },
    engine: {
      type: String,
      required: true,
    },
    safetyThresholdPaise: {
      type: Number,
      required: true,
    },
    weeks: {
      type: [SnapshotWeekSchema],
      required: true,
    },
  },
  { timestamps: true }
);

ForecastSnapshotSchema.index({ businessId: 1, asOfDate: -1 });

module.exports = { ForecastSnapshotSchema };
