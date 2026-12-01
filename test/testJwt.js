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
        // a broken second key would raise a different error if it were tried
        assert.throws(() => verify({verify: token, private: first.publicKey, private2: "not a key"}), {name: "TokenExpiredError"})
    })

    it("reports expiry for an expired token signed with the second key", function() {
        const token = sign(second, {expiresIn: -10})
        assert.throws(() => verify({verify: token, private: first.publicKey, private2: second.publicKey}), {name: "TokenExpiredError"})
    })

    it("does not retry a malformed token", function() {
        assert.throws(() => verify({verify: "not.a.token", private: first.publicKey, private2: "not a key"}), {name: "JsonWebTokenError", message: "invalid token"})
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
