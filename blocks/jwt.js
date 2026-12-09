'use strict';
var block = require('./block');
var jwt = require('jsonwebtoken');
var assert = require("assert")

class _block extends block {
    run() {
        if (this.exists("verify")) {
            assert(this.get("verify", null), "cannot verify null jwt")
            const token = this.get("verify").startsWith("Bearer ") ? this.get("verify").substring(7) : this.get("verify")

            // algorithms is optional; without it jsonwebtoken picks the allowed algorithms from the key type.
            // A single string is wrapped so jsonwebtoken matches it exactly, not as a substring.
            const algorithms = this.get("algorithms", null)
            const isAlgorithm = (value) => typeof value === "string" && value !== ""
            assert(algorithms === null || (Array.isArray(algorithms) ? algorithms.length > 0 && algorithms.every(isAlgorithm) : isAlgorithm(algorithms)), "jwt algorithms must be a non-empty string or array")
            const options = algorithms === null ? undefined : {algorithms: Array.isArray(algorithms) ? algorithms : [algorithms]}

            // if we are mocking do not call jwt.verify because it will result "token expired"
            if (this.mocker.mode === "mock") return this.mocker.mockValue(null, token)

            const decoded_jwt = this.verifyWithKeys(token, options)
            return this.mocker.mockValue(decoded_jwt, token)
        }
    }

    // "private" and "private2" hold public keys; the names follow the original "private" setting.
    // private2 is an optional second key for rotation. It is tried only when the primary key
    // rejects the signature; expiry, nbf, malformed and algorithm errors are thrown as they are.
    verifyWithKeys(token, options) {
        const primary = this.get("private")
        assert(typeof primary === "string", "jwt private must be a string")

        try {
            return jwt.verify(token, primary.replace(/\\n/g, "\n"), options)
        }
        catch (primaryError) {
            const isSignatureError = primaryError instanceof jwt.JsonWebTokenError && primaryError.message === "invalid signature"
            const second = this.get("private2", null)
            if (!isSignatureError || second === null || second === "") throw primaryError
            // checked only here, so a misconfigured private2 never rejects a token the primary key accepts
            assert(typeof second === "string", "jwt private2 must be a string")

            try {
                return jwt.verify(token, second.replace(/\\n/g, "\n"), options)
            }
            catch (secondError) {
                // expiry and nbf are checked only after the signature verifies, so for those the second
                // key matched and its error is the real one. Any other error (signature mismatch, a key
                // of another type, unusable key material) means the second key did not match.
                if (secondError instanceof jwt.TokenExpiredError || secondError instanceof jwt.NotBeforeError) throw secondError
                throw primaryError
            }
        }
    }
}

module.exports = _block;
