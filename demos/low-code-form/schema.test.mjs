import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkSchema, compareFields, nextKey, sameValue, validateField, MAX_FIELDS } from "./schema.mjs";
const initial = JSON.parse(readFileSync(new URL("./schema.json", import.meta.url), "utf8"));
const field = { key: "sample", label: "Sample", type: "text", required: false };
test("whitespace and key ordering alone do not replace a form", () => {
  const copy = JSON.parse(JSON.stringify(initial));
  copy.fields[0] = Object.fromEntries(Object.entries(copy.fields[0]).reverse());
  assert.equal(sameValue(initial, copy), true);
  assert.equal(sameValue(initial, { ...copy, title: "Changed" }), false);
  copy.fields.reverse();
  assert.equal(sameValue(initial, copy), false);
});
test("email domains must contain valid nonempty labels", () => {
  const email = { ...field, type: "email" };
  for (const address of ["demo@host..org", "demo@-host.org", "demo@host-.org", "demo@.org", "demo@host.org.", "demo@@host.org"]) {
    assert.notEqual(validateField(email, address), "", address);
  }
  assert.equal(validateField(email, "demo+test@sub-1.example.org"), "");
});
test("default schema validates and returns an independent copy", () => {
  const parsed = checkSchema(initial); parsed.fields[0].label = "Changed"; assert.notEqual(initial.fields[0].label, "Changed");
});
test("missing, duplicate and reserved keys are rejected", () => {
  for (const key of ["", "constructor", "__proto__", "space key", "topic"]) {
    const schema = structuredClone(initial); schema.fields[1].key = key; assert.throws(() => checkSchema(schema));
  }
});
test("unsupported types, versions and excessive fields are rejected", () => {
  assert.throws(() => checkSchema({ ...initial, version: 2 }));
  assert.throws(() => checkSchema({ ...initial, fields: [{ ...field, type: "script" }] }));
  assert.throws(() => checkSchema({ ...initial, fields: Array.from({ length: MAX_FIELDS + 1 }, (_, i) => ({ ...field, key: `f${i}` })) }));
});
test("deleting and adding fields never duplicates a key", () => {
  const fields = [{ key: "field_1" }, { key: "field_3" }]; assert.equal(nextKey(fields), "field_2");
  fields.push({ key: nextKey(fields) }); assert.equal(nextKey(fields), "field_4");
});
test("required whitespace fails while optional blank ignores minLength", () => {
  assert.notEqual(validateField({ ...field, required: true }, "  "), "");
  assert.equal(validateField({ ...field, minLength: 3 }, ""), "");
  assert.notEqual(validateField({ ...field, minLength: 3 }, "ab"), "");
});
test("email and enum checks reject malformed values", () => {
  assert.notEqual(validateField({ ...field, type: "email" }, "name@"), "");
  assert.equal(validateField({ ...field, type: "email" }, "demo@example.org"), "");
  assert.notEqual(validateField(initial.fields[2], "not-listed"), "");
  assert.equal(validateField(initial.fields[2], "review"), "");
});
test("numeric bounds retain zero and reject infinities", () => {
  const number = { ...field, type: "number", required: true, min: 0, max: 10 };
  assert.equal(validateField(number, 0), "");
  for (const value of ["Infinity", "not-a-number", -1, 11]) assert.notEqual(validateField(number, value), "");
});
test("dates validate actual calendar days", () => {
  const date = { ...field, type: "date" };
  assert.equal(validateField(date, "2024-02-29"), "");
  assert.notEqual(validateField(date, "2025-02-29"), "");
  assert.notEqual(validateField(date, "2026-02-31"), "");
});
test("invalid rule ranges and duplicate options are rejected", () => {
  assert.throws(() => checkSchema({ ...initial, fields: [{ ...field, minLength: 5, maxLength: 2 }] }));
  assert.throws(() => checkSchema({ ...initial, fields: [{ ...field, type: "number", min: 5, max: 2 }] }));
  assert.throws(() => checkSchema({ ...initial, fields: [{ ...field, type: "select", options: [{ label: "A", value: "a" }, { label: "B", value: "a" }] }] }));
});
test("length bounds and translated errors are explicit", () => {
  assert.notEqual(validateField({ ...field, maxLength: 2 }, "abc"), "");
  assert.match(validateField({ ...field, required: true }, "", true), /必填/);
});

const checked = (...fields) => checkSchema({ ...initial, fields });
test("select values reject surrounding whitespace but support internal spaces", () => {
  const select = value => ({ ...field, type: "select", options: [{ value, label: "Code review" }] });
  for (const value of [" review", "review ", "\treview\n", "　review"]) {
    assert.throws(() => checked(select(value)), /option/i);
  }
  const choice = checked(select("code review")).fields[0];
  assert.equal(validateField(choice, choice.options[0].value), "");
});
test("only compatible field types accept each family of rules", () => {
  const constraints = [
    [{ min: 0 }, ["number"]],
    [{ max: 10 }, ["number"]],
    [{ minLength: 0 }, ["text", "email", "textarea"]],
    [{ maxLength: 100 }, ["text", "email", "textarea"]],
    [{ options: [{ value: "a", label: "A" }] }, ["select"]]
  ];
  for (const type of ["text", "email", "textarea", "number", "select", "date"]) {
    const base = type === "select" ? initial.fields[2] : { ...field, type };
    for (const [rules, allowed] of constraints) {
      const check = () => checked({ ...base, ...rules });
      if (allowed.includes(type)) assert.doesNotThrow(check);
      else assert.throws(check, undefined, type + ": " + Object.keys(rules)[0]);
    }
  }
});
test("insertion and deletion alone do not reorder retained fields", () => {
  const [topic, contact, format, context] = initial.fields;
  const current = checked(topic, contact, format);
  const next = checked(field, topic, context, format);
  assert.deepEqual(compareFields(current, next), {
    added: ["sample", "context"], removed: ["contact"], changed: [], reordered: false
  });
  assert.deepEqual(compareFields(checked(topic), checked(contact)), {
    added: ["contact"], removed: ["topic"], changed: [], reordered: false
  });
});
test("a move is independent of field edits and input objects are unchanged", () => {
  const [topic, contact, format, context] = initial.fields;
  const current = checked(topic, contact, format, context);
  const next = checked({ ...context, required: true }, { ...topic, label: "Title" }, field, format);
  const original = structuredClone([current, next]);
  assert.deepEqual(compareFields(current, next), {
    added: ["sample"], removed: ["contact"], changed: ["context", "topic"], reordered: true
  });
  assert.deepEqual([current, next], original);
});
test("schema metadata and nested property order are ignored, option order is significant", () => {
  const format = initial.fields[2];
  const current = checked(format);
  const reverseKeys = obj => Object.fromEntries(Object.entries(obj).reverse());
  const next = checked({ ...reverseKeys(format), options: format.options.map(reverseKeys) });
  next.title = "New title";
  assert.deepEqual(compareFields(current, next), { added: [], removed: [], changed: [], reordered: false });
  next.fields[0].options.reverse();
  assert.deepEqual(compareFields(current, next), { added: [], removed: [], changed: ["format"], reordered: false });
});
test("a changed option label and a removed field property are both detected", () => {
  const current = checkSchema(initial), next = checkSchema(initial);
  next.fields[2].options[1].labelZh = "研讨";
  delete next.fields[0].placeholder;
  assert.deepEqual(compareFields(current, next).changed, ["topic", "format"]);
});
