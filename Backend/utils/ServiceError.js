/**
 * Standardized domain and service error class compatible with Backend/index.js
 * centralized Express error middleware.
 */
class ServiceError extends Error {
  /**
   * @param {string} message - Human-readable error explanation
   * @param {string} code - Machine-readable error code (e.g., "OVERPAYMENT_REJECTED")
   * @param {number} [status=400] - HTTP status code
   * @param {Object} [details] - Optional structured diagnostic metadata
   */
  constructor(message, code = "SERVICE_ERROR", status = 400, details = undefined) {
    super(message);
    this.name = "ServiceError";
    this.code = code;
    this.status = status;
    this.statusCode = status;
    if (details !== undefined) {
      this.details = details;
    }
  }
}

module.exports = { ServiceError };
