import test from "node:test";
import assert from "node:assert/strict";
import { AppError } from "../server/lib/errors.js";
import { resolveStoredExtraction } from "../server/services/planService.js";
import { makeSamplePdf } from "./samplePdf.js";

test("uses a database extraction without depending on Render's filesystem", async () => {
  const expected = { kind: "pdf", pageCount: 1, pages: [{ page: 1, text: "Stored text" }] };
  const actual = await resolveStoredExtraction({
    storedExtraction: expected,
    extractPath: "server/uploads/teacher/book.pdf.extract.json",
    documentPath: "server/uploads/teacher/book.pdf",
    label: "student book",
    readFile: async () => {
      throw new Error("Persisted extraction should not read the filesystem.");
    },
  });

  assert.deepEqual(actual, expected);
});

test("loads a legacy sidecar so it can be migrated into the database", async () => {
  const expected = { kind: "pdf", pageCount: 1, pages: [{ page: 1, text: "Legacy text" }] };
  const actual = await resolveStoredExtraction({
    extractPath: "server/uploads/teacher/book.pdf.extract.json",
    documentPath: "server/uploads/teacher/book.pdf",
    label: "student book",
    readFile: async (_filename, encoding) => {
      assert.equal(encoding, "utf8");
      return JSON.stringify(expected);
    },
  });

  assert.deepEqual(actual, expected);
});

test("rebuilds a legacy extraction from the source PDF when its sidecar is missing", async () => {
  let reads = 0;
  const actual = await resolveStoredExtraction({
    extractPath: "server/uploads/teacher/book.pdf.extract.json",
    documentPath: "server/uploads/teacher/book.pdf",
    filename: "book.pdf",
    label: "student book",
    readFile: async () => {
      reads += 1;
      if (reads === 1) throw Object.assign(new Error("Missing sidecar"), { code: "ENOENT" });
      return makeSamplePdf();
    },
  });

  assert.equal(actual.kind, "pdf");
  assert.equal(actual.pageCount, 3);
  assert.match(actual.pages[1].text, /A variable stands for a number/);
});

test("returns an actionable error when both a legacy sidecar and source file are gone", async () => {
  await assert.rejects(
    resolveStoredExtraction({
      extractPath: "server/uploads/teacher/book.pdf.extract.json",
      documentPath: "server/uploads/teacher/book.pdf",
      label: "student book",
      readFile: async () => {
        throw Object.assign(new Error("Missing file"), { code: "ENOENT" });
      },
    }),
    (error) => error instanceof AppError && error.status === 409 && /Re-upload/.test(error.message),
  );
});
