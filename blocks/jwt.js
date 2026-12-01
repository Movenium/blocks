'use strict';
var block = require('./block');
var jwt = require('jsonwebtoken');
var assert = require("assert")

class _block extends block {
    run() {
        if (this.exists("verify")) {
            assert(this.get("verify", null), "cannot verify null jwt")
            const token = this.get("verify").startsWith("Bearer ") ? this.get("verify").substring(7) : this.get("verify")

            // if we are mocking do not call jwt.verify because it will result "token expired"
            if (this.mocker.mode === "mock") return this.mocker.mockValue(null, token)

            // algorithms is optional; without it jsonwebtoken picks the allowed algorithms from the key type
            const options = this.exists("algorithms") ? {algorithms: this.get("algorithms")} : undefined

            const decoded_jwt = this.verifyWithKeys(token, options)
            return this.mocker.mockValue(decoded_jwt, token)
        }
    }

    // "private" and "private2" hold public keys; the names follow the original "private" setting.
    // private2 is an optional second key for rotation. It is tried only when the primary key
    // rejects the signature; expiry, nbf, malformed and algorithm errors are thrown as they are.
    verifyWithKeys(token, options) {
        try {
            return jwt.verify(token, this.get("private").replace(/\n/g, "\n"), options)
        }
        catch (primaryError) {
            const second = this.get("private2", null)
            const isSignatureError = primaryError instanceof jwt.JsonWebTokenError && primaryError.message === "invalid signature"
            if (!isSignatureError || typeof second !== "string" || second === "") throw primaryError

            try {
                return jwt.verify(token, second.replace(/\n/g, "\n"), options)
            }
            catch (secondError) {
                // the second key matched the signature, so its error (for example expiry) is the real one
                if (secondError instanceof jwt.JsonWebTokenError && secondError.message === "invalid signature") throw primaryError
                throw secondError
            }
        }
    }
}

module.exports = _block;
