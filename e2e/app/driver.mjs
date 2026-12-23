// Helpers for driving the real app through tauri-driver (WebDriver).
import { Builder, By, Key, until } from "selenium-webdriver";

export { By, Key, until };

export async function launch() {
  const driver = await new Builder()
    .usingServer("http://127.0.0.1:4444/")
    .withCapabilities({ browserName: "wry", "tauri:options": { application: process.env.LIMADECK_BIN } })
    .build();
  await driver.manage().setTimeouts({ implicit: 0 });
  return driver;
}

const lit = (s) => (s.includes("'") ? `concat('${s.split("'").join(`', "'", '`)}')` : `'${s}'`);

/** XPath for an element whose own or descendant text contains `text`. */
export const text = (t, tag = "*") => By.xpath(`//${tag}[contains(normalize-space(.), ${lit(t)}) and not(.//${tag}[contains(normalize-space(.), ${lit(t)})])]`);
export const button = (label) =>
  By.xpath(`//button[normalize-space(.)=${lit(label)} or @aria-label=${lit(label)}][not(@disabled)]`);
export const anyButton = (label) => By.xpath(`//button[normalize-space(.)=${lit(label)} or @aria-label=${lit(label)}]`);
export const row = (name) => By.xpath(`//nav[@aria-label='Instances']//button[.//span[normalize-space(.)=${lit(name)}]]`);
export const label = (l) => By.xpath(`//input[@aria-label=${lit(l)}]`);

export async function waitFor(driver, locator, timeout = 10_000, what = String(locator)) {
  try {
    // Found and visible in one check: an element React replaces between the
    // two is looked up again, not reported as stale.
    return await driver.wait(async () => {
      try {
        const [el] = await driver.findElements(locator);
        return el && (await el.isDisplayed()) ? el : null;
      } catch (e) {
        if (e.name === "StaleElementReferenceError") return null;
        throw e;
      }
    }, timeout);
  } catch (e) {
    const body = await driver.executeScript("return document.body.innerText").catch(() => "?");
    throw new Error(`Timed out after ${timeout} ms waiting for ${what}\n--- page text ---\n${body.slice(0, 3000)}`, { cause: e });
  }
}

export async function waitGone(driver, locator, timeout = 10_000) {
  await driver.wait(async () => (await driver.findElements(locator)).length === 0, timeout, `still present: ${locator}`);
}

/**
 * The element's rendered text. WebKitWebDriver's getText() leaves out spans
 * with overflow hidden (the detail rows' values), so read innerText instead.
 */
export const textOf = (driver, el) => driver.executeScript("return arguments[0].innerText", el);

export async function waitText(driver, locator, re, timeout = 10_000) {
  let last = "";
  try {
    await driver.wait(async () => {
      const els = await driver.findElements(locator);
      if (!els.length) return false;
      last = await textOf(driver, els[0]);
      return re.test(last);
    }, timeout);
  } catch (e) {
    throw new Error(`Timed out after ${timeout} ms: ${locator} text ${JSON.stringify(last)} !~ ${re}`, { cause: e });
  }
}

/** Waits for the built-in terminal's text (its buffer; the canvas has none) to match. */
export async function waitTerminal(driver, name, re, timeout = 10_000) {
  let last = "";
  try {
    await driver.wait(async () => {
      last = await driver.executeScript("return window.__terminalText ? window.__terminalText(arguments[0]) : ''", name);
      return re.test(last);
    }, timeout);
  } catch (e) {
    throw new Error(`Timed out after ${timeout} ms: terminal for ${name} !~ ${re}\n--- terminal ---\n${last.slice(-1500)}`, { cause: e });
  }
}

/**
 * Answers the app's next native file dialogs with `path`. WebDriver can't drive
 * the dialog itself; every other call still goes to the real backend.
 */
export const answerFileDialog = (driver, path) =>
  driver.executeScript(
    `const real = (window.__realFetch ??= window.fetch);
     window.fetch = (url, init) =>
       decodeURIComponent(String(url)).endsWith("plugin:dialog|open")
         ? Promise.resolve(new Response(JSON.stringify(arguments[0]), { headers: { "Content-Type": "application/json", "Tauri-Response": "ok" } }))
         : real.call(window, url, init);`,
    path,
  );

export async function click(driver, locator, timeout = 10_000) {
  const el = await waitFor(driver, locator, timeout);
  await driver.wait(until.elementIsEnabled(el), timeout);
  await el.click();
  return el;
}

/** Replaces an input's value (React-controlled inputs need real key events). */
export async function fill(driver, locator, value) {
  const el = await waitFor(driver, locator);
  await el.click();
  await el.sendKeys(Key.chord(Key.CONTROL, "a"), Key.BACK_SPACE);
  await el.sendKeys(String(value));
  return el;
}
