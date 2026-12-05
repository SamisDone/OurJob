import { describe, expect, it } from "vitest";
import { detectAtsFromUrl } from "@/lib/sources/detect";

describe("detectAtsFromUrl", () => {
  it.each([
    ["https://boards.greenhouse.io/gitlab/jobs/123", { ats: "greenhouse", slug: "gitlab" }],
    ["https://job-boards.greenhouse.io/remotecom/jobs/7778863003", { ats: "greenhouse", slug: "remotecom" }],
    ["https://job-boards.eu.greenhouse.io/acme", { ats: "greenhouse", slug: "acme" }],
    ["https://boards.greenhouse.io/embed/job_board?for=figma", { ats: "greenhouse", slug: "figma" }],
    ["https://jobs.lever.co/spotify/abc-123/apply", { ats: "lever", slug: "spotify" }],
    ["https://jobs.ashbyhq.com/linear/5f1c?utm_source=hn", { ats: "ashby", slug: "linear" }],
    ["https://apply.workable.com/huggingface/j/81B46579FE", { ats: "workable", slug: "huggingface" }],
    ["https://jobs.smartrecruiters.com/Jitterbit/744000152542139-java", { ats: "smartrecruiters", slug: "Jitterbit" }],
    ["https://careers.smartrecruiters.com/SmartRecruiters", { ats: "smartrecruiters", slug: "SmartRecruiters" }],
    ["https://bunq.recruitee.com/o/product-owner", { ats: "recruitee", slug: "bunq" }],
  ])("%s", (url, board) => {
    expect(detectAtsFromUrl(url)).toEqual(board);
  });

  it.each([
    "https://apply.workable.com/j/81B46579FE",
    "https://jobs.eu.lever.co/acme/1",
    "https://boards.greenhouse.io/embed/job_board",
    "https://www.recruitee.com/careers",
    "https://acme.com/careers",
    "https://news.ycombinator.com/item?id=1",
    "mailto:jobs@acme.com",
    "not a url",
  ])("%s is not a supported board", (url) => {
    expect(detectAtsFromUrl(url)).toBeNull();
  });
});
