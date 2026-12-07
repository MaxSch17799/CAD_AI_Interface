import { it, expect } from "vitest";
import {
  capturePeliAgreement,
  gatedCadUrl,
} from "../apps/desktop/main/download-agreement";
const source = "https://business.pelican.com/us/en/resources/downloads",
  file = "https://business.pelican.com/storage/docs/cad/air/1607/1607_step.zip";
function html(extra = "") {
  return Buffer.from(
    `<section id="cad-terms-section"><h2>Confidential Information Terms and Conditions</h2><p>${"Complete manufacturer terms. ".repeat(20)}${extra}</p><input type="checkbox" id="cad-terms-checkbox"><label>I acknowledge that I/my company am/is bound to this agreement.</label><button id="cad-confirm-button">Download</button></section><div id="cad-downloads-content"><a href="${file}">1607 STEP</a></div>`,
  );
}
it("captures complete actual terms and pins the exact listed manufacturer action", () => {
  const action = capturePeliAgreement(html(), source, file);
  expect(action.terms).toContain("Complete manufacturer terms.");
  expect(action.state).toBe("pending");
  expect(action.downloadUrl).toBe(file);
  expect(action.termsSha256).not.toBe(
    capturePeliAgreement(html("Changed terms"), source, file).termsSha256,
  );
  expect(() =>
    capturePeliAgreement(html(), source, file.replace("1607_step", "another")),
  ).toThrow(/not listed/);
  expect(() =>
    capturePeliAgreement(
      html(),
      source.replace("business.pelican.com", "example.com"),
      file,
    ),
  ).toThrow();
  expect(() =>
    capturePeliAgreement(Buffer.from("<html>Login</html>"), source, file),
  ).toThrow(/workflow changed/);
  expect(gatedCadUrl(file)).toBe(true);
  expect(gatedCadUrl("https://media.peli.com/docs/catalogs/public.pdf")).toBe(
    false,
  );
});
