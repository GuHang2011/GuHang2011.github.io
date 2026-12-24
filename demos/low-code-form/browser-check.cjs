// Optional browser check. See README for the local server and Playwright setup.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

async function run() {
  const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || undefined});
  try {
    const page = await browser.newPage({locale: "zh-CN", reducedMotion: "reduce"});
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const url = process.argv[2] || "http://127.0.0.1:8000/demos/low-code-form/";
    await page.goto(url);
    await page.waitForSelector("#field-topic");
    await page.fill("#field-topic", "表单测试");
    await page.fill("#field-contact", "name@example..org");
    await page.selectOption("#field-format", "review");
    await page.click(".form-submit");
    assert.equal(await page.getAttribute("#field-contact", "aria-invalid"), "true");
    await page.click("#show-json");
    const current = JSON.parse(await page.inputValue("#schema-json"));
    await page.fill("#schema-json", JSON.stringify(current));
    assert.equal(await page.isDisabled("#apply-json"), true);
    await page.click("#discard-json");
    assert.equal(await page.inputValue("#field-topic"), "表单测试");
    await page.click("#example-invalid");
    const invalid = await page.inputValue("#schema-json");
    assert.equal(await page.isDisabled("#apply-json"), true);
    await page.click("#show-fields");
    assert.equal(await page.isDisabled("#add-field"), true);
    await page.click('[data-language="en"]');
    await page.click("#back-to-draft");
    assert.equal(await page.inputValue("#schema-json"), invalid);
    await page.click("#discard-json");
    assert.equal(await page.inputValue("#field-topic"), "表单测试");

    await page.click("#example-count");
    await page.click("#apply-json");
    const ids = await page.locator("[id]").evaluateAll(nodes => nodes.map(node => node.id));
    assert.equal(new Set(ids).size, ids.length, "Duplicate page ID");
    await page.click('label[for="field-count"]');
    assert.equal(await page.evaluate(() => document.activeElement.id), "field-count");
    for (const [value, expected] of [["", "error"], ["0", "success"], ["-1", "error"]]) {
      await page.fill("#field-count", value);
      await page.click('#dynamic-form [type="submit"]');
      assert.equal(await page.getAttribute("#form-result", "data-tone"), expected);
    }
    assert.deepEqual(errors, []);
    console.log("Passed: draft protection, unique IDs, label focus, blank, zero and negative count.");
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
