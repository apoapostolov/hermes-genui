import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Prose } from "./Prose";

function html(text: string): string {
  return render(<p><Prose text={text} /></p>).container.querySelector("p")!.innerHTML;
}

describe("a note's prose", () => {
  it("draws **bold** bold and *italic* italic", () => {
    expect(html("on the sum *and* on last year's **interest**."))
      .toBe("on the sum <em>and</em> on last year's <strong>interest</strong>.");
    expect(html("*Two words* first")).toBe("<em>Two words</em> first");
  });

  it("leaves stars that are sums, lists or lone marks as written", () => {
    for (const plain of ["2 * 3 * 4 = 24", "5*3*2", "a star * alone", "footnote* here and there*", "* a point"]) {
      expect(html(plain)).toBe(plain);
    }
  });

  it("never reads markup as HTML", () => {
    expect(html("*<b>x</b>*")).toBe("<em>&lt;b&gt;x&lt;/b&gt;</em>");
  });
});
