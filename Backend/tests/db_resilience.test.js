const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const dns = require("dns");
const mongoose = require("mongoose");

const {
  connectWithRetry,
  isSrvDnsError,
} = require("../utils/dbConnection");

describe("Database Connection Resilience", () => {
  it("identifies SRV and DNS errors accurately", () => {
    assert.equal(
      isSrvDnsError(new Error("querySrv ECONNREFUSED _mongodb._tcp.cluster.mongodb.net")),
      true
    );
    assert.equal(
      isSrvDnsError(Object.assign(new Error("connect failed"), { code: "ETIMEOUT" })),
      true
    );
    assert.equal(
      isSrvDnsError(new Error("connection <monitor> to 159.41.188.57:27017 closed")),
      false
    );
  });

  it("retries transient monitor errors and succeeds with IPv4 preference", async () => {
    const originalConnect = mongoose.connect;
    let calls = 0;
    let capturedOptions = null;

    mongoose.connect = async (_uri, options) => {
      calls += 1;
      capturedOptions = options;
      if (calls === 1) {
        throw new Error("connection <monitor> to 159.41.188.57:27017 closed");
      }
      return mongoose;
    };

    try {
      const result = await connectWithRetry("mongodb+srv://example.mongodb.net/", {
        maxAttempts: 3,
        retryDelayMs: 10,
      });

      assert.equal(result.connected, true);
      assert.equal(result.attempt, 2);
      assert.equal(capturedOptions.family, 4);
    } finally {
      mongoose.connect = originalConnect;
    }
  });

  it("switches to public DNS fallback on querySrv failure and retries", async () => {
    const originalConnect = mongoose.connect;
    const originalSetServers = dns.setServers;
    let calls = 0;
    let dnsFallbackServers = null;

    dns.setServers = (servers) => {
      dnsFallbackServers = servers;
    };

    mongoose.connect = async () => {
      calls += 1;
      if (calls === 1) {
        throw new Error("querySrv ECONNREFUSED _mongodb._tcp.zerodhaclone.efkukdb.mongodb.net");
      }
      return mongoose;
    };

    try {
      const result = await connectWithRetry("mongodb+srv://example.mongodb.net/", {
        maxAttempts: 2,
        retryDelayMs: 10,
      });

      assert.equal(result.connected, true);
      assert.equal(result.switchedToPublicDns, true);
      assert.deepEqual(dnsFallbackServers, ["8.8.8.8", "1.1.1.1", "8.8.4.4"]);
    } finally {
      mongoose.connect = originalConnect;
      dns.setServers = originalSetServers;
    }
  });
});
