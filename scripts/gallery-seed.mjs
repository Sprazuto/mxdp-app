#!/usr/bin/env node
// gallery-seed.mjs — demo albums + foto kegiatan resmi untuk galeri
// (migration 21). Uploads the license-free activity photos already shipped
// in scripts/photos-src into the matching storage bucket, then inserts
// gallery_albums + gallery_photos rows tagged seed_tag='gallery-seed-2026'
// so `clean` can remove them selectively.
//
// Usage:
//   node scripts/gallery-seed.mjs seed    — create demo albums + upload photos
//   node scripts/gallery-seed.mjs status  — report seeded rows
//   node scripts/gallery-seed.mjs clean   — delete seeded albums (+ objects)
//
// Idempotent: seed skips an album whose seed_tag marker already exists.
// Config: NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from env or
// .env.local / MXDP_ENV_FILE. Runs through the service role — never prints
// credentials.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PHOTOS_DIR = join(ROOT, "scripts", "photos-src");
const SEED_TAG = "gallery-seed-2026";

function loadDotenv(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined)
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadDotenv(process.env.MXDP_ENV_FILE ?? join(ROOT, ".env.local"));

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}
const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const ALBUMS = [
  {
    title: "Bermain & Berkarya Bersama",
    event_date: "2026-12-18",
    description:
      "Dokumentasi kegiatan bermain dan berkarya anak-anak — bermain di taman luar ruang, membaca buku cerita, bereksperimen dengan warna, dan menyusun balok edukasi.",
    visibility: "public",
    bucket: "gallery-public",
    photos: [
      { file: "flickr-a2e51591-playground.jpg", caption: "Bermain aktif di taman luar ruang", width: 1024, height: 720 },
      { file: "flickr-f3129734-books.jpg", caption: "Pojok baca dan buku cerita bergambar", width: 1023, height: 649 },
      { file: "unsplash-1503454537195-1dcabb73ffb9.jpg", caption: "Bereksperimen dengan cat dan warna", width: 1600, height: 2409 },
      { file: "unsplash-1587654780291-39c9404d746b.jpg", caption: "Menyusun balok edukasi berwarna", width: 1600, height: 1067 },
      { file: "unsplash-1567746455504-cb3213f8f5b8.jpg", caption: "Ruang kelas yang terang dan ramah anak", width: 1600, height: 1067 },
    ],
  },
  {
    title: "Rutinitas Harian di Sekolah",
    event_date: "2026-12-15",
    description:
      "Momen rutinitas harian anak-anak: mencuci tangan, makan bersama, dan beristirahat — membangun kemandirian dan kebiasaan baik setiap hari.",
    visibility: "orang_tua",
    bucket: "gallery-parents",
    photos: [
      { file: "flickr-81e3eb64-handwash.jpg", caption: "Cuci tangan sebelum beraktivitas", width: 768, height: 1024 },
      { file: "flickr-ce1ae76b-snack.jpg", caption: "Makan bersama di meja", width: 1024, height: 768 },
      { file: "flickr-d24dde17-nap.jpg", caption: "Waktu istirahat siang", width: 1024, height: 683 },
    ],
  },
];

async function seededAlbums() {
  const { data, error } = await supabase
    .from("gallery_albums")
    .select("id, title, visibility")
    .eq("seed_tag", SEED_TAG);
  if (error) throw new Error(`albums read failed: ${error.message}`);
  return data ?? [];
}

async function seed() {
  const existing = await seededAlbums();
  for (const def of ALBUMS) {
    if (existing.some((a) => a.title === def.title)) {
      console.log(`skip  ${def.title} (already seeded)`);
      continue;
    }
    const { data: album, error: albumError } = await supabase
      .from("gallery_albums")
      .insert({
        title: def.title,
        event_date: def.event_date,
        description: def.description,
        visibility: def.visibility,
        seed_tag: SEED_TAG,
      })
      .select("id")
      .single();
    if (albumError) throw new Error(`album insert failed: ${albumError.message}`);

    let coverId = null;
    for (const [index, photo] of def.photos.entries()) {
      const photoId = crypto.randomUUID();
      const path = `${album.id}/${photoId}.jpg`;
      const bytes = readFileSync(join(PHOTOS_DIR, photo.file));
      const upload = await supabase.storage
        .from(def.bucket)
        .upload(path, bytes, { contentType: "image/jpeg" });
      if (upload.error) throw new Error(`upload ${photo.file}: ${upload.error.message}`);

      const { error: photoError } = await supabase.from("gallery_photos").insert({
        id: photoId,
        album_id: album.id,
        bucket: def.bucket,
        storage_path: path,
        caption: photo.caption,
        sort_order: index,
        width: photo.width,
        height: photo.height,
      });
      if (photoError) throw new Error(`photo row failed: ${photoError.message}`);
      if (index === 0) coverId = photoId;
    }

    if (coverId) {
      const { error: coverError } = await supabase
        .from("gallery_albums")
        .update({ cover_photo_id: coverId })
        .eq("id", album.id);
      if (coverError) throw new Error(`cover update failed: ${coverError.message}`);
    }
    console.log(`seeded ${def.title} (${def.visibility}) — ${def.photos.length} photos`);
  }
}

async function status() {
  const albums = await seededAlbums();
  if (albums.length === 0) {
    console.log("no seeded albums found");
    return;
  }
  for (const album of albums) {
    const { count } = await supabase
      .from("gallery_photos")
      .select("id", { count: "exact", head: true })
      .eq("album_id", album.id);
    console.log(`${album.title} — ${album.visibility}, ${count ?? 0} photos`);
  }
}

async function clean() {
  const albums = await seededAlbums();
  for (const album of albums) {
    const { data: photos } = await supabase
      .from("gallery_photos")
      .select("bucket, storage_path")
      .eq("album_id", album.id);
    const byBucket = new Map();
    for (const p of photos ?? []) {
      const list = byBucket.get(p.bucket) ?? [];
      list.push(p.storage_path);
      byBucket.set(p.bucket, list);
    }
    for (const [bucket, paths] of byBucket) {
      await supabase.storage.from(bucket).remove(paths);
    }
    const { error } = await supabase
      .from("gallery_albums")
      .delete()
      .eq("id", album.id);
    if (error) throw new Error(`delete failed: ${error.message}`);
    console.log(`removed ${album.title}`);
  }
}

const command = process.argv[2] ?? "status";
if (command === "seed") await seed();
else if (command === "status") await status();
else if (command === "clean") await clean();
else {
  console.error("usage: gallery-seed.mjs seed|status|clean");
  process.exit(1);
}
