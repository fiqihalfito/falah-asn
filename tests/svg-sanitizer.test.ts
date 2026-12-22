import { describe, expect, test } from "bun:test";
import { sanitizeSvgServer } from "~/lib/svg-sanitizer";

describe("svg-sanitizer", () => {
  test("allows clean geometric figural SVG with currentColor", () => {
    const input = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100"><circle cx="50" cy="50" r="30" fill="none" stroke="currentColor" stroke-width="3"/><polygon points="50,20 70,70 30,70" fill="currentColor"/></svg>`;
    const res = sanitizeSvgServer(input);
    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(res.sanitized).toContain("<circle");
      expect(res.sanitized).toContain("<polygon");
      expect(res.warnings.length).toBe(0);
    }
  });

  test("rejects <script> and <foreignObject> tags", () => {
    expect(
      sanitizeSvgServer(`<svg><script>alert(1)</script><circle cx="10" cy="10" r="5"/></svg>`)
        .valid,
    ).toBe(false);
    expect(
      sanitizeSvgServer(`<svg><foreignObject><div>xss</div></foreignObject></svg>`).valid,
    ).toBe(false);
  });

  test("strips onload/onclick handlers even when no safe attrs exist", () => {
    const res = sanitizeSvgServer(`<svg onload="alert(1)"><rect onclick="evil()" x="0" y="0" width="10" height="10"/></svg>`);
    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(res.sanitized.toLowerCase()).not.toContain("onload");
      expect(res.sanitized.toLowerCase()).not.toContain("onclick");
      expect(res.sanitized.toLowerCase()).not.toContain("alert(");
    }
  });

  test("rejects non-svg root markup", () => {
    expect(sanitizeSvgServer(`<img src=x onerror=alert(1)>`).valid).toBe(false);
  });
});
