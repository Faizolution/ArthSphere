const mongoose = require("mongoose");
const { RefreshTokenSchema } = require("../schemas/RefreshTokenSchema");

const RefreshTokenModel =
  mongoose.models.RefreshToken ||
  mongoose.model("RefreshToken", RefreshTokenSchema);

module.exports = {
  RefreshTokenModel,
  RefreshToken: RefreshTokenModel,
};
