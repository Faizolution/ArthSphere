const mongoose = require("mongoose");
const { ForecastSnapshotSchema } = require("../schemas/ForecastSnapshotSchema");

const ForecastSnapshotModel =
  mongoose.models.ForecastSnapshot ||
  mongoose.model("ForecastSnapshot", ForecastSnapshotSchema);

module.exports = { ForecastSnapshotModel };
