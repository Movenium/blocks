var assert = require('assert');
var crypto = require('crypto');
var jwt = require('jsonwebtoken');

describe("test jwt block", function() {

    const block = require("../blocks/jwt")
    const Mocker = require("../mocker")

    // throwaway keys generated for this run only
    let first, second, third

    function keyPair() {
        return crypto.generateKeyPairSync("rsa", {
            modulusLength: 3072,
            publicKeyEncoding: {type: "spki", format: "pem"},
            privateKeyEncoding: {type: "pkcs8", format: "pem"},
        })
    }

    function sign(pair, options = {}) {
        return jwt.sign({user: "test"}, pair.privateKey, {algorithm: "RS256", expiresIn: 60, ...options})
    }

    function verify(settings) {
        return (new block(null, null, settings, new Mocker())).run()
    }

    before(function() {
        this.timeout(60000)
        first = keyPair()
        second = keyPair()
        third = keyPair()
    })

    it("accepts a token signed with the primary key", function() {
        const resp = verify({verify: "Bearer " + sign(first), private: first.publicKey})
        assert.equal(resp.user, "test")
    })

    it("accepts a token signed with the second key when private2 is set", function() {
        const resp = verify({verify: sign(second), private: first.publicKey, private2: second.publicKey})
        assert.equal(resp.user, "test")
    })

    it("rejects a token signed with the second key when private2 is not set", function() {
        assert.throws(() => verify({verify: sign(second), private: first.publicKey}), {name: "JsonWebTokenError", message: "invalid signature"})
    })

    it("rejects a token signed with the second key when private2 is empty", function() {
        assert.throws(() => verify({verify: sign(second), private: first.publicKey, private2: ""}), {name: "JsonWebTokenError", message: "invalid signature"})
    })

    it("rethrows the primary error when neither key matches", function() {
        assert.throws(() => verify({verify: sign(third), private: first.publicKey, private2: second.publicKey}), {name: "JsonWebTokenError", message: "invalid signature"})
    })

    it("does not retry an expired token with the second key", function() {
        const token = sign(first, {expiresIn: -10})
        // a non-string second key fails its assertion if it is tried
        assert.throws(() => verify({verify: token, private: first.publicKey, private2: {key: second.publicKey}}), {name: "TokenExpiredError"})
    })

    it("reports expiry for an expired token signed with the second key", function() {
        const token = sign(second, {expiresIn: -10})
        assert.throws(() => verify({verify: token, private: first.publicKey, private2: second.publicKey}), {name: "TokenExpiredError"})
    })

    it("reports nbf for a not-yet-valid token signed with the second key", function() {
        const token = sign(second, {notBefore: 60})
        assert.throws(() => verify({verify: token, private: first.publicKey, private2: second.publicKey}), {name: "NotBeforeError"})
    })

    it("rejects a private2 that is not a string", function() {
        assert.throws(() => verify({verify: sign(second), private: first.publicKey, private2: {key: second.publicKey}}), {name: "AssertionError", message: "jwt private2 must be a string"})
    })

    it("accepts a primary-key token even when private2 is not a string", function() {
        assert.equal(verify({verify: sign(first), private: first.publicKey, private2: {key: second.publicKey}}).user, "test")
    })

    it("accepts a second-key token through a real blocks instance", async function() {
        const Blocks = require("../blocks")
        const Logger = require("../logger")
        const blocks = new Blocks(new Logger(), {})
        const resp = await blocks.run([{jwt: {verify: sign(second), private: first.publicKey, private2: second.publicKey}}])
        assert.equal(resp.user, "test")
    })

    it("rejects an empty algorithms setting", function() {
        assert.throws(() => verify({verify: sign(first), private: first.publicKey, algorithms: ""}), {name: "AssertionError", message: "jwt algorithms must be a non-empty string or array"})
        assert.throws(() => verify({verify: sign(first), private: first.publicKey, algorithms: []}), {name: "AssertionError", message: "jwt algorithms must be a non-empty string or array"})
        assert.throws(() => verify({verify: sign(first), private: first.publicKey, algorithms: [""]}), {name: "AssertionError", message: "jwt algorithms must be a non-empty string or array"})
        assert.throws(() => verify({verify: sign(first), private: first.publicKey, algorithms: [256]}), {name: "AssertionError", message: "jwt algorithms must be a non-empty string or array"})
    })

    it("rethrows the primary error when the second key is of another type", function() {
        const ec = crypto.generateKeyPairSync("ec", {namedCurve: "P-256", publicKeyEncoding: {type: "spki", format: "pem"}})
        assert.throws(() => verify({verify: sign(third), private: first.publicKey, private2: ec.publicKey}), {name: "JsonWebTokenError", message: "invalid signature"})
    })

    it("rethrows the primary error when the second key is not usable key material", function() {
        assert.throws(() => verify({verify: sign(third), private: first.publicKey, private2: "not a key"}), {name: "JsonWebTokenError", message: "invalid signature"})
    })

    it("accepts keys with escaped newlines", function() {
        const escaped = (pem) => pem.replace(/\n/g, "\\n")
        assert.equal(verify({verify: sign(first), private: escaped(first.publicKey)}).user, "test")
        assert.equal(verify({verify: sign(second), private: first.publicKey, private2: escaped(second.publicKey)}).user, "test")
    })

    it("matches a single algorithms string exactly", function() {
        const token = sign(first, {algorithm: "RS512"})
        assert.equal(verify({verify: token, private: first.publicKey, algorithms: "RS512"}).user, "test")
        assert.throws(() => verify({verify: token, private: first.publicKey, algorithms: "RS256"}), {name: "JsonWebTokenError", message: "invalid algorithm"})
    })

    it("does not retry a malformed token", function() {
        // a non-string second key fails its assertion if it is tried
        assert.throws(() => verify({verify: "not.a.token", private: first.publicKey, private2: {key: second.publicKey}}), {name: "JsonWebTokenError", message: "invalid token"})
    })

    it("honours algorithms when given", function() {
        const token = sign(first, {algorithm: "RS512"})
        assert.equal(verify({verify: token, private: first.publicKey}).user, "test")
        assert.equal(verify({verify: token, private: first.publicKey, algorithms: ["RS512"]}).user, "test")
        assert.throws(() => verify({verify: token, private: first.publicKey, private2: first.publicKey, algorithms: ["RS256"]}), {name: "JsonWebTokenError", message: "invalid algorithm"})
    })

    it("honours algorithms for a token signed with the second key", function() {
        const token = sign(second, {algorithm: "RS512"})
        assert.equal(verify({verify: token, private: first.publicKey, private2: second.publicKey, algorithms: ["RS512"]}).user, "test")
        assert.throws(() => verify({verify: token, private: first.publicKey, private2: second.publicKey, algorithms: ["RS256"]}), {name: "JsonWebTokenError", message: "invalid algorithm"})
    })
})
