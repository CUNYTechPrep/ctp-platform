import { describe, expect, it } from "vitest";

import { readCsvEmails } from "./csv";
import { IMPORT_MAX } from "./schema";

describe("readCsvEmails", () => {
  it("reads the email column of a form's responses, whatever else is there", () => {
    const text = '\uFEFFTimestamp,Name,Email Address\r\n1/4/2027,"Lovelace, Ada",Ada@Example.org\r\n1/5/2027,"Grace ""Amazing"" Hopper",grace@example.org\r\n';
    expect(readCsvEmails(text)).toEqual({ column: "Email Address", emails: ["ada@example.org", "grace@example.org"], repeated: 0, invalid: [] });
  });

  it("prefers the column called Email over one that only mentions email", () => {
    expect(readCsvEmails("Parent email,Email\nparent@example.org,kid@example.org")).toMatchObject({ column: "Email", emails: ["kid@example.org"] });
  });

  it("reads a plain list with no heading, even when an address has the word email in it", () => {
    expect(readCsvEmails("email.me@example.org\nb@example.org")).toMatchObject({ column: null, emails: ["email.me@example.org", "b@example.org"] });
  });

  it("finds the addresses under a heading it doesn't know, and says it left the heading out", () => {
    expect(readCsvEmails("Name,Contact\nAda,ada@example.org")).toEqual({
      column: null,
      emails: ["ada@example.org"],
      repeated: 0,
      invalid: [{ line: 1, value: "Contact" }],
    });
  });

  it("counts repeats, skips blank rows, and names the line of anything it can't use", () => {
    const text = 'email,note\na@example.org,\n\nA@example.org,"two\nlines"\nnot-an-email,x\n,no address\n';
    expect(readCsvEmails(text)).toEqual({
      column: "email",
      emails: ["a@example.org"],
      repeated: 1,
      invalid: [
        { line: 6, value: "not-an-email" },
        { line: 7, value: "" },
      ],
    });
  });

  it("says what is wrong with a file it can't read", () => {
    expect(readCsvEmails(" \n")).toEqual({ error: "This file is empty." });
    expect(readCsvEmails("Name,Phone\nAda,555")).toMatchObject({ error: expect.stringMatching(/heading “Email”/) });
    const many = Array.from({ length: IMPORT_MAX + 1 }, (_, i) => `p${i}@example.org`).join("\n");
    expect(readCsvEmails(many)).toMatchObject({ error: expect.stringMatching(/at most 500/) });
  });
});
