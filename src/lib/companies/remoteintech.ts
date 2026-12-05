import { gunzipSync } from "node:zlib";
import type { PoliteClient } from "@/lib/http/polite";

/**
 * The remoteintech/remote-jobs directory (docs/JOB_SOURCES.md section 6,
 * ISC license): one Markdown file per company in src/companies/, with YAML
 * frontmatter (title, slug, website, careers_url, region, remote_policy,
 * company_size). Read from one tarball of the main branch, not one request
 * per file. Coded against tests/fixtures/companies/remoteintech-sample.tgz,
 * three real files from 2026-12-05.
 */

export const REMOTEINTECH_TARBALL = "https://codeload.github.com/remoteintech/remote-jobs/tar.gz/refs/heads/main";
export const REMOTEINTECH_REPO = "https://github.com/remoteintech/remote-jobs";

export type DirectoryCompany = {
  name: string;
  slug: string;
  website: string | null;
  careersUrl: string | null;
  region: string | null;
  remotePolicy: string | null;
};

/** Regular files in a tar archive (ustar, GNU long names and pax path headers), by path. */
export function* readTar(tar: Uint8Array): Generator<{ path: string; body: Uint8Array }> {
  const text = new TextDecoder();
  const field = (off: number, len: number) => {
    const raw = tar.subarray(off, off + len);
    const end = raw.indexOf(0);
    return text.decode(end === -1 ? raw : raw.subarray(0, end));
  };
  let longPath: string | null = null;
  for (let off = 0; off + 512 <= tar.length;) {
    if (tar[off] === 0) break; // the zero blocks at the end
    const name = field(off, 100);
    const size = parseInt(field(off + 124, 12).trim() || "0", 8);
    const type = String.fromCharCode(tar[off + 156] || 48);
    const prefix = field(off + 257, 6) === "ustar" ? field(off + 345, 155) : "";
    const body = tar.subarray(off + 512, off + 512 + size);
    off += 512 + Math.ceil(size / 512) * 512;
    if (type === "x") {
      // pax: "<len> path=<value>\n" records; only the path matters here.
      const m = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(text.decode(body));
      if (m) longPath = m[1];
      continue;
    }
    if (type === "L") {
      longPath = text.decode(body).replace(/\0+$/, "");
      continue;
    }
    if (type === "g") continue;
    const path = longPath ?? (prefix ? `${prefix}/${name}` : name);
    longPath = null;
    if (type === "0" || type === "7") yield { path, body };
  }
}

/** The flat `key: value` lines of a YAML frontmatter block; lists and nested values are skipped. */
export function frontmatter(md: string): Record<string, string> {
  const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(md.replace(/^﻿/, ""));
  const out: Record<string, string> = {};
  if (!block) return out;
  for (const line of block[1].split(/\r?\n/)) {
    const m = /^([A-Za-z_][\w-]*):[ \t]*(.*?)\s*$/.exec(line);
    if (!m || !m[2]) continue;
    let v = m[2];
    if (/^".*"$/.test(v)) v = v.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
    else if (/^'.*'$/.test(v)) v = v.slice(1, -1).replace(/''/g, "'");
    out[m[1]] = v.trim();
  }
  return out;
}

const httpOrNull = (v: string | undefined) => (v && /^https?:\/\/[^\s]+$/i.test(v) ? v : null);

/** The companies in a directory tarball (gzip), in file order. Files without a title are skipped. */
export function parseDirectory(tgz: Uint8Array): DirectoryCompany[] {
  const out: DirectoryCompany[] = [];
  const text = new TextDecoder();
  for (const { path, body } of readTar(gunzipSync(tgz))) {
    const m = /^[^/]+\/src\/companies\/([^/]+)\.md$/.exec(path);
    if (!m) continue;
    const fm = frontmatter(text.decode(body));
    const name = fm.title?.replace(/[\s<>]+$/, "").trim(); // "AlphaSights>" in the directory
    if (!name) continue;
    out.push({
      name,
      slug: fm.slug || m[1],
      website: httpOrNull(fm.website),
      careersUrl: httpOrNull(fm.careers_url),
      region: fm.region || null,
      remotePolicy: fm.remote_policy || null,
    });
  }
  return out;
}

export async function fetchDirectory(http: PoliteClient): Promise<DirectoryCompany[]> {
  return parseDirectory(await http.getBytes(REMOTEINTECH_TARBALL));
}
