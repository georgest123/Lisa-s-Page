import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { toE164Phone } from "./phone";

describe("toE164Phone", () => {
  it("normalises UK mobiles starting with 0", () => {
    assert.equal(toE164Phone("07712 345678"), "+447712345678");
    assert.equal(toE164Phone("07712345678"), "+447712345678");
    assert.equal(toE164Phone("07-712-345-678"), "+447712345678");
  });

  it("accepts already-E.164 UK numbers", () => {
    assert.equal(toE164Phone("+447712345678"), "+447712345678");
    assert.equal(toE164Phone("00447712345678"), "+447712345678");
    assert.equal(toE164Phone("447712345678"), "+447712345678");
  });

  it("accepts 10-digit mobiles without a leading 0", () => {
    assert.equal(toE164Phone("7712345678"), "+447712345678");
  });

  it("accepts UK landlines", () => {
    assert.equal(toE164Phone("01908 587833"), "+441908587833");
  });

  it("returns null for missing or invalid values", () => {
    assert.equal(toE164Phone(null), null);
    assert.equal(toE164Phone(""), null);
    assert.equal(toE164Phone("   "), null);
    assert.equal(toE164Phone("123"), null);
    assert.equal(toE164Phone("not-a-number"), null);
  });
});
