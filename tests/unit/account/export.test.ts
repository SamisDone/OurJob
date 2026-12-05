import { describe, expect, it } from "vitest";
import { buildExport, type ExportRows } from "@/lib/account/export";

const t = new Date("2026-12-01T10:00:00Z");
const now = new Date("2026-12-05T10:00:00Z");

const rows = (over: Partial<ExportRows> = {}): ExportRows =>
  ({
    user: {
      id: "u1",
      email: "nadia@example.com",
      name: "Nadia Chowdhury",
      displayName: null,
      image: null,
      timezone: "Asia/Dhaka",
      country: "BD",
      tailorModel: "standard",
      geminiKeyEnc: "v1.iv.tag.SECRET-CIPHERTEXT",
      geminiKeyHint: "x9Qz",
      geminiKeyAddedAt: t,
      createdAt: t,
      updatedAt: t,
    },
    sources: [
      {
        id: "s1",
        userId: "u1",
        kind: "cv_pdf",
        originalFilename: "nadia.pdf",
        fileBytes: Buffer.from("%PDF-RAW-BYTES"),
        extractedText: "Nadia Chowdhury, backend engineer",
        meta: {},
        fetchedAt: null,
        createdAt: t,
        updatedAt: t,
      },
    ],
    profiles: [],
    preferences: null,
    matches: [],
    tailorings: [],
    ...over,
  }) as ExportRows;

describe("buildExport", () => {
  it("never carries the Gemini key or the uploaded file bytes", () => {
    const text = JSON.stringify(buildExport(rows(), now));
    expect(text).not.toContain("SECRET-CIPHERTEXT");
    expect(text).not.toContain("PDF-RAW-BYTES");
    expect(text).not.toContain("fileBytes");
  });

  it("says a key is saved and which one", () => {
    expect(buildExport(rows(), now).account.geminiKey).toEqual({
      saved: true,
      endsWith: "x9Qz",
      addedAt: "2026-12-01T10:00:00.000Z",
    });
  });

  it("keeps the extracted text of each source and dates everything as ISO strings", () => {
    const out = buildExport(rows(), now);
    expect(out.exportedAt).toBe("2026-12-05T10:00:00.000Z");
    expect(out.profileSources[0]).toMatchObject({
      kind: "cv_pdf",
      originalFilename: "nadia.pdf",
      extractedText: "Nadia Chowdhury, backend engineer",
      addedAt: "2026-12-01T10:00:00.000Z",
    });
  });

  it("names what it leaves out", () => {
    expect(buildExport(rows(), now).leftOut).toHaveLength(3);
  });
});
