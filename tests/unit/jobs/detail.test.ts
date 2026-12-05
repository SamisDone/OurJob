import { describe, expect, it } from "vitest";
import { jobHistory } from "@/lib/jobs/detail";

const now = new Date("2026-12-05T08:00:00Z");
const d = (iso: string) => new Date(iso);

describe("jobHistory", () => {
  it("starts with when the search found the job", () => {
    const h = jobHistory(
      { firstSeenAt: d("2026-12-01T01:00:00Z"), status: "new", statusChangedAt: null, closedAt: null, tailorings: [] },
      now,
      "UTC",
    );
    expect(h).toEqual([{ at: "1 December 2026", text: "Found by the daily search" }]);
  });

  it("orders status changes, tailorings and closing by time, with links to each tailored CV", () => {
    const h = jobHistory(
      {
        firstSeenAt: d("2026-12-01T01:00:00Z"),
        status: "applied",
        statusChangedAt: d("2026-12-04T10:00:00Z"),
        closedAt: d("2026-12-05T01:00:00Z"),
        tailorings: [
          { id: "t1", createdAt: d("2026-12-02T09:00:00Z"), score: 78 },
          { id: "t2", createdAt: d("2026-12-03T09:00:00Z"), score: null },
        ],
      },
      now,
      "UTC",
    );
    expect(h.map((e) => e.text)).toEqual([
      "Found by the daily search",
      "CV tailored, estimated ATS match 78",
      "CV tailored",
      "Moved to Applied in the tracker",
      "Posting closed",
    ]);
    expect(h[1].href).toBe("/tailor/t1");
  });

  it("does not list a future close date, which only says when the listing expires", () => {
    const h = jobHistory(
      {
        firstSeenAt: d("2026-12-01T01:00:00Z"),
        status: "saved",
        statusChangedAt: d("2026-12-02T01:00:00Z"),
        closedAt: d("2027-01-01T00:00:00Z"),
        tailorings: [],
      },
      now,
      "UTC",
    );
    expect(h.map((e) => e.text)).toEqual(["Found by the daily search", "Saved"]);
  });

  it("dates events in his time zone", () => {
    const h = jobHistory(
      { firstSeenAt: d("2026-12-01T20:00:00Z"), status: "new", statusChangedAt: null, closedAt: null, tailorings: [] },
      now,
      "Asia/Dhaka",
    );
    expect(h[0].at).toBe("2 December 2026");
  });
});
