-- GELOMBANG 5: login berbasis username + super-admin manajemen anggota
--
-- Penambahan `username` wajib unik pada tabel `users` yang sudah berisi data.
-- Kolom ditambahkan sebagai nullable, diisi dari bagian lokal email lama,
-- dideduplikasi bila perlu, baru dijadikan NOT NULL + UNIQUE.

ALTER TABLE "users" ADD COLUMN "username" TEXT;

UPDATE "users"
SET "username" = lower(split_part("email", '@', 1))
WHERE "username" IS NULL;

UPDATE "users" AS u
SET "username" = u."username" || '-' || left(u."id", 6)
WHERE u."username" IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM "users" AS x
    WHERE lower(x."username") = lower(u."username")
      AND x."id" < u."id"
  );

ALTER TABLE "users" ALTER COLUMN "username" SET NOT NULL;

ALTER TABLE "users" ALTER COLUMN "email" DROP NOT NULL;

CREATE UNIQUE INDEX "users_username_key" ON "users"("username");
